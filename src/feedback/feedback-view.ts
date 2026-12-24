import {
  SENTIMENT_LABELS,
  type SentimentLabel,
} from '../domain/classification.js';
import type { Feedback } from './entities/feedback.entity.js';

export interface FeedbackSentimentView {
  label: SentimentLabel;
  labelText: string;
  /** Tingkat keyakinan 0..1. */
  score: number;
}

/** Bentuk umpan balik yang dikirim ke klien. */
export interface FeedbackView {
  id: string;
  authorId: string;
  authorEmail: string;
  text: string;
  rating: number | null;
  /** null jika sentimen belum/tidak berhasil dianalisis. */
  sentiment: FeedbackSentimentView | null;
  createdAt: string;
}

export function toFeedbackView(row: Feedback): FeedbackView {
  const sentiment: FeedbackSentimentView | null =
    row.sentimentLabel !== null
      ? {
          label: row.sentimentLabel,
          labelText: SENTIMENT_LABELS[row.sentimentLabel],
          score: row.sentimentScore ?? 0,
        }
      : null;
  return {
    id: row.id,
    authorId: row.authorId,
    authorEmail: row.authorEmail,
    text: row.text,
    rating: row.rating,
    sentiment,
    createdAt: row.createdAt.toISOString(),
  };
}
