import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class ClassifyCategoryDto {
  /** Nama barang / pengeluaran yang akan diusulkan kategorinya. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Nama barang wajib diisi' })
  @IsNotEmpty({ message: 'Nama barang wajib diisi' })
  @MaxLength(150, { message: 'Nama barang maksimal 150 karakter' })
  name: string;
}

export class ClassifyCategoryBatchDto {
  /** Daftar nama barang (1-100 item). */
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item) => (typeof item === 'string' ? item.trim() : item))
      : value,
  )
  @IsArray({ message: 'names harus berupa daftar nama barang' })
  @ArrayMinSize(1, { message: 'names minimal berisi 1 nama barang' })
  @ArrayMaxSize(100, { message: 'names maksimal 100 nama barang' })
  @IsString({ each: true, message: 'Setiap nama barang harus berupa teks' })
  @IsNotEmpty({ each: true, message: 'Nama barang tidak boleh kosong' })
  @MaxLength(150, {
    each: true,
    message: 'Setiap nama barang maksimal 150 karakter',
  })
  names: string[];
}
