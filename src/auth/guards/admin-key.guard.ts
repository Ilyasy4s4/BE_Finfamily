import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

/** Guard khusus tim pengembang: header `x-admin-key` harus sama dengan ADMIN_API_KEY. */
@Injectable()
export class AdminKeyGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.headers['x-admin-key'];
    const expected = this.configService.get<string>('ADMIN_API_KEY') ?? '';
    if (
      typeof provided !== 'string' ||
      expected.length === 0 ||
      provided !== expected
    ) {
      throw new UnauthorizedException('Admin key tidak valid');
    }
    return true;
  }
}
