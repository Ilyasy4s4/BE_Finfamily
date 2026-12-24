import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { CreateIncomeDto } from './dto/create-income.dto.js';
import { ListIncomesQueryDto } from './dto/list-incomes-query.dto.js';
import { UpdateIncomeDto } from './dto/update-income.dto.js';
import type { IncomeView } from './income-view.js';
import {
  IncomesService,
  type IncomeListResult,
} from './incomes.service.js';

@ApiTags('Pemasukan Tambahan')
@ApiBearerAuth()
@Controller('incomes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('kepala', 'pasangan')
export class IncomesController {
  constructor(private readonly incomesService: IncomesService) {}

  /**
   * Daftar pemasukan tambahan ruang aktif (terbaru di atas) beserta totalnya.
   * Filter `month=YYYY-MM` untuk satu bulan saja.
   */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListIncomesQueryDto,
  ): Promise<IncomeListResult> {
    return this.incomesService.list(user, query);
  }

  /** Detail satu pemasukan tambahan. */
  @Get(':id')
  getOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<IncomeView> {
    return this.incomesService.getOne(user, id);
  }

  /** Catat pemasukan tambahan (mis. freelance, bonus) beserta porsi alokasinya. */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateIncomeDto,
  ): Promise<IncomeView> {
    return this.incomesService.create(user, dto);
  }

  /** Ubah pemasukan tambahan. */
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateIncomeDto,
  ): Promise<IncomeView> {
    return this.incomesService.update(user, id, dto);
  }

  /** Hapus pemasukan tambahan. */
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<null> {
    return this.incomesService.remove(user, id);
  }
}
