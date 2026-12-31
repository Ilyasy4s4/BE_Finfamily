import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Repository } from 'typeorm';
import { User } from '../auth/entities/user.entity.js';
import { AdminLoginDto } from './dto/admin-login.dto.js';

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

function sameText(a: string, b: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

@Injectable()
export class AdminService {
  // Disimpan di memori: ter-reset bila server di-restart.
  private failed = 0;
  private lockedUntil = 0;

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(dto: AdminLoginDto) {
    const email = this.configService.get<string>('ADMIN_EMAIL');
    const password = this.configService.get<string>('ADMIN_PASSWORD');
    const secret = this.configService.get<string>('ADMIN_JWT_SECRET');
    if (!email || !password || !secret) {
      throw new ServiceUnavailableException(
        'Login admin belum dikonfigurasi di .env',
      );
    }

    if (Date.now() < this.lockedUntil) {
      throw new HttpException(
        'Terlalu banyak percobaan. Coba lagi dalam 15 menit.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const emailOk = sameText(
      dto.email.trim().toLowerCase(),
      email.trim().toLowerCase(),
    );
    const passwordOk = sameText(dto.password, password);
    if (!emailOk || !passwordOk) {
      this.failed += 1;
      if (this.failed >= MAX_ATTEMPTS) {
        this.failed = 0;
        this.lockedUntil = Date.now() + LOCK_MS;
      }
      throw new UnauthorizedException('Email atau password salah');
    }

    this.failed = 0;
    const accessToken = await this.jwtService.signAsync(
      { sub: 'admin', email },
      { secret, expiresIn: '8h' },
    );
    return { accessToken, email };
  }

  /** Semua user terdaftar, terbaru dulu. Hash password tidak ikut dikirim. */
  async listUsers() {
    const users = await this.users.find({
      select: {
        id: true,
        name: true,
        email: true,
        authProvider: true,
        createdAt: true,
      },
      order: { createdAt: 'DESC' },
    });
    return { total: users.length, items: users };
  }
}
