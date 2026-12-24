import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { IsMonthKey } from '../../common/validators/is-date-only.validator.js';
import {
  KATEGORI_VALUES,
  type Kategori,
} from '../../domain/classification.js';

export class ListTransactionsQueryDto {
  /** Filter bulan (YYYY-MM). Kosong = semua bulan. */
  @IsOptional()
  @IsMonthKey()
  month?: string;

  /** Filter kategori. */
  @IsOptional()
  @IsIn(KATEGORI_VALUES, {
    message: 'Kategori harus primer, sekunder, atau tersier',
  })
  kategori?: Kategori;

  /**
   * Email anggota Anak: jika diisi, hanya transaksi pribadi anggota tersebut.
   * Tanpa parameter ini: transaksi keluarga (tanpa transaksi pribadi Anak).
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Email anggota tidak valid' })
  memberEmail?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit harus berupa bilangan bulat' })
  @Min(1, { message: 'limit minimal 1' })
  @Max(200, { message: 'limit maksimal 200' })
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset harus berupa bilangan bulat' })
  @Min(0, { message: 'offset tidak boleh negatif' })
  offset?: number;
}
