import { IsOptional } from 'class-validator';
import { IsMonthKey } from '../../common/validators/is-date-only.validator.js';

export class AnalysisQueryDto {
  /** Bulan analisis (YYYY-MM). Kosong = bulan berjalan. */
  @IsOptional()
  @IsMonthKey()
  month?: string;
}
