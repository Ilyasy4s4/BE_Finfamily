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
import { CreateDepositDto } from './dto/create-deposit.dto.js';
import { CreatePlanDto } from './dto/create-plan.dto.js';
import { ListPlansQueryDto } from './dto/list-plans-query.dto.js';
import { UpdatePlanDto } from './dto/update-plan.dto.js';
import type { PlanView } from './plan-view.js';
import {
  PlansService,
  type PlanListResult,
  type SavingAdviceResult,
} from './plans.service.js';

/**
 * Plan Masa Depan (rencana keuangan jangka panjang) milik ruang keluarga.
 * Hanya Kepala Keluarga & Pasangan; Anak memakai analisis jatah pribadinya.
 */
@ApiTags('Plan Masa Depan')
@ApiBearerAuth()
@Controller('plans')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('kepala', 'pasangan')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  /**
   * Daftar rencana keluarga (tenggat terdekat lebih dulu) beserta batas
   * belanja, status pemakaian, dan saran menabung bulan acuan.
   */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListPlansQueryDto,
  ): Promise<PlanListResult> {
    return this.plansService.list(user, query);
  }

  /** Saran menabung + batas belanja bulan berjalan (tanpa daftar rencana). */
  @Get('saving-advice')
  getSavingAdvice(
    @CurrentUser() user: AuthUser,
    @Query() query: ListPlansQueryDto,
  ): Promise<SavingAdviceResult> {
    return this.plansService.getSavingAdvice(user, query);
  }

  /** Detail satu rencana beserta setoran, metrik, penilaian, dan saran. */
  @Get(':id')
  getOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
    @Query() query: ListPlansQueryDto,
  ): Promise<PlanView> {
    return this.plansService.getOne(user, id, query);
  }

  /** Tambah rencana baru. */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlanDto,
  ): Promise<PlanView> {
    return this.plansService.create(user, dto);
  }

  /** Ubah rencana (tenggat otomatis dihitung ulang). */
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdatePlanDto,
  ): Promise<PlanView> {
    return this.plansService.update(user, id, dto);
  }

  /** Hapus rencana beserta seluruh riwayat setorannya. */
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<null> {
    return this.plansService.remove(user, id);
  }

  /** Catat setoran ke rencana; mengembalikan rencana yang sudah diperbarui. */
  @Post(':id/deposits')
  addDeposit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: CreateDepositDto,
  ): Promise<PlanView> {
    return this.plansService.addDeposit(user, id, dto);
  }

  /** Hapus satu setoran; mengembalikan rencana yang sudah diperbarui. */
  @Delete(':id/deposits/:depositId')
  removeDeposit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
    @Param('depositId', ParseUuidPipe) depositId: string,
  ): Promise<PlanView> {
    return this.plansService.removeDeposit(user, id, depositId);
  }
}
