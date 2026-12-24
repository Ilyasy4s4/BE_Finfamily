import { IsIn } from 'class-validator';
import type { InviteRole } from '../entities/invite.entity.js';

export class UpdateMemberRoleDto {
  @IsIn(['pasangan', 'anak'], {
    message: 'Peran harus pasangan atau anak',
  })
  role: InviteRole;
}
