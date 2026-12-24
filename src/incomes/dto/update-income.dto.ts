import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDateOnly } from '../../common/validators/is-date-only.validator.js';
import { MAX_MONEY } from '../../finance/dto/finance-setup.dto.js';
import {
  INCOME_SOURCES,
  type IncomeSource,
} from '../entities/extra-income.entity.js';

export class UpdateIncomeDto {
  @IsOptional()
  @IsInt({ message: 'Nominal harus berupa bilangan bulat' })
  @Min(1, { message: 'Nominal harus lebih dari 0' })
  @Max(MAX_MONEY, { message: 'Nominal terlalu besar' })
  amount?: number;

  @IsOptional()
  @IsIn(INCOME_SOURCES, {
    message: 'Sumber pemasukan harus gaji, freelance, bonus, beasiswa, atau lainnya',
  })
  source?: IncomeSource;

  @IsOptional()
  @IsDateOnly()
  date?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Catatan harus berupa teks' })
  @MaxLength(300, { message: 'Catatan maksimal 300 karakter' })
  note?: string;

  @IsOptional()
  @IsInt({ message: 'Alokasi belanja harus berupa bilangan bulat' })
  @Min(0, { message: 'Alokasi belanja tidak boleh negatif' })
  @Max(MAX_MONEY, { message: 'Alokasi belanja terlalu besar' })
  spendingAllocation?: number;
}
