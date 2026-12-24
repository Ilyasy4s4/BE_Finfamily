import { describe, expect, it } from 'vitest';
import {
  analyzeSentiment,
  buildChildSpendingInsight,
  classifyItemName,
} from './classification.js';

function repeated(word: string, times: number): string {
  return Array.from({ length: times }, () => word).join(' ');
}

describe('domain/classification', () => {
  it('mengklasifikasikan nama barang dengan urutan Tersier > Sekunder > Primer', () => {
    expect(classifyItemName('Beras 5 kg')).toBe('primer');
    expect(classifyItemName('Telur 1 kg')).toBe('primer');
    expect(classifyItemName('Sabun mandi')).toBe('primer');
    expect(classifyItemName('Keripik kentang')).toBe('sekunder');
    expect(classifyItemName('Es krim')).toBe('sekunder');
    expect(classifyItemName('Parfum branded')).toBe('tersier');
    expect(classifyItemName('Cincin emas')).toBe('tersier');
    // Sekunder menang atas Primer: "susu" primer tapi "kopi" sekunder.
    expect(classifyItemName('Kopi susu')).toBe('sekunder');
    // Tersier menang atas Sekunder.
    expect(classifyItemName('Parfum dan kopi')).toBe('tersier');
    // Tidak dikenal -> cadangan aman Sekunder.
    expect(classifyItemName('Parkir motor')).toBe('sekunder');
    expect(classifyItemName('')).toBe('sekunder');
  });

  it('menganalisis sentimen berdasarkan kata kunci positif/negatif', () => {
    expect(analyzeSentiment('Aplikasinya sangat membantu, mantap!')).toEqual({
      label: 'positif',
      score: 0.8,
    });
    expect(analyzeSentiment('Sering error dan membingungkan, kurang suka.')).toEqual({
      label: 'negatif',
      score: 0.7,
    });
    expect(analyzeSentiment('Aplikasi biasa saja')).toEqual({
      label: 'netral',
      score: 0.5,
    });
    expect(analyzeSentiment('')).toEqual({ label: 'netral', score: 0.5 });
    expect(analyzeSentiment(repeated('mantap', 6))).toEqual({
      label: 'positif',
      score: 0.95,
    });
    // Positif dan negatif sama banyak -> netral.
    expect(analyzeSentiment('bagus tapi error')).toEqual({ label: 'netral', score: 0.5 });
  });

  it('menilai porsi keinginan Anak: >= 50% merah, >= 30% waspada, sisanya aman', () => {
    const seed = buildChildSpendingInsight(450_000, 28_000);
    expect(seed).toMatchObject({ level: 'aman', percent: 6 });
    expect(seed.share).toBeCloseTo(28_000 / 450_000, 6);
    expect(seed.message).toContain('Keinginanmu hanya 6%');

    expect(buildChildSpendingInsight(100_000, 29_000).level).toBe('aman');
    expect(buildChildSpendingInsight(100_000, 30_000).level).toBe('waspada');
    expect(buildChildSpendingInsight(100_000, 50_000).level).toBe('merah');
    expect(buildChildSpendingInsight(0, 0)).toMatchObject({
      level: 'aman',
      share: 0,
      percent: 0,
    });
  });
});
