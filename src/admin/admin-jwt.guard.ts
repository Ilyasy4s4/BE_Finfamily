import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

/** Hanya menerima token dari login admin (secret berbeda dari token user). */
@Injectable()
export class AdminJwtGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const [type, token] = (request.headers.authorization ?? '').split(' ');
    const secret = this.configService.get<string>('ADMIN_JWT_SECRET');
    if (type !== 'Bearer' || !token || !secret) {
      throw new UnauthorizedException('Silakan login sebagai admin');
    }
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token, {
        secret,
      });
      if (payload.sub !== 'admin') throw new Error('bukan admin');
    } catch {
      throw new UnauthorizedException('Sesi admin tidak valid atau kedaluwarsa');
    }
    return true;
  }
}
