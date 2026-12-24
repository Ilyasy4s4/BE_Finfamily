import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import { AuthService } from '../auth/auth.service.js';
import {
  FAMILY_ROLE_LABELS,
  type AuthUser,
  type FamilyRole,
} from '../common/interfaces/auth-user.interface.js';
import { User } from '../auth/entities/user.entity.js';
import { RenameFamilyDto } from './dto/rename-family.dto.js';
import { SetAllowanceDto } from './dto/set-allowance.dto.js';
import { UpdateMemberRoleDto } from './dto/update-role.dto.js';
import { FamilyMember } from './entities/family-member.entity.js';
import { Family } from './entities/family.entity.js';

export interface MemberView {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: FamilyRole;
  roleLabel: string;
  allowance: number;
  joinedAt: string;
  isOwner: boolean;
  isMe: boolean;
}

export interface FamilyDetailView {
  id: string;
  spaceId: string;
  name: string;
  owner: { id: string; name: string; email: string };
  myRole: FamilyRole;
  myRoleLabel: string;
  myAllowance: number;
  memberCount: number;
  members: MemberView[];
  createdAt: string;
}

@Injectable()
export class FamiliesService {
  constructor(
    @InjectRepository(Family)
    private readonly families: Repository<Family>,
    @InjectRepository(FamilyMember)
    private readonly members: Repository<FamilyMember>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly authService: AuthService,
    private readonly dataSource: DataSource,
  ) {}

  /** Kepala Keluarga lebih dulu, lalu anggota sesuai urutan bergabung. */
  async listMembers(familyId: string, ownerId: string, meId: string): Promise<MemberView[]> {
    const rows = await this.members.find({ where: { familyId } });
    rows.sort((a, b) => {
      const aOwner = a.userId === ownerId ? 0 : 1;
      const bOwner = b.userId === ownerId ? 0 : 1;
      if (aOwner !== bOwner) return aOwner - bOwner;
      const byJoin = a.joinedAt.getTime() - b.joinedAt.getTime();
      if (byJoin !== 0) return byJoin;
      return a.id.localeCompare(b.id);
    });

    const users = await this.users.findBy({ id: In(rows.map((row) => row.userId)) });
    const userById = new Map(users.map((user) => [user.id, user]));
    return rows.map((row) => {
      const user = userById.get(row.userId);
      return {
        id: row.id,
        userId: row.userId,
        name: user?.name ?? '(Pengguna dihapus)',
        email: user?.email ?? '',
        role: row.role,
        roleLabel: FAMILY_ROLE_LABELS[row.role],
        allowance: row.role === 'anak' ? row.allowance : 0,
        joinedAt: row.joinedAt.toISOString(),
        isOwner: row.userId === ownerId,
        isMe: row.userId === meId,
      };
    });
  }

