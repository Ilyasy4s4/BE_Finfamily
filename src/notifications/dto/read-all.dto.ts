import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsMonthKey } from '../../common/validators/is-date-only.validator.js';

export class ReadAllNotificationsDto {
  /** Bulan notifikasi yang ditandai (YYYY-MM). Kosong = bulan berjalan. */
  @IsOptional()
  @IsMonthKey()
  month?: string;

  /**
   * Id notifikasi tertentu yang ditandai dibaca (mis. hanya yang belum dibaca).
   * Jika kosong, semua notifikasi yang sedang berlaku pada bulan tersebut ditandai.
   */
  @IsOptional()
  @IsArray({ message: 'ids harus berupa daftar' })
  @ArrayMaxSize(100, { message: 'ids maksimal 100 item' })
  @IsString({ each: true, message: 'Setiap id harus berupa teks' })
  @MaxLength(80, { each: true, message: 'Id notifikasi maksimal 80 karakter' })
  ids?: string[];
}
