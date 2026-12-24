import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { CreateFeedbackDto } from './dto/create-feedback.dto.js';
import type { FeedbackView } from './feedback-view.js';
import {
  FeedbackService,
  type MyFeedbackResult,
} from './feedback.service.js';

/** Umpan balik pengguna (semua peran: Kepala Keluarga, Pasangan, Anak). */
@ApiTags('Umpan Balik')
@ApiBearerAuth()
@Controller('feedback')
@UseGuards(JwtAuthGuard)
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  /** Kirim umpan balik (teks wajib, rating bintang 1-5 opsional). */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateFeedbackDto,
  ): Promise<FeedbackView> {
    return this.feedbackService.create(user, dto);
  }

  /** Riwayat umpan balik milik pengguna yang login (terbaru lebih dulu). */
  @Get('me')
  listMine(@CurrentUser() user: AuthUser): Promise<MyFeedbackResult> {
    return this.feedbackService.listMine(user);
  }
}
