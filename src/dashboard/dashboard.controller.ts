import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  DashboardService,
  type ChildDashboardView,
  type FamilyDashboardView,
} from './dashboard.service.js';

@ApiTags('Beranda (Dashboard)')
@ApiBearerAuth()
@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  /**
   * Beranda Kepala Keluarga / Pasangan bulan berjalan: batas belanja,
   * pemakaian, sisa, pengaturan keuangan, insight, tip, notifikasi, transaksi
   * keluarga terbaru, dan target Plan terdekat.
   */
  @Roles('kepala', 'pasangan')
  @Get()
  family(@CurrentUser() user: AuthUser): Promise<FamilyDashboardView> {
    return this.dashboardService.family(user);
  }

  /**
   * Beranda Anak bulan berjalan: jatah, pemakaian, sisa, kebutuhan vs
   * keinginan, kotak peringatan, tip, dan transaksi pribadi terbaru.
   */
  @Roles('anak')
  @Get('child')
  child(@CurrentUser() user: AuthUser): Promise<ChildDashboardView> {
    return this.dashboardService.child(user);
  }
}
