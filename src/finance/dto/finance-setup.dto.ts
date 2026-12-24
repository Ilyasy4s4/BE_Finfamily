import {
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  HOUSING_VALUES,
  type HousingStatus,
} from '../../domain/finance.js';

export const MAX_MONEY = 1_000_000_000_000;
export const MAX_FAMILY_MEMBERS = 8;

/**
 * Isian Pengaturan Keuangan (dipakai juga oleh pratinjau & rekomendasi AI).
 * Field opsional mengikuti nilai bawaan aplikasi: 0 / milikSendiri / 1 anggota.
 */
export class FinanceSetupBaseDto {
  /** Pemasukan bulanan utama (gaji). */
  @IsInt({ message: 'Gaji wajib diisi dan harus berupa bilangan bulat' })
  @Min(1, { message: 'Gaji harus lebih dari 0' })
  @Max(MAX_MONEY, { message: 'Gaji terlalu besar' })
  gaji: number;

  /** Kebutuhan pokok bulanan (primer). */
  @IsOptional()
  @IsInt({ message: 'Kebutuhan harus berupa bilangan bulat' })
  @Min(0, { message: 'Nominal tidak boleh negatif' })
  @Max(MAX_MONEY, { message: 'Nominal terlalu besar' })
  kebutuhan?: number;

  /** Total cicilan/utang per bulan. */
  @IsOptional()
  @IsInt({ message: 'Cicilan harus berupa bilangan bulat' })
  @Min(0, { message: 'Nominal tidak boleh negatif' })
  @Max(MAX_MONEY, { message: 'Nominal terlalu besar' })
  cicilan?: number;

  /** Selalu 0 di Pengaturan Keuangan; menabung dikelola lewat Plan. */
  @IsOptional()
  @IsInt({ message: 'Tabungan harus berupa bilangan bulat' })
  @Min(0, { message: 'Nominal tidak boleh negatif' })
  @Max(MAX_MONEY, { message: 'Nominal terlalu besar' })
  tabungan?: number;

  /** Tagihan rutin lain (internet, pulsa, langganan, dll.). */
  @IsOptional()
  @IsInt({ message: 'Tagihan lain harus berupa bilangan bulat' })
  @Min(0, { message: 'Nominal tidak boleh negatif' })
  @Max(MAX_MONEY, { message: 'Nominal terlalu besar' })
  tagihanLain?: number;

  /** Status tempat tinggal. */
  @IsOptional()
  @IsIn(HOUSING_VALUES, {
    message: 'Status tempat tinggal harus milikSendiri, sewa, atau menumpang',
  })
  housing?: HousingStatus;

  /** Jumlah anggota keluarga dalam satu rumah, termasuk pengguna (1-8). */
  @IsOptional()
  @IsInt({ message: 'Jumlah anggota harus berupa bilangan bulat' })
  @Min(1, { message: 'Jumlah anggota minimal 1' })
  @Max(MAX_FAMILY_MEMBERS, { message: 'Jumlah anggota maksimal 8' })
  anggota?: number;

  /** Jumlah anak usia sekolah; harus lebih kecil dari jumlah anggota. */
  @IsOptional()
  @IsInt({ message: 'Jumlah anak sekolah harus berupa bilangan bulat' })
  @Min(0, { message: 'Jumlah anak sekolah tidak boleh negatif' })
  @Max(MAX_FAMILY_MEMBERS - 1, { message: 'Jumlah anak sekolah terlalu besar' })
  anakSekolah?: number;
}

/** Pratinjau / rekomendasi sebelum data disimpan. */
export class PreviewFinanceSetupDto extends FinanceSetupBaseDto {}

/** Simpan Pengaturan Keuangan (opsional menyertakan porsi Sekunder pilihan pengguna). */
export class SaveFinanceSetupDto extends FinanceSetupBaseDto {
  /** Porsi sisa uang untuk Sekunder (0-100); Tersier = 100 - nilai ini. */
  @IsOptional()
  @IsInt({ message: 'Pembagian Sekunder harus berupa bilangan bulat' })
  @Min(0, { message: 'Pembagian Sekunder minimal 0' })
  @Max(100, { message: 'Pembagian Sekunder maksimal 100' })
  sekunderPercent?: number;
}
