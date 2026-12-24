import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  analyzeSentiment,
  type SentimentLabel,
} from '../domain/classification.js';
import { buildFeedbackCsv } from '../domain/feedback.js';
import { CreateFeedbackDto } from './dto/create-feedback.dto.js';
import { ListAdminFeedbackQueryDto } from './dto/list-admin-feedback-query.dto.js';
import { Feedback } from './entities/feedback.entity.js';
import { toFeedbackView, type FeedbackView } from './feedback-view.js';

export interface MyFeedbackResult {
  items: FeedbackView[];
  total: number;
}

export interface AdminFeedbackSummary {
  total: number;
  positif: number;
  netral: number;
  negatif: number;
  /** Umpan balik yang belum punya label sentimen. */
  unlabeled: number;
  /** Rata-rata rating (1..5); null jika belum ada yang memberi rating. */
  averageRating: number | null;
}

export interface AdminFeedbackListResult {
  items: FeedbackView[];
  total: number;
  limit: number;
  offset: number;
}

const DEFAULT_ADMIN_LIMIT = 50;
const MAX_ADMIN_LIMIT = 200;

@Injectable()
export class FeedbackService {
  constructor(
    @InjectRepository(Feedback)
    private readonly feedbacks: Repository<Feedback>,
  ) {}

  /** Simpan umpan balik pengguna + label sentimen berbasis aturan kata kunci. */
  async create(
    user: AuthUser,
    dto: CreateFeedbackDto,
  ): Promise<FeedbackView> {
    const text = dto.text.trim();
    const sentiment = analyzeSentiment(text);
    const row = await this.feedbacks.save(
      this.feedbacks.create({
        authorId: user.id,
        authorEmail: user.email,
        text,
        rating: dto.rating ?? null,
        sentimentLabel: sentiment.label,
        sentimentScore: sentiment.score,
      }),
    );
    return toFeedbackView(row);
  }

  /** Riwayat umpan balik milik pengguna yang login (terbaru lebih dulu). */
  async listMine(user: AuthUser): Promise<MyFeedbackResult> {
    const rows = await this.feedbacks.find({
      where: { authorId: user.id },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    return { items: rows.map(toFeedbackView), total: rows.length };
  }

  /** Ringkasan umpan balik untuk tim pengembang. */
  async summary(): Promise<AdminFeedbackSummary> {
    const rows = await this.feedbacks.find();
    const summary: AdminFeedbackSummary = {
      total: rows.length,
      positif: 0,
      netral: 0,
      negatif: 0,
      unlabeled: 0,
      averageRating: null,
    };
    let ratingSum = 0;
    let ratingCount = 0;
    const counts: Record<SentimentLabel, number> = {
      positif: 0,
      netral: 0,
      negatif: 0,
    };
    for (const row of rows) {
      if (row.sentimentLabel === null) summary.unlabeled += 1;
      else counts[row.sentimentLabel] += 1;
      if (row.rating !== null) {
        ratingSum += row.rating;
        ratingCount += 1;
      }
    }
    summary.positif = counts.positif;
    summary.netral = counts.netral;
    summary.negatif = counts.negatif;
    summary.averageRating = ratingCount === 0 ? null : ratingSum / ratingCount;
    return summary;
  }

  /** Daftar semua umpan balik (terbaru lebih dulu) dengan paging. */
  async listAll(
    query: ListAdminFeedbackQueryDto,
  ): Promise<AdminFeedbackListResult> {
    const limit = Math.min(query.limit ?? DEFAULT_ADMIN_LIMIT, MAX_ADMIN_LIMIT);
    const offset = query.offset ?? 0;
    const [rows, total] = await this.feedbacks.findAndCount({
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: offset,
      take: limit,
    });
    return { items: rows.map(toFeedbackView), total, limit, offset };
  }

  /** Ekspor seluruh umpan balik ke CSV (id,rating,label,score,teks). */
  async exportCsv(): Promise<string> {
    const rows = await this.feedbacks.find({
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return buildFeedbackCsv(
      rows.map((row) => ({
        id: row.id,
        rating: row.rating,
        label: row.sentimentLabel,
        score: row.sentimentScore,
        text: row.text,
      })),
    );
  }
}
