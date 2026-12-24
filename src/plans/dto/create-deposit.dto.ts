import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDateOnly } from '../../common/validators/is-date-only.validator.js';
import { MAX_MONEY } from '../../finance/dto/finance-setup.dto.js';

export class CreateDepositDto {
  /** Nominal setoran dalam rupiah (> 0). */
  @IsInt({ message: 'Nominal wajib diisi dan harus berupa bilangan bulat' })
  @Min(1, { message: 'Nominal harus lebih dari 0' })
  @Max(MAX_MONEY, { message: 'Nominal terlalu besar' })
  amount: number;

  /** Tanggal setoran (YYYY-MM-DD); default hari ini, tidak boleh masa depan. */
  @IsOptional()
  @IsDateOnly()
  date?: string;

  /** Catatan opsional, mis. "Bonus bulan ini". */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Catatan harus berupa teks' })
  @MaxLength(500, { message: 'Catatan maksimal 500 karakter' })
  note?: string;
}
