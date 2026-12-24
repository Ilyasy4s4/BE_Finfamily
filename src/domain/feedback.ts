import {
  SENTIMENT_LABELS,
  type SentimentLabel,
} from './classification.js';

export interface FeedbackCsvRow {
  id: string;
  rating: number | null;
  label: SentimentLabel | null;
  score: number | null;
  text: string;
}

/** Ekspor umpan balik untuk dianalisis tim pengembang (format sama dengan aplikasi). */
export function buildFeedbackCsv(rows: FeedbackCsvRow[]): string {
  const quote = (value: string): string =>
    `"${value.replace(/"/g, '""').replace(/\s*\n\s*/g, ' ')}"`;
  const lines = ['id,rating,label,score,teks'];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.rating === null ? '' : String(row.rating),
        row.label === null ? '' : SENTIMENT_LABELS[row.label],
        row.score === null ? '' : row.score.toFixed(2),
        quote(row.text),
      ].join(','),
    );
  }
  return lines.join('\n');
}
