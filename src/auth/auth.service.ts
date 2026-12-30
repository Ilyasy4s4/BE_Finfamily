import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { OAuth2Client } from 'google-auth-library';
import bcrypt from 'bcryptjs';
import type { Cache } from 'cache-manager';
import { DataSource, Not, Repository } from 'typeorm';
import {
  permissionsFor,
  type AuthUser,
  type JwtPayload,
} from '../common/interfaces/auth-user.interface.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { Family } from '../families/entities/family.entity.js';
import { familyCacheKey } from '../families/family-cache.js';
import { FinanceSetup } from '../finance/entities/finance-setup.entity.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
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
  private readonly oAuth2Client: OAuth2Client;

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
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {
    const clientId = this.configService.get<string>('GOOGLE_WEB_CLIENT_ID');
    this.oAuth2Client = new OAuth2Client(clientId);
  }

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
        authProvider: 'email',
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
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Email atau password salah');
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Email atau password salah');
    }
    return this.buildAuthResponse(user);
  }

  async loginWithGoogle(dto: GoogleLoginDto): Promise<AuthResponse> {
    const { idToken } = dto;

    // Verifikasi idToken dengan Google.
    let ticket;
    try {
      ticket = await this.oAuth2Client.verifyIdToken({
        idToken,
        audience: this.configService.get<string>('GOOGLE_WEB_CLIENT_ID'),
      });
    } catch {
      throw new UnauthorizedException('Token Google tidak valid');
    }

    const payload = ticket.getPayload();
    if (!payload) {
      throw new UnauthorizedException('Token Google tidak valid');
    }

    // Auto-link hanya diizinkan jika email telah diverifikasi oleh Google.
    if (payload.email_verified !== true) {
      throw new UnauthorizedException(
        'Email Google belum diverifikasi. Silakan verifikasi email di akun Google.',
      );
    }

    const googleId = payload.sub;
    const email = payload.email?.toLowerCase();
    const name = (payload.name ?? email?.split('@')[0] ?? 'Pengguna Google').trim();
    const picture = payload.picture ?? null;

    if (!email) {
      throw new UnauthorizedException('Token Google tidak mengandung email');
    }

    // Cari user berdasarkan googleId atau email.
    const existingUser = await this.users.findOne({
      where: [{ googleId }, { email }],
    });

    // Skenario 1: User BARU (belum ada di DB) -> buat akun baru.
    if (!existingUser) {
      const user = await this.dataSource.transaction(async (manager) => {
        const userRepo = manager.getRepository(User);
        const familyRepo = manager.getRepository(Family);
        const memberRepo = manager.getRepository(FamilyMember);

        const created = userRepo.create({
          name,
          email,
          passwordHash: null,
          googleId,
          authProvider: 'google',
          avatarUrl: picture,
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

    // Skenario 2: User sudah ada dan authProvider = 'google' -> langsung login.
    if (existingUser.authProvider === 'google') {
      // Perbarui avatar jika ada, lalu login.
      if (picture && existingUser.avatarUrl !== picture) {
        existingUser.avatarUrl = picture;
        await this.users.save(existingUser);
      }
      return this.buildAuthResponse(existingUser);
    }

    // Skenario 3: Email terdaftar dengan password biasa -> auto-link account.
    // Hanya boleh link jika email sama (sudah dipastikan oleh query di atas).
    existingUser.googleId = googleId;
    existingUser.authProvider = 'google';
    if (picture) {
      existingUser.avatarUrl = picture;
    }
    await this.users.save(existingUser);

    return this.buildAuthResponse(existingUser);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<AuthUser> {
    const name = dto.name.trim();
    await this.users.update({ id: userId }, { name });
    const membership = await this.members.findOneBy({ userId });
    if (membership) {
      await this.cache.del(familyCacheKey(membership.familyId));
    }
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
    if (!user.passwordHash) {
      throw new BadRequestException(
        'Akun ini login pakai Google. Silakan buat password terlebih dahulu atau gunakan login Google.',
      );
    }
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
      const previousFamilyId = user.activeFamilyId;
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
      const affectedFamilyIds = [
        ...new Set(
          [previousFamilyId, ownFamily.id].filter(
            (id): id is string => id !== null,
          ),
        ),
      ];
      await Promise.all(
        affectedFamilyIds.map((familyId) =>
          this.cache.del(familyCacheKey(familyId)),
        ),
      );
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
