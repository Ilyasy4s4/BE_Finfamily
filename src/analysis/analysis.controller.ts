import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  AnalysisService,
  type AnalysisSummary,
  type ChildAnalysisView,
  type ChildMonitorView,
} from './analysis.service.js';
import { AnalysisQueryDto } from './dto/analysis-query.dto.js';

@ApiTags('Analisis')
@ApiBearerAuth()
@Controller('analysis')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  /**
   * Analisis keuangan keluarga satu bulan (Kepala Keluarga / Pasangan):
   * total per kategori, porsi persen, status batas belanja, kebutuhan pokok
   * dari Pengaturan Keuangan, dan rincian pengeluaran per pencatat.
   */
  @Roles('kepala', 'pasangan')
  @Get('summary')
  summary(
    @CurrentUser() user: AuthUser,
    @Query() query: AnalysisQueryDto,
  ): Promise<AnalysisSummary> {
    return this.analysisService.summary(user, query);
  }

  /**
   * Analisis jatah pribadi Anak yang sedang login (bulan berjalan atau `month`):
   * pemakaian jatah, kebutuhan vs keinginan, insight, 3 pengeluaran terbesar,
   * dan pola per minggu.
   */
  @Roles('anak')
  @Get('child')
  childSelf(
    @CurrentUser() user: AuthUser,
    @Query() query: AnalysisQueryDto,
  ): Promise<ChildAnalysisView> {
    return this.analysisService.childSelf(user, query);
  }

  /**
   * Laporan analisis jatah seorang Anak di keluarga (Kepala Keluarga / Pasangan).
   * `email` adalah email anggota dengan peran Anak.
   */
  @Roles('kepala', 'pasangan')
  @Get('child/:email')
  childReport(
    @CurrentUser() user: AuthUser,
    @Param('email') email: string,
    @Query() query: AnalysisQueryDto,
  ): Promise<ChildAnalysisView> {
    return this.analysisService.childReport(user, email, query);
  }

  /**
   * Pemantauan Anak oleh Kepala Keluarga: jatah, pemakaian & sisa bulan acuan,
   * serta seluruh riwayat transaksi pribadinya.
   */
  @Roles('kepala')
  @Get('children/:email/monitor')
  monitorChild(
    @CurrentUser() user: AuthUser,
    @Param('email') email: string,
    @Query() query: AnalysisQueryDto,
  ): Promise<ChildMonitorView> {
    return this.analysisService.monitorChild(user, email, query);
  }
}
