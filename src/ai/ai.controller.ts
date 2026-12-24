import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import type { Recommendation } from '../domain/finance.js';
import { FinanceSetupBaseDto } from '../finance/dto/finance-setup.dto.js';
import {
  AiService,
  type CategoryBatchResult,
  type CategoryResult,
  type SentimentResultView,
} from './ai.service.js';
import {
  ClassifyCategoryBatchDto,
  ClassifyCategoryDto,
} from './dto/classify-category.dto.js';
import { SentimentDto } from './dto/sentiment.dto.js';

@ApiTags('AI Helper')
@ApiBearerAuth()
@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /** Usulkan kategori (primer/sekunder/tersier) dari nama barang. */
  @HttpCode(HttpStatus.OK)
  @Post('category')
  classify(@Body() dto: ClassifyCategoryDto): CategoryResult {
    return this.aiService.classify(dto.name);
  }

  /** Usulkan kategori untuk banyak nama barang sekaligus (mis. hasil scan struk). */
  @HttpCode(HttpStatus.OK)
  @Post('category/batch')
  classifyBatch(@Body() dto: ClassifyCategoryBatchDto): CategoryBatchResult {
    return this.aiService.classifyBatch(dto.names);
  }

  /**
   * Rekomendasi porsi Sekunder/Tersier + saran keuangan dari isian Pengaturan
   * Keuangan (tanpa menyimpan apa pun).
   */
  @HttpCode(HttpStatus.OK)
  @Post('recommendation')
  recommendation(@Body() dto: FinanceSetupBaseDto): Recommendation {
    return this.aiService.recommendation({
      gaji: dto.gaji,
      kebutuhan: dto.kebutuhan ?? 0,
      cicilan: dto.cicilan ?? 0,
      tabungan: dto.tabungan,
      tagihanLain: dto.tagihanLain,
      housing: dto.housing,
      anggota: dto.anggota,
      anakSekolah: dto.anakSekolah,
    });
  }

  /** Analisis sentimen teks ulasan (positif / netral / negatif + skor). */
  @HttpCode(HttpStatus.OK)
  @Post('sentiment')
  sentiment(@Body() dto: SentimentDto): SentimentResultView {
    return this.aiService.sentiment(dto.text);
  }
}
