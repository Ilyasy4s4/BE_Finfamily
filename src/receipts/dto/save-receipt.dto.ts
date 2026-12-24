import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { IsDateOnly } from '../../common/validators/is-date-only.validator.js';
import { ReceiptItemInputDto } from './receipt-item-input.dto.js';

export class SaveReceiptDto {
  /** Kunci idempotensi dari klien agar simpan ganda tidak membuat transaksi dobel. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'idempotencyKey wajib diisi' })
  @IsNotEmpty({ message: 'idempotencyKey wajib diisi' })
  @MaxLength(100, { message: 'idempotencyKey maksimal 100 karakter' })
  idempotencyKey: string;

  /** Barang-barang yang akan dicatat sebagai transaksi (1-100 item). */
  @IsArray({ message: 'items harus berupa daftar barang' })
  @ArrayMinSize(1, { message: 'items minimal berisi 1 barang' })
  @ArrayMaxSize(100, { message: 'items maksimal 100 barang' })
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemInputDto)
  items: ReceiptItemInputDto[];

  /** Tanggal transaksi (YYYY-MM-DD); default hari ini, tidak boleh masa depan. */
  @IsOptional()
  @IsDateOnly()
  date?: string;
}
