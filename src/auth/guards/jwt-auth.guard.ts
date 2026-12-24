import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import type {
  AuthUser,
  JwtPayload,
} from '../../common/interfaces/auth-user.interface.js';
import { AuthService } from '../auth.service.js';

type AuthenticatedRequest = Request & { user?: AuthUser };

/**
 * Guard global per controller: memeriksa Bearer token lalu memuat ulang
 * data pengguna + peran + ruang aktif dari database pada setiap request.
 * Dengan begitu perubahan peran / keluar keluarga langsung berlaku.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Token autentikasi wajib dikirim (Bearer token)',
      );
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException(
        'Token autentikasi wajib dikirim (Bearer token)',
      );
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException(
        'Token tidak valid atau sudah kedaluwarsa',
      );
    }

    const user = await this.authService.resolveAuthUser(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Akun tidak ditemukan');
    }
    request.user = user;
    return true;
  }
}
