import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { DataSource, Not, Repository } from 'typeorm';
import {
  permissionsFor,
  type AuthUser,
  type JwtPayload,
} from '../common/interfaces/auth-user.interface.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { Family } from '../families/entities/family.entity.js';
import { FinanceSetup } from '../finance/entities/finance-setup.entity.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { User } from './entities/user.entity.js';

const BCRYPT_ROUNDS = 10;

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: AuthUser;
}

export function buildFamilyName(userName: string): string {
  const first = userName.trim().split(/\s+/)[0] ?? '';
  return first.length > 0 ? `Keluarga ${first}`.slice(0, 120) : 'Keluarga Saya';
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Family)
    private readonly families: Repository<Family>,
    @InjectRepository(FamilyMember)
    private readonly members: Repository<FamilyMember>,
    @InjectRepository(FinanceSetup)
    private readonly financeSetups: Repository<FinanceSetup>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const email = this.normalizeEmail(dto.email);
    const exists = await this.users.exists({ where: { email } });
    if (exists) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const name = dto.name.trim();
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    // Pengguna baru selalu mendapat ruang pribadi sendiri (Kepala Keluarga).
    const user = await this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const familyRepo = manager.getRepository(Family);
      const memberRepo = manager.getRepository(FamilyMember);

      const created = userRepo.create({
        name,
        email,
        passwordHash,
        setupDone: false,
        activeFamilyId: null,
      });
      await userRepo.save(created);

      const family = familyRepo.create({
        name: buildFamilyName(name),
        ownerId: created.id,
      });
      await familyRepo.save(family);

      created.activeFamilyId = family.id;
      await userRepo.save(created);

      await memberRepo.save(
        memberRepo.create({
          familyId: family.id,
          userId: created.id,
          role: 'kepala',
          allowance: 0,
        }),
      );
      return created;
    });

    return this.buildAuthResponse(user);
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const email = this.normalizeEmail(dto.email);
    const user = await this.users.findOneBy({ email });
    if (!user) {
      throw new UnauthorizedException('Email atau password salah');
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Email atau password salah');
    }
    return this.buildAuthResponse(user);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<AuthUser> {
    const name = dto.name.trim();
    await this.users.update({ id: userId }, { name });
    const user = await this.resolveAuthUser(userId);
    if (!user) throw new UnauthorizedException('Akun tidak ditemukan');
    return user;
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ changed: boolean }> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw new UnauthorizedException('Akun tidak ditemukan');
    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Password saat ini salah');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new ConflictException(
        'Password baru tidak boleh sama dengan password saat ini',
      );
    }
    user.passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    await this.users.save(user);
    return { changed: true };
  }

  /**
   * Menautkan akun ke peran & ruang aktifnya. Dipakai saat login dan pada
   * setiap request terautentikasi supaya perubahan peran langsung berlaku.
   */
  async resolveAuthUser(userId: string): Promise<AuthUser | null> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) return null;

    let ownFamily = await this.families.findOneBy({ ownerId: user.id });
    if (!ownFamily) {
      ownFamily = await this.families.save(
        this.families.create({
          name: buildFamilyName(user.name),
          ownerId: user.id,
        }),
      );
    }

    let activeFamily: Family | null = null;
    let membership: FamilyMember | null = null;
    if (user.activeFamilyId) {
      activeFamily = await this.families.findOneBy({
        id: user.activeFamilyId,
      });
      if (activeFamily) {
        membership = await this.members.findOneBy({
          familyId: activeFamily.id,
          userId: user.id,
        });
      }
    }

    // Data tidak konsisten (mis. keluarga/keanggotaan hilang): kembali ke ruang pribadi.
    if (!activeFamily || !membership) {
      activeFamily = ownFamily;
      membership = await this.members.findOneBy({
        familyId: ownFamily.id,
        userId: user.id,
      });
      if (!membership) {
        membership = await this.members.save(
          this.members.create({
            familyId: ownFamily.id,
            userId: user.id,
            role: 'kepala',
            allowance: 0,
          }),
        );
      }
      if (user.activeFamilyId !== ownFamily.id) {
        user.activeFamilyId = ownFamily.id;
        await this.users.update(
          { id: user.id },
          { activeFamilyId: ownFamily.id },
        );
      }
    }

    const owner =
      activeFamily.ownerId === user.id
        ? user
        : await this.users.findOneBy({ id: activeFamily.ownerId });
    if (!owner) {
      throw new UnauthorizedException('Pemilik ruang keluarga tidak ditemukan');
    }

    const otherMembersInOwnFamily = await this.members.count({
      where: { familyId: ownFamily.id, userId: Not(user.id) },
    });
    const activeFamilyHasSetup = await this.financeSetups.exists({
      where: { familyId: activeFamily.id },
    });
    const role = membership.role;
    const isOwner = activeFamily.ownerId === user.id;
    const isInAnotherFamily = activeFamily.id !== ownFamily.id;

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role,
      familyId: activeFamily.id,
      familyName: activeFamily.name,
      spaceId: owner.email,
      spaceOwnerName: owner.name,
      ownFamilyId: ownFamily.id,
      ownSpaceId: user.email,
      allowance: role === 'anak' ? membership.allowance : 0,
      isOwner,
      isInFamily: isInAnotherFamily || otherMembersInOwnFamily > 0,
      setupDone:
        user.setupDone || isInAnotherFamily || activeFamilyHasSetup,
      permissions: permissionsFor(role),
    };
  }

  private async buildAuthResponse(user: User): Promise<AuthResponse> {
    const authUser = await this.resolveAuthUser(user.id);
    if (!authUser) {
      throw new UnauthorizedException('Akun tidak ditemukan');
    }
    const payload: JwtPayload = { sub: user.id, email: user.email };
    const accessToken = await this.jwtService.signAsync(payload);
    const expiresIn = this.configService.get<string>(
      'JWT_EXPIRES_IN',
      '7d',
    );
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: authUser,
    };
  }
}
