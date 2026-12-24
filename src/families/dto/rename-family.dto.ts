import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RenameFamilyDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Nama keluarga wajib diisi' })
  @IsNotEmpty({ message: 'Nama keluarga wajib diisi' })
  @MaxLength(120, { message: 'Nama keluarga maksimal 120 karakter' })
  name: string;
}
