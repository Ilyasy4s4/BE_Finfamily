import { IsNotEmpty, IsString } from 'class-validator';

export class GoogleLoginDto {
  @IsString({ message: 'idToken wajib diisi' })
  @IsNotEmpty({ message: 'idToken wajib diisi' })
  idToken: string;
}
