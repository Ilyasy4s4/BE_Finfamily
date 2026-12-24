import { Injectable } from '@nestjs/common';
import {
  analyzeSentiment,
  classifyItemName,
  KATEGORI_LABELS,
  SENTIMENT_LABELS,
  type Kategori,
  type SentimentLabel,
} from '../domain/classification.js';
import {
  buildRecommendation,
  type FinanceSetupInput,
  type Recommendation,
} from '../domain/finance.js';

export interface CategoryResult {
  name: string;
  kategori: Kategori;
  kategoriLabel: string;
}

export interface CategoryBatchResult {
  items: CategoryResult[];
  total: number;
}

export interface SentimentResultView {
  label: SentimentLabel;
  labelText: string;
  score: number;
}

/**
 * Helper "AI" berbasis aturan (pengganti model ML): klasifikasi kategori
 * barang, rekomendasi porsi Sekunder/Tersier, dan analisis sentimen.
 */
@Injectable()
export class AiService {
  classify(name: string): CategoryResult {
    const trimmed = name.trim();
    const kategori = classifyItemName(trimmed);
    return { name: trimmed, kategori, kategoriLabel: KATEGORI_LABELS[kategori] };
  }

  classifyBatch(names: string[]): CategoryBatchResult {
    const items = names.map((name) => this.classify(name));
    return { items, total: items.length };
  }

  recommendation(input: FinanceSetupInput): Recommendation {
    return buildRecommendation(input);
  }

  sentiment(text: string): SentimentResultView {
    const result = analyzeSentiment(text);
    return {
      label: result.label,
      labelText: SENTIMENT_LABELS[result.label],
      score: result.score,
    };
  }
}
