import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import type { FinanceSetupView } from '../domain/finance.js';
import {
  PreviewFinanceSetupDto,
  SaveFinanceSetupDto,
} from './dto/finance-setup.dto.js';
import { FinanceService, type FinancePreviewResult } from './finance.service.js';

@ApiTags('Pengaturan Keuangan')
@ApiBearerAuth()
@Controller('finance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  /**
   * Pengaturan Keuangan ruang aktif beserta angka turunannya (pengeluaran tetap,
   * sisa, porsi Sekunder/Tersier). `data` bernilai null jika belum diisi.
   */
  @Roles('kepala', 'pasangan')
  @Get('setup')
  getSetup(@CurrentUser() user: AuthUser): Promise<FinanceSetupView | null> {
    return this.financeService.getSetup(user);
  }

  /** Simpan / perbarui Pengaturan Keuangan (khusus Kepala Keluarga). */
  @Roles('kepala')
  @Put('setup')
  saveSetup(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveFinanceSetupDto,
  ): Promise<FinanceSetupView> {
    return this.financeService.save(user, dto);
  }

  /**
   * Pratinjau perhitungan + rekomendasi porsi Sekunder/Tersier dan saran
   * keuangan tanpa menyimpan apa pun.
   */
  @Roles('kepala', 'pasangan')
  @HttpCode(HttpStatus.OK)
  @Post('preview')
  preview(
    @CurrentUser() user: AuthUser,
    @Body() dto: PreviewFinanceSetupDto,
  ): FinancePreviewResult {
    return this.financeService.preview(user, dto);
  }
}
