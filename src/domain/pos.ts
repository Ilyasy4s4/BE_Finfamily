// Pos anggaran: dari jatah mana sebuah pengeluaran diambil.
//
// Angka di Pengaturan Keuangan adalah jatah PERKIRAAN. Transaksi mengisi
// jatahnya masing-masing; hanya kelebihannya yang memotong bebas belanja.

import type { Kategori } from './classification.js';
import type { FinanceSetupValues } from './finance.js';

export type Pos = 'kebutuhan' | 'tagihan' | 'cicilan' | 'bebas';

export const POS_VALUES: readonly Pos[] = [
  'kebutuhan',
  'tagihan',
  'cicilan',
  'bebas',
];

const CICILAN_WORDS = new Set(['cicilan', 'angsuran']);
const TAGIHAN_WORDS = new Set([
  'tagihan', 'listrik', 'pln', 'pdam', 'internet', 'wifi', 'indihome',
  'pulsa', 'token', 'langganan',
]);

/** Pos untuk transaksi lama/tanpa pos: Primer = kebutuhan, lainnya = bebas. */
export function effectivePos(row: {
  pos?: Pos | null;
  kategori: Kategori;
}): Pos {
  return row.pos ?? (row.kategori === 'primer' ? 'kebutuhan' : 'bebas');
}

/** Usulan pos untuk transaksi baru, dari nama barang lalu kategori. */
export function suggestPos(name: string, kategori: Kategori): Pos {
  const words = name.toLowerCase().split(/[^a-z]+/);
  if (words.some((word) => CICILAN_WORDS.has(word))) return 'cicilan';
  if (words.some((word) => TAGIHAN_WORDS.has(word))) return 'tagihan';
  return effectivePos({ kategori });
}

export interface PosSummary {
  pos: Exclude<Pos, 'bebas'>;
  jatah: number;
  terpakai: number;
  /** jatah - terpakai; negatif jika jebol. */
  sisa: number;
}

export interface PosBreakdown {
  pos: PosSummary[];
  /** Belanja bebas + kelebihan semua pos di atas jatahnya. */
  bebasTerpakai: number;
}

export function summarizePos(
  rows: { pos?: Pos | null; kategori: Kategori; amount: number }[],
  setup: FinanceSetupValues | null,
): PosBreakdown {
  const spent: Record<Pos, number> = {
    kebutuhan: 0,
    tagihan: 0,
    cicilan: 0,
    bebas: 0,
  };
  for (const row of rows) spent[effectivePos(row)] += row.amount;

  const jatah = {
    kebutuhan: setup?.kebutuhan ?? 0,
    tagihan: setup?.tagihanLain ?? 0,
    cicilan: setup?.cicilan ?? 0,
  };
  const pos = (['kebutuhan', 'tagihan', 'cicilan'] as const).map((key) => ({
    pos: key,
    jatah: jatah[key],
    terpakai: spent[key],
    sisa: jatah[key] - spent[key],
  }));
  const lebih = pos.reduce((sum, item) => sum + Math.max(0, -item.sisa), 0);
  return { pos, bebasTerpakai: spent.bebas + lebih };
}
