import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateFeedbackDto {
  /** Saran / ulasan (wajib, maksimal 500 karakter). */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Umpan balik tidak boleh kosong' })
  @IsNotEmpty({ message: 'Umpan balik tidak boleh kosong' })
  @MaxLength(500, { message: 'Umpan balik maksimal 500 karakter' })
  text: string;

  /** Rating bintang 1..5; kosongkan jika tidak memberi rating. */
  @IsOptional()
  @IsInt({ message: 'Rating harus berupa bilangan bulat 1 sampai 5' })
  @Min(1, { message: 'Rating minimal 1' })
  @Max(5, { message: 'Rating maksimal 5' })
  rating?: number;
}
