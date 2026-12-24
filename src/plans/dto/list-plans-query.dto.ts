import { IsOptional } from 'class-validator';
import { IsMonthKey } from '../../common/validators/is-date-only.validator.js';

export class ListPlansQueryDto {
  /** Bulan acuan perhitungan (YYYY-MM). Kosong = bulan berjalan. */
  @IsOptional()
  @IsMonthKey()
  month?: string;
}
