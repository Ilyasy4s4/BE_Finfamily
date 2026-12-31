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
import {
  KATEGORI_VALUES,
  type Kategori,
} from '../../domain/classification.js';
import { MAX_MONEY } from '../../finance/dto/finance-setup.dto.js';

/** Satu barang hasil scan struk (dipakai saat scan manual maupun simpan). */
export class ReceiptItemInputDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Nama barang wajib diisi' })
  @IsNotEmpty({ message: 'Nama barang wajib diisi' })
  @MaxLength(150, { message: 'Nama barang maksimal 150 karakter' })
  name: string;

  @IsInt({ message: 'Harga wajib diisi dan harus berupa bilangan bulat' })
  @Min(1, { message: 'Harga harus lebih dari 0' })
  @Max(MAX_MONEY, { message: 'Harga terlalu besar' })
  price: number;

  /** Kategori; jika kosong diusulkan otomatis dari nama barang. */
  @IsOptional()
  @IsIn(KATEGORI_VALUES, {
    message: 'Kategori harus primer, sekunder, atau tersier',
  })
  kategori?: Kategori;

  /** Pos anggaran; jika kosong diusulkan dari nama barang. */
  @IsOptional()
  @IsIn(POS_VALUES, {
    message: 'Pos harus kebutuhan, tagihan, cicilan, atau bebas',
  })
  pos?: Pos;
}
