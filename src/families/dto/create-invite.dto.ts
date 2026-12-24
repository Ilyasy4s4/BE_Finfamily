import { IsIn, IsOptional } from 'class-validator';
import type { InviteRole } from '../entities/invite.entity.js';

export class CreateInviteDto {
  /** Peran calon anggota. Default: pasangan. Kepala Keluarga tidak dapat diundang. */
  @IsOptional()
  @IsIn(['pasangan', 'anak'], {
    message: 'Peran undangan harus pasangan atau anak',
  })
  role?: InviteRole;
}
