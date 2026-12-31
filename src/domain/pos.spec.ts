import { describe, expect, it } from 'vitest';
import { normalizeFinanceSetup } from './finance.js';
import { effectivePos, suggestPos, summarizePos } from './pos.js';

const setup = normalizeFinanceSetup({
  gaji: 3_000_000,
  kebutuhan: 1_000_000,
  cicilan: 0,
  tagihanLain: 500_000,
});

describe('pos anggaran', () => {
  it('belanja dalam jatah tidak memotong bebas belanja', () => {
    const result = summarizePos(
      [
        { kategori: 'primer', amount: 300_000 },
        { kategori: 'primer', pos: 'tagihan', amount: 200_000 },
      ],
      setup,
    );
    expect(result.bebasTerpakai).toBe(0);
    expect(result.pos.map((p) => p.sisa)).toEqual([700_000, 300_000, 0]);
  });

  it('hanya kelebihan jatah yang memotong bebas belanja', () => {
    const result = summarizePos(
      [
        { kategori: 'primer', amount: 1_400_000 },
        { kategori: 'sekunder', amount: 100_000 },
      ],
      setup,
    );
    expect(result.bebasTerpakai).toBe(500_000);
  });

  it('mengusulkan pos dari nama barang', () => {
    expect(suggestPos('Bayar internet', 'sekunder')).toBe('tagihan');
    expect(suggestPos('Cicilan motor', 'sekunder')).toBe('cicilan');
    expect(suggestPos('Beras', 'primer')).toBe('kebutuhan');
    expect(suggestPos('Kopi', 'sekunder')).toBe('bebas');
    expect(effectivePos({ kategori: 'primer', pos: null })).toBe('kebutuhan');
  });
});
