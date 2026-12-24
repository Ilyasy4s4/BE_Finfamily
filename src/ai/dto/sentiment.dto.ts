import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SentimentDto {
  /** Teks ulasan yang akan dianalisis sentimennya. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Teks wajib diisi' })
  @IsNotEmpty({ message: 'Teks tidak boleh kosong' })
  @MaxLength(1000, { message: 'Teks maksimal 1000 karakter' })
  text: string;
}
