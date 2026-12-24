import { IsInt, Max, Min } from 'class-validator';

export class SetAllowanceDto {
  /** Jatah bulanan Anak (0 = belum ditetapkan / dihapus). */
  @IsInt({ message: 'Jatah harus berupa bilangan bulat' })
  @Min(0, { message: 'Jatah tidak boleh negatif' })
  @Max(1_000_000_000_000, { message: 'Jatah terlalu besar' })
  allowance: number;
}
