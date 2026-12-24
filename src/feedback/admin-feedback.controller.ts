import {
  Controller,
  Get,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AdminKeyGuard } from '../auth/guards/admin-key.guard.js';
import { ListAdminFeedbackQueryDto } from './dto/list-admin-feedback-query.dto.js';
import {
  FeedbackService,
  type AdminFeedbackListResult,
  type AdminFeedbackSummary,
} from './feedback.service.js';

/**
 * Endpoint khusus tim pengembang. Tidak memakai JWT pengguna; cukup header
 * `x-admin-key` yang sama dengan ADMIN_API_KEY.
 */
@ApiTags('Admin - Umpan Balik')
@ApiHeader({ name: 'x-admin-key', description: 'Kunci admin (ADMIN_API_KEY)' })
@Controller('admin/feedback')
@UseGuards(AdminKeyGuard)
export class AdminFeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  /** Ringkasan jumlah umpan balik per sentimen + rata-rata rating. */
  @Get('summary')
  summary(): Promise<AdminFeedbackSummary> {
    return this.feedbackService.summary();
  }

  /** Ekspor seluruh umpan balik sebagai file CSV. */
  @Get('export.csv')
  async exportCsv(@Res() res: Response): Promise<void> {
    const csv = await this.feedbackService.exportCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="feedback.csv"',
    );
    res.send(csv);
  }

  /** Daftar semua umpan balik (terbaru lebih dulu), mendukung limit & offset. */
  @Get()
  list(
    @Query() query: ListAdminFeedbackQueryDto,
  ): Promise<AdminFeedbackListResult> {
    return this.feedbackService.listAll(query);
  }
}
