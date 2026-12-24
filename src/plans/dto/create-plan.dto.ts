import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDateOnly } from '../../common/validators/is-date-only.validator.js';
import { PLAN_GOALS, type PlanGoal } from '../../domain/plan.js';
import { MAX_MONEY } from '../../finance/dto/finance-setup.dto.js';

export class CreatePlanDto {
  /** Tujuan rencana: pendidikan, rumah, pensiun, darurat, liburan, lainnya. */
  @IsIn(PLAN_GOALS, { message: 'Tujuan rencana tidak valid' })
  goal: PlanGoal;

  /** Nama rencana, mis. "Kuliah Anak". */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Nama rencana wajib diisi' })
  @IsNotEmpty({ message: 'Nama rencana wajib diisi' })
  @MaxLength(120, { message: 'Nama rencana maksimal 120 karakter' })
  name: string;

  /** Target dana dalam rupiah (> 0). */
  @IsInt({ message: 'Target dana wajib diisi dan harus berupa bilangan bulat' })
  @Min(1, { message: 'Target dana harus lebih dari 0' })
  @Max(MAX_MONEY, { message: 'Target dana terlalu besar' })
  targetAmount: number;

  /** Target waktu dalam tahun (1-50). */
  @IsInt({ message: 'Target waktu wajib diisi dan harus berupa bilangan bulat' })
  @Min(1, { message: 'Target waktu minimal 1 tahun' })
  @Max(50, { message: 'Target waktu maksimal 50 tahun' })
  years: number;

  /** Tanggal mulai (YYYY-MM-DD); default hari ini. */
  @IsOptional()
  @IsDateOnly()
  startDate?: string;
}
