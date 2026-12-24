// Utilitas tanggal tanpa jam (format YYYY-MM-DD) supaya perhitungan bulan
// tidak terpengaruh zona waktu mesin/server.

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export interface MonthParts {
  year: number;
  month: number;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function parseIsoDate(value: string): DateParts {
  if (!isValidIsoDate(value)) {
    throw new Error(`Tanggal tidak valid: ${value}`);
  }
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
}

export function toIsoDate(parts: DateParts): string {
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Tanggal hari ini menurut jam server (zona waktu lokal server). */
export function todayParts(now: Date = new Date()): DateParts {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export function todayIso(now: Date = new Date()): string {
  return toIsoDate(todayParts(now));
}

export function currentMonthKey(now: Date = new Date()): string {
  return monthKey(now.getFullYear(), now.getMonth() + 1);
}

export function monthKey(year: number, month: number): string {
  return `${pad(year, 4)}-${pad(month)}`;
}

export function parseMonthKey(value: string): MonthParts | null {
  if (!MONTH_KEY_RE.test(value)) return null;
  const [year, month] = value.split('-').map(Number);
  return { year, month };
}

export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** Awal bulan (tanggal 1) dari sebuah tanggal. */
export function firstDayOfMonth(parts: DateParts): DateParts {
  return { year: parts.year, month: parts.month, day: 1 };
}

export interface MonthRange {
  /** Tanggal pertama bulan (inklusif), format YYYY-MM-DD. */
  start: string;
  /** Tanggal pertama bulan berikutnya (eksklusif), format YYYY-MM-DD. */
  endExclusive: string;
}

export function monthRange(month: MonthParts): MonthRange {
  const year = month.month === 12 ? month.year + 1 : month.year;
  const nextMonth = month.month === 12 ? 1 : month.month + 1;
  return {
    start: toIsoDate({ year: month.year, month: month.month, day: 1 }),
    endExclusive: toIsoDate({ year, month: nextMonth, day: 1 }),
  };
}

export function addMonths(parts: DateParts, delta: number): DateParts {
  const total = parts.year * 12 + (parts.month - 1) + delta;
  const year = Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12 + 1;
  const day = Math.min(parts.day, daysInMonth(year, month));
  return { year, month, day };
}

/** Tanggal 1 pada bulan `monthsAgo` bulan sebelum bulan berjalan. */
export function firstDayMonthsAgo(monthsAgo: number, today: DateParts): string {
  return toIsoDate(
    addMonths({ year: today.year, month: today.month, day: 1 }, -monthsAgo),
  );
}

/** Tenggat Plan: bulan yang sama `years` tahun setelah startDate, tanggal 1. */
export function addYearsToFirstDay(parts: DateParts, years: number): DateParts {
  return { year: parts.year + years, month: parts.month, day: 1 };
}

/** Selisih bulan `to - from` (bisa negatif). */
export function monthsBetween(from: MonthParts, to: MonthParts): number {
  return (to.year - from.year) * 12 + (to.month - from.month);
}

/** Sisa hari di bulan berjalan setelah hari ini (0 pada hari terakhir). */
export function daysLeftInMonth(today: DateParts): number {
  return daysInMonth(today.year, today.month) - today.day;
}

/** Hari dalam bulan (1..31) untuk tanggal ISO. */
export function dayOfIsoDate(isoDate: string): number {
  return Number(isoDate.slice(8, 10));
}
