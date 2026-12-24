import { IsOptional } from 'class-validator';
import { IsMonthKey } from '../../common/validators/is-date-only.validator.js';

export class NotificationsQueryDto {
  /** Bulan notifikasi (YYYY-MM). Kosong = bulan berjalan. */
  @IsOptional()
  @IsMonthKey()
  month?: string;
}
