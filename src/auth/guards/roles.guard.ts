import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator.js';
import {
  FAMILY_ROLE_LABELS,
  type AuthUser,
  type FamilyRole,
} from '../../common/interfaces/auth-user.interface.js';

/** Membatasi route berdasarkan peran di ruang aktif (lihat @Roles). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<FamilyRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user || !required.includes(user.role)) {
      const labels = required
        .map((role) => FAMILY_ROLE_LABELS[role])
        .join(' / ');
      throw new ForbiddenException(
        `Akses ditolak. Fitur ini hanya untuk ${labels}.`,
      );
    }
    return true;
  }
}