  /** Daftar anggota keluarga aktif pengguna yang login. */
  async listMembersForUser(user: AuthUser): Promise<MemberView[]> {
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family) throw new NotFoundException('Keluarga tidak ditemukan');
    return this.listMembers(family.id, family.ownerId, user.id);
  }

  async getFamilyDetail(user: AuthUser): Promise<FamilyDetailView> {
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family) throw new NotFoundException('Keluarga tidak ditemukan');
    const owner = await this.users.findOneBy({ id: family.ownerId });
    if (!owner) throw new NotFoundException('Kepala Keluarga tidak ditemukan');
    const members = await this.listMembers(family.id, owner.id, user.id);
    return {
      id: family.id,
      spaceId: owner.email,
      name: family.name,
      owner: { id: owner.id, name: owner.name, email: owner.email },
      myRole: user.role,
      myRoleLabel: FAMILY_ROLE_LABELS[user.role],
      myAllowance: user.allowance,
      memberCount: members.length,
      members,
      createdAt: family.createdAt.toISOString(),
    };
  }

  async renameFamily(
    user: AuthUser,
    dto: RenameFamilyDto,
  ): Promise<FamilyDetailView> {
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family) throw new NotFoundException('Keluarga tidak ditemukan');
    family.name = dto.name.trim();
    await this.families.save(family);
    return this.getFamilyDetail(user);
  }

  private async findMemberInFamily(
    familyId: string,
    memberId: string,
  ): Promise<{ membership: FamilyMember; memberUser: User }> {
    const membership = await this.members.findOneBy({ id: memberId, familyId });
    if (!membership) {
      throw new NotFoundException('Anggota keluarga tidak ditemukan');
    }
    const memberUser = await this.users.findOneBy({ id: membership.userId });
    if (!memberUser) {
      throw new NotFoundException('Akun anggota tidak ditemukan');
    }
    return { membership, memberUser };
  }

  private async memberView(
    membership: FamilyMember,
    familyOwnerId: string,
    meId: string,
  ): Promise<MemberView> {
    const memberUser = await this.users.findOneBy({ id: membership.userId });
    return {
      id: membership.id,
      userId: membership.userId,
      name: memberUser?.name ?? '(Pengguna dihapus)',
      email: memberUser?.email ?? '',
      role: membership.role,
      roleLabel: FAMILY_ROLE_LABELS[membership.role],
      allowance: membership.role === 'anak' ? membership.allowance : 0,
      joinedAt: membership.joinedAt.toISOString(),
      isOwner: membership.userId === familyOwnerId,
      isMe: membership.userId === meId,
    };
  }

  /** Ubah peran anggota antara Pasangan dan Anak. */
  async changeMemberRole(
    user: AuthUser,
    memberId: string,
    dto: UpdateMemberRoleDto,
  ): Promise<MemberView> {
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family) throw new NotFoundException('Keluarga tidak ditemukan');
    const { membership } = await this.findMemberInFamily(family.id, memberId);
    if (membership.userId === family.ownerId || membership.role === 'kepala') {
      throw new BadRequestException(
        'Peran Kepala Keluarga tidak dapat diubah',
      );
    }
    if (membership.role !== dto.role) {
      membership.role = dto.role;
      // Jatah hanya berlaku untuk Anak; pindah ke Pasangan menghapus jatah.
      membership.allowance = 0;
      await this.members.save(membership);
    }
    return this.memberView(membership, family.ownerId, user.id);
  }

  /** Atur jatah bulanan untuk anggota Anak. */
  async setMemberAllowance(
    user: AuthUser,
    memberId: string,
    dto: SetAllowanceDto,
  ): Promise<MemberView> {
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family) throw new NotFoundException('Keluarga tidak ditemukan');
    const { membership } = await this.findMemberInFamily(family.id, memberId);
    if (membership.role !== 'anak') {
      throw new BadRequestException(
        'Jatah hanya dapat diatur untuk anggota dengan peran Anak',
      );
    }
    membership.allowance = dto.allowance;
    await this.members.save(membership);
    return this.memberView(membership, family.ownerId, user.id);
  }

  /** Keluarkan anggota: ia kembali ke ruang pribadinya, jatahnya hilang. */
  async removeMember(user: AuthUser, memberId: string): Promise<null> {
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family) throw new NotFoundException('Keluarga tidak ditemukan');
    const { membership } = await this.findMemberInFamily(family.id, memberId);
    if (membership.userId === family.ownerId) {
      throw new BadRequestException(
        'Kepala Keluarga tidak dapat dihapus dari keluarganya',
      );
    }
    await this.returnToPrivateSpace(membership.userId);
    return null;
  }

  /** Anggota (bukan Kepala Keluarga) keluar dari keluarga orang lain. */
  async leaveFamily(user: AuthUser): Promise<AuthUser> {
    if (user.isOwner || user.role === 'kepala') {
      throw new BadRequestException(
        'Kepala Keluarga tidak dapat keluar dari keluarganya',
      );
    }
    await this.returnToPrivateSpace(user.id);
    const updated = await this.authService.resolveAuthUser(user.id);
    if (!updated) throw new NotFoundException('Akun tidak ditemukan');
    return updated;
  }

  /**
   * Kembalikan pengguna ke keluarga pribadinya sebagai Kepala Keluarga.
   * Data keuangan di ruang lama tidak dihapus; data pribadi pengguna tetap
   * tersimpan di ruang pribadinya sendiri.
   */
  async returnToPrivateSpace(userId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const familyRepo = manager.getRepository(Family);
      const memberRepo = manager.getRepository(FamilyMember);

      const target = await userRepo.findOneBy({ id: userId });
      if (!target) throw new NotFoundException('Akun anggota tidak ditemukan');

      let ownFamily = await familyRepo.findOneBy({ ownerId: target.id });
      if (!ownFamily) {
        ownFamily = await familyRepo.save(
          familyRepo.create({
            name: `Keluarga ${target.name.trim().split(/\s+/)[0] || 'Saya'}`.slice(0, 120),
            ownerId: target.id,
          }),
        );
      }

      await memberRepo.delete({ userId: target.id });
      await memberRepo.save(
        memberRepo.create({
          familyId: ownFamily.id,
          userId: target.id,
          role: 'kepala',
          allowance: 0,
        }),
      );
      target.activeFamilyId = ownFamily.id;
      await userRepo.save(target);
    });
  }

  /** Jumlah anggota aktif satu keluarga (dipakai modul lain bila perlu). */
  async countMembers(familyId: string): Promise<number> {
    return this.members.count({ where: { familyId } });
  }

  async countOtherMembers(familyId: string, userId: string): Promise<number> {
    return this.members.count({ where: { familyId, userId: Not(userId) } });
  }
}
