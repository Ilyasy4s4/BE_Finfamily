import { POS_VALUES, type Pos } from '../../domain/pos.js';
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
import {
  KATEGORI_VALUES,
  type Kategori,
} from '../../domain/classification.js';
import { MAX_MONEY } from '../../finance/dto/finance-setup.dto.js';

export class UpdateTransactionDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Nama barang wajib diisi' })
  @IsNotEmpty({ message: 'Nama barang wajib diisi' })
  @MaxLength(150, { message: 'Nama barang maksimal 150 karakter' })
  name?: string;

  @IsOptional()
  @IsInt({ message: 'Harga harus berupa bilangan bulat' })
  @Min(1, { message: 'Harga harus lebih dari 0' })
  @Max(MAX_MONEY, { message: 'Harga terlalu besar' })
  amount?: number;

  @IsOptional()
  @IsIn(KATEGORI_VALUES, {
    message: 'Kategori harus primer, sekunder, atau tersier',
  })
  kategori?: Kategori;

  @IsOptional()
  @IsDateOnly()
  date?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Catatan harus berupa teks' })
  @MaxLength(500, { message: 'Catatan maksimal 500 karakter' })
  note?: string;

  /** Pos anggaran; jika kosong diusulkan dari nama barang. */
  @IsOptional()
  @IsIn(POS_VALUES, {
    message: 'Pos harus kebutuhan, tagihan, cicilan, atau bebas',
  })
  pos?: Pos;
}
