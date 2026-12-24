import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { ReceiptItemInputDto } from './receipt-item-input.dto.js';

/**
 * Body `POST /receipts/scan`.
 * - Dengan file multipart `receipt`: teks struk dibaca layanan OCR.
 * - `{ demo: true }` (JSON atau field form): kembalikan contoh struk.
 * - `{ items: [...] }`: pakai daftar barang yang sudah dibaca klien.
 */
export class ScanReceiptDto {
  /** Mode demo: kembalikan contoh struk tanpa memanggil layanan OCR. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
    return value;
  })
  @IsBoolean({ message: 'demo harus bernilai true atau false' })
  demo?: boolean;

  /** Daftar barang hasil bacaan (JSON), maksimal 100 barang. */
  @IsOptional()
  @IsArray({ message: 'items harus berupa daftar barang' })
  @ArrayMinSize(1, { message: 'items minimal berisi 1 barang' })
  @ArrayMaxSize(100, { message: 'items maksimal 100 barang' })
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemInputDto)
  items?: ReceiptItemInputDto[];
}
