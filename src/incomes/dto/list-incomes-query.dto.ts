import { IsOptional } from 'class-validator';
import { IsMonthKey } from '../../common/validators/is-date-only.validator.js';

export class ListIncomesQueryDto {
  /** Filter bulan (YYYY-MM). Kosong = semua pemasukan. */
  @IsOptional()
  @IsMonthKey()
  month?: string;
}
