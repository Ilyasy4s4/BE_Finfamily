import { type DateParts, daysInMonth } from '../common/utils/date-only.js';
import { formatRupiah } from '../common/utils/money.js';
import type { BudgetSnapshot, UsageSummary, UsageStatus } from './budget.js';

/** Tip di kartu utama Beranda Kepala Keluarga / Pasangan. */
export function buildHomeTip(args: {
  isKepala: boolean;
  budget: BudgetSnapshot;
  summary: UsageSummary;
  remaining: number;
  now: DateParts;
}): string {
  const { isKepala, budget, summary, remaining, now } = args;
  if (budget.overAllocated) {
    return 'Alokasi Plan melebihi uang bulanan, jadi batas belanja jadi Rp 0. Atur ulang Plan.';
  }
  if (summary.limit <= 0) {
    return isKepala
      ? 'Batas belanja belum ada. Lengkapi Pengaturan Keuangan dulu.'
      : 'Batas belanja belum ada. Minta Kepala Keluarga melengkapi Pengaturan Keuangan.';
  }
  if (summary.status === 'melebihi') {
    return 'Pengeluaran sudah melewati batas bulan ini. Tahan dulu belanja Sekunder dan Tersier.';
  }
  const daysLeft = daysInMonth(now.year, now.month) - now.day + 1;
  const perDay = Math.trunc(remaining / daysLeft);
  const base =
    `Tersisa ${formatRupiah(remaining)} untuk ${daysLeft} hari ke depan ` +
    `(sekitar ${formatRupiah(perDay)} per hari).`;
  const advice =
    summary.status === 'aman'
      ? 'Pengeluaran masih terkendali.'
      : summary.status === 'waspada'
        ? 'Disarankan rem jajan santai ya!'
        : 'Batas hampir habis, rem belanja Sekunder dan Tersier.';
  return `${base} ${advice}`;
}

/** Tip di kartu utama Beranda Anak (null jika tidak perlu ditampilkan). */
export function buildChildTip(
  summary: UsageSummary,
  remaining: number,
  now: DateParts,
): string | null {
  if (summary.limit <= 0 || summary.status === 'melebihi') return null;
  const daysLeft = daysInMonth(now.year, now.month) - now.day + 1;
  const perDay = Math.trunc(remaining / daysLeft);
  const base =
    `Tersisa ${formatRupiah(remaining)} untuk ${daysLeft} hari ke depan ` +
    `(sekitar ${formatRupiah(perDay)} per hari).`;
  const advice =
    summary.status === 'aman'
      ? 'Pengeluaranmu masih aman.'
      : summary.status === 'waspada'
        ? 'Mulai kurangi jajan ya.'
        : 'Jatah hampir habis, tahan dulu belanja yang tidak perlu.';
  return `${base} ${advice}`;
}

export interface ChildAlert {
  level: 'info' | 'warning' | 'danger';
  status: UsageStatus | null;
  label: string | null;
  message: string;
}

/** Kotak peringatan Beranda Anak: jatah belum ada atau status Waspada ke atas. */
export function buildChildAlert(
  summary: UsageSummary,
  hasJatah: boolean,
): ChildAlert | null {
  if (!hasJatah) {
    return {
      level: 'info',
      status: null,
      label: null,
      message: 'Jatah belum ditetapkan oleh Kepala Keluarga.',
    };
  }
  if (summary.status === 'aman') return null;
  const level = summary.status === 'waspada' ? 'warning' : 'danger';
  const message =
    summary.status === 'waspada'
      ? `Pengeluaranmu sudah ${summary.percent}% dari jatah. Hati-hati ya.`
      : summary.status === 'merah'
        ? `Pengeluaranmu sudah ${summary.percent}% dari jatah dan hampir habis.`
        : 'Pengeluaranmu sudah melewati jatah bulan ini.';
  return { level, status: summary.status, label: summary.statusLabel, message };
}
