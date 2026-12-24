// Aturan klasifikasi sederhana pengganti model ML di Flutter:
// kategori barang, sentimen umpan balik, dan analisis "boros" Anak.

export type Kategori = 'primer' | 'sekunder' | 'tersier';

export const KATEGORI_VALUES: readonly Kategori[] = [
  'primer',
  'sekunder',
  'tersier',
];

export const KATEGORI_LABELS: Record<Kategori, string> = {
  primer: 'Primer',
  sekunder: 'Sekunder',
  tersier: 'Tersier',
};

const TERSIER_WORDS = new Set([
  'cincin', 'emas', 'perhiasan', 'kalung', 'gelang', 'anting', 'berlian',
  'parfum', 'branded', 'liburan', 'villa',
]);

const SEKUNDER_WORDS = new Set([
  'kopi', 'es', 'jajan', 'boba', 'snack', 'keripik', 'cemilan', 'camilan',
  'hiburan', 'bioskop', 'streaming', 'langganan', 'gadget', 'hobi', 'kafe',
  'cafe', 'restoran', 'game', 'coklat', 'cokelat', 'soda', 'permen',
]);

const PRIMER_WORDS = new Set([
  'beras', 'sayur', 'bayam', 'cabe', 'cabai', 'bawang', 'telur', 'minyak',
  'gula', 'garam', 'daging', 'ayam', 'ikan', 'tahu', 'tempe', 'susu',
  'listrik', 'token', 'air', 'gas', 'transportasi', 'bensin', 'sekolah',
  'spp', 'buku', 'obat', 'sabun', 'sembako', 'sayuran', 'pulsa',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length > 0);
}

/**
 * Klasifikasi kategori barang dari nama barang.
 * Urutan pengecekan: Tersier, lalu Sekunder, lalu Primer.
 * Barang yang tidak dikenal masuk Sekunder (cadangan aman).
 */
export function classifyItemName(itemName: string): Kategori {
  const words = new Set(tokenize(itemName));
  for (const word of words) {
    if (TERSIER_WORDS.has(word)) return 'tersier';
  }
  for (const word of words) {
    if (SEKUNDER_WORDS.has(word)) return 'sekunder';
  }
  for (const word of words) {
    if (PRIMER_WORDS.has(word)) return 'primer';
  }
  return 'sekunder';
}

export type SentimentLabel = 'positif' | 'netral' | 'negatif';

export const SENTIMENT_LABELS: Record<SentimentLabel, string> = {
  positif: 'Positif',
  netral: 'Netral',
  negatif: 'Negatif',
};

export interface SentimentResult {
  label: SentimentLabel;
  /** Tingkat keyakinan 0..1. */
  score: number;
}

const POSITIVE_WORDS = new Set([
  'bagus', 'suka', 'mantap', 'membantu', 'mudah', 'keren', 'puas', 'hebat',
  'cepat', 'praktis', 'rapi', 'berguna', 'bermanfaat', 'senang', 'lancar',
]);

const NEGATIVE_WORDS = new Set([
  'jelek', 'lambat', 'lemot', 'error', 'bug', 'buruk', 'susah', 'ribet',
  'gagal', 'kecewa', 'crash', 'lama', 'membingungkan', 'macet', 'rusak',
]);

/** Analisis sentimen berbasis kata kunci (pengganti model ML). */
export function analyzeSentiment(text: string): SentimentResult {
  let positive = 0;
  let negative = 0;
  for (const word of tokenize(text)) {
    if (POSITIVE_WORDS.has(word)) positive++;
    if (NEGATIVE_WORDS.has(word)) negative++;
  }
  const diff = positive - negative;
  if (diff === 0) return { label: 'netral', score: 0.5 };
  const score = Math.min(0.95, Math.max(0, 0.6 + 0.1 * Math.abs(diff)));
  return { label: diff > 0 ? 'positif' : 'negatif', score };
}

export const CHILD_WANTS_HIGH = 0.5;
export const CHILD_WANTS_MID = 0.3;

export interface ChildSpendingInsight {
  level: 'aman' | 'waspada' | 'merah';
  /** Porsi keinginan terhadap total pengeluaran pribadi (0..1). */
  share: number;
  percent: number;
  message: string;
}

/**
 * Aturan "boros" Anak: porsi Keinginan (Sekunder + Tersier) terhadap total
 * pengeluaran pribadi bulan ini. >= 50% merah, >= 30% waspada, sisanya aman.
 */
export function buildChildSpendingInsight(
  total: number,
  wants: number,
): ChildSpendingInsight {
  const share = total <= 0 ? 0 : wants / total;
  const percent = Math.round(share * 100);
  if (share >= CHILD_WANTS_HIGH) {
    return {
      level: 'merah',
      share,
      percent,
      message:
        `Lebih dari separuh pengeluaranmu (${percent}%) habis untuk keinginan. ` +
        'Coba tahan jajan dan pilih yang benar-benar perlu.',
    };
  }
  if (share >= CHILD_WANTS_MID) {
    return {
      level: 'waspada',
      share,
      percent,
      message:
        `Keinginanmu ${percent}% dari total pengeluaran. ` +
        'Masih wajar, tapi jaga supaya tidak makin naik.',
    };
  }
  return {
    level: 'aman',
    share,
    percent,
    message:
      'Bagus! Sebagian besar uangmu dipakai untuk kebutuhan. ' +
      `Keinginanmu hanya ${percent}%.`,
  };
}
