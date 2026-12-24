import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListAdminFeedbackQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit harus berupa bilangan bulat' })
  @Min(1, { message: 'limit minimal 1' })
  @Max(200, { message: 'limit maksimal 200' })
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset harus berupa bilangan bulat' })
  @Min(0, { message: 'offset tidak boleh negatif' })
  offset?: number;
}
