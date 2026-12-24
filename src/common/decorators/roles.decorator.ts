import { SetMetadata } from '@nestjs/common';
import type { FamilyRole } from '../interfaces/auth-user.interface.js';

export const ROLES_KEY = 'roles';

/**
 * Batasi route berdasarkan peran pengguna di ruang aktif.
 * Tanpa decorator ini, semua pengguna yang sudah login boleh mengakses.
 */
export const Roles = (...roles: FamilyRole[]) => SetMetadata(ROLES_KEY, roles);
