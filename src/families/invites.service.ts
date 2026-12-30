import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { AuthService } from '../auth/auth.service.js';
import { User } from '../auth/entities/user.entity.js';
import {
  FAMILY_ROLE_LABELS,
  type AuthUser,
} from '../common/interfaces/auth-user.interface.js';
import { CreateInviteDto } from './dto/create-invite.dto.js';
import { FamilyMember } from './entities/family-member.entity.js';
import { Family } from './entities/family.entity.js';
import { Invite, type InviteRole } from './entities/invite.entity.js';
import { FamiliesService } from './families.service.js';

/** Alfabet kode undangan: tanpa I, O, 0, 1 agar tidak salah baca. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PREFIX = 'SMART-';
const CODE_LENGTH = 5;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 10;

export type InviteStatus = 'active' | 'used' | 'expired';

export interface InviteView {
  id: string;
  code: string;
  role: InviteRole;
  roleLabel: string;
  familyId: string;
  createdById: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  usedById: string | null;
  status: InviteStatus;
}

export type InvitePreviewReason =
  | 'invalid'
  | 'own_family'
  | 'already_member'
  | 'used'
  | 'expired'
  | 'family_inactive';

export interface InvitePreview {
  valid: boolean;
  reason: InvitePreviewReason | null;
  message: string | null;
  code: string;
  role: InviteRole | null;
  roleLabel: string | null;
  familyId: string | null;
  familyName: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  expiresAt: string | null;
}

export interface JoinResult {
  joined: true;
  role: InviteRole;
  roleLabel: string;
  familyId: string;
  familyName: string;
  ownerName: string;
  ownerEmail: string;
  user: AuthUser;
}

const REASON_MESSAGES: Record<InvitePreviewReason, string> = {
  invalid: 'Kode undangan tidak valid',
  own_family: 'Kamu tidak bisa memakai kode milik sendiri',
  already_member: 'Kamu sudah tergabung di keluarga. Keluar dulu untuk pindah.',
  used: 'Kode undangan sudah pernah dipakai',
  expired: 'Kode undangan sudah kedaluwarsa',
  family_inactive: 'Keluarga pemilik undangan sudah tidak aktif',
};

interface Evaluation {
  reason: InvitePreviewReason | null;
  family: Family | null;
  owner: User | null;
}

@Injectable()
export class InvitesService {
  constructor(
    @InjectRepository(Invite)
    private readonly invites: Repository<Invite>,
    @InjectRepository(Family)
    private readonly families: Repository<Family>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly authService: AuthService,
    private readonly dataSource: DataSource,
    private readonly familiesService: FamiliesService,
  ) {}

  normalizeCode(code: string): string {
    return code.trim().toUpperCase();
  }

  private generateCode(): string {
    let suffix = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    }
    return `${CODE_PREFIX}${suffix}`;
  }

  private statusOf(invite: Invite, now: Date): InviteStatus {
    if (invite.usedAt) return 'used';
    if (now.getTime() > invite.expiresAt.getTime()) return 'expired';
    return 'active';
  }

  private toView(invite: Invite, now: Date = new Date()): InviteView {
    return {
      id: invite.id,
      code: invite.code,
      role: invite.role,
      roleLabel: FAMILY_ROLE_LABELS[invite.role],
      familyId: invite.familyId,
      createdById: invite.createdById,
      createdAt: invite.createdAt.toISOString(),
      expiresAt: invite.expiresAt.toISOString(),
      usedAt: invite.usedAt ? invite.usedAt.toISOString() : null,
      usedById: invite.usedById,
      status: this.statusOf(invite, now),
    };
  }

  /** Kepala Keluarga membuat kode undangan baru (berlaku 7 hari, sekali pakai). */
  async createInvite(user: AuthUser, dto: CreateInviteDto): Promise<InviteView> {
    const role: InviteRole = dto.role ?? 'pasangan';
    const family = await this.families.findOneBy({ id: user.familyId });
    if (!family || family.ownerId !== user.id) {
      throw new BadRequestException(
        'Hanya Kepala Keluarga yang dapat membuat kode undangan',
      );
    }

    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const code = this.generateCode();
      const exists = await this.invites.exists({ where: { code } });
      if (exists) continue;
      const invite = await this.invites.save(
        this.invites.create({
          code,
          familyId: family.id,
          role,
          createdById: user.id,
          expiresAt,
        }),
      );
      return this.toView(invite);
    }
    throw new ConflictException('Gagal membuat kode undangan unik. Coba lagi.');
  }

  /** Daftar undangan milik keluarga aktif, terbaru lebih dulu. */
  async listInvites(user: AuthUser): Promise<InviteView[]> {
    const rows = await this.invites.find({
      where: { familyId: user.familyId },
      order: { createdAt: 'DESC' },
    });
    const now = new Date();
    return rows.map((row) => this.toView(row, now));
  }

  /** Batalkan undangan yang belum dipakai. */
  async revokeInvite(user: AuthUser, inviteId: string): Promise<null> {
    const invite = await this.invites.findOneBy({
      id: inviteId,
      familyId: user.familyId,
    });
    if (!invite) throw new NotFoundException('Undangan tidak ditemukan');
    if (invite.usedAt) {
      throw new ConflictException('Undangan sudah dipakai');
    }
    await this.invites.delete({ id: invite.id });
    return null;
  }

  private async evaluate(
    user: AuthUser,
    invite: Invite | null,
    now: Date,
  ): Promise<Evaluation> {
    if (!invite) return { reason: 'invalid', family: null, owner: null };

    const family = await this.families.findOneBy({ id: invite.familyId });
    const owner = family
      ? await this.users.findOneBy({ id: family.ownerId })
      : null;
    if (!family || !owner) {
      return { reason: 'family_inactive', family: null, owner: null };
    }

    // Pemilik keluarga memakai kodenya sendiri.
    if (family.ownerId === user.id) {
      return { reason: 'own_family', family, owner };
    }

    // Kepala Keluarga pemilik ruang sudah tidak aktif di ruangnya sendiri.
    if (owner.activeFamilyId !== family.id) {
      return { reason: 'family_inactive', family, owner };
    }

    if (user.isInFamily) {
      return { reason: 'already_member', family, owner };
    }

    if (invite.usedAt) {
      return { reason: 'used', family, owner };
    }

    if (now.getTime() > invite.expiresAt.getTime()) {
      return { reason: 'expired', family, owner };
    }

    return { reason: null, family, owner };
  }

  /** Pratinjau kode undangan tanpa memakainya. */
  async previewInvite(
    user: AuthUser,
    rawCode: string,
    now: Date = new Date(),
  ): Promise<InvitePreview> {
    const code = this.normalizeCode(rawCode);
    const invite = code
      ? await this.invites.findOneBy({ code })
      : null;
    const { reason, family, owner } = await this.evaluate(user, invite, now);
    if (reason !== null || invite === null || family === null || owner === null) {
      const failed = reason ?? 'invalid';
      return {
        valid: false,
        reason: failed,
        message: REASON_MESSAGES[failed],
        code,
        role: null,
        roleLabel: null,
        familyId: null,
        familyName: null,
        ownerName: null,
        ownerEmail: null,
        expiresAt: null,
      };
    }

    return {
      valid: true,
      reason: null,
      message: null,
      code,
      role: invite.role,
      roleLabel: FAMILY_ROLE_LABELS[invite.role],
      familyId: family.id,
      familyName: family.name,
      ownerName: owner.name,
      ownerEmail: owner.email,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  /**
   * Memakai kode undangan: pengguna pindah ke ruang keluarga pemilik kode
   * dengan peran undangan. Data di ruang lama tidak dihapus/dicampur.
   */
  async joinByCode(user: AuthUser, rawCode: string): Promise<JoinResult> {
    const code = this.normalizeCode(rawCode);
    if (!code) {
      throw new BadRequestException(REASON_MESSAGES.invalid);
    }

    const outcome = await this.dataSource.transaction(async (manager) => {
      const inviteRepo = manager.getRepository(Invite);
      const familyRepo = manager.getRepository(Family);
      const memberRepo = manager.getRepository(FamilyMember);
      const userRepo = manager.getRepository(User);

      // Kunci baris undangan agar dua orang tidak bisa memakai kode yang sama.
      const invite = await inviteRepo.findOne({
        where: { code },
        lock: { mode: 'pessimistic_write' },
      });
      if (!invite) return { reason: 'invalid' as const };

      const family = await familyRepo.findOneBy({ id: invite.familyId });
      const owner = family
        ? await userRepo.findOneBy({ id: family.ownerId })
        : null;
      if (!family || !owner) return { reason: 'family_inactive' as const };

      if (family.ownerId === user.id) {
        return { reason: 'own_family' as const };
      }

      const ownerMembership = await memberRepo.findOneBy({
        familyId: family.id,
        userId: owner.id,
      });
      if (
        owner.activeFamilyId !== family.id ||
        !ownerMembership ||
        ownerMembership.role !== 'kepala'
      ) {
        return { reason: 'family_inactive' as const };
      }

      const target = await userRepo.findOneBy({ id: user.id });
      if (!target) return { reason: 'invalid' as const };
      const previousFamilyId = target.activeFamilyId;
      const previousMemberships = await memberRepo.find({
        where: { userId: target.id },
      });

      const ownFamily = await familyRepo.findOneBy({ ownerId: target.id });
      const isInOtherFamily =
        target.activeFamilyId !== null &&
        (ownFamily === null || target.activeFamilyId !== ownFamily.id);
      const otherMembersInOwnFamily = ownFamily
        ? await memberRepo.count({
            where: { familyId: ownFamily.id, userId: Not(target.id) },
          })
        : 0;
      if (
        isInOtherFamily ||
        otherMembersInOwnFamily > 0 ||
        target.activeFamilyId === family.id
      ) {
        return { reason: 'already_member' as const };
      }

      if (invite.usedAt) return { reason: 'used' as const };

      const now = new Date();
      if (now.getTime() > invite.expiresAt.getTime()) {
        return { reason: 'expired' as const };
      }

      // Pindah ruang: keanggotaan lama (ruang pribadi) diganti keanggotaan baru.
      await memberRepo.delete({ userId: target.id });
      await memberRepo.save(
        memberRepo.create({
          familyId: family.id,
          userId: target.id,
          role: invite.role,
          allowance: 0,
        }),
      );
      target.activeFamilyId = family.id;
      if (!target.setupDone) {
        target.setupDone = true;
      }
      await userRepo.save(target);

      invite.usedAt = now;
      invite.usedById = target.id;
      await inviteRepo.save(invite);

      return {
        reason: null,
        role: invite.role,
        family,
        owner,
        previousFamilyIds: [
          previousFamilyId,
          ...previousMemberships.map((membership) => membership.familyId),
        ].filter((id): id is string => id !== null),
      };
    });

    switch (outcome.reason) {
      case 'invalid':
        throw new NotFoundException(REASON_MESSAGES.invalid);
      case 'own_family':
        throw new BadRequestException(REASON_MESSAGES.own_family);
      case 'family_inactive':
        throw new ConflictException(REASON_MESSAGES.family_inactive);
      case 'already_member':
        throw new ConflictException('Kamu sudah tergabung di keluarga');
      case 'used':
        throw new ConflictException(REASON_MESSAGES.used);
      case 'expired':
        throw new GoneException(REASON_MESSAGES.expired);
      case null:
        break;
    }

    await this.familiesService.invalidateFamilyCache(outcome.family.id);
    await Promise.all(
      [...new Set(outcome.previousFamilyIds)].map((familyId) =>
        this.familiesService.invalidateFamilyCache(familyId),
      ),
    );

    const updated = await this.authService.resolveAuthUser(user.id);
    if (!updated) throw new NotFoundException('Akun tidak ditemukan');

    return {
      joined: true,
      role: outcome.role,
      roleLabel: FAMILY_ROLE_LABELS[outcome.role],
      familyId: outcome.family.id,
      familyName: outcome.family.name,
      ownerName: outcome.owner.name,
      ownerEmail: outcome.owner.email,
      user: updated,
    };
  }
}
