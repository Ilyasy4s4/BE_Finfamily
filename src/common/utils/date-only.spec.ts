import { describe, expect, it } from 'vitest';
import {
  addMonths,
  addYearsToFirstDay,
  currentMonthKey,
  dayOfIsoDate,
  daysInMonth,
  daysLeftInMonth,
  firstDayMonthsAgo,
  firstDayOfMonth,
  isValidIsoDate,
  monthKey,
  monthKeyOf,
  monthRange,
  monthsBetween,
  parseMonthKey,
  todayIso,
  toIsoDate,
} from './date-only.js';

describe('common/utils/date-only', () => {
  it('memvalidasi tanggal ISO YYYY-MM-DD dengan benar, termasuk tahun kabisat', () => {
    expect(isValidIsoDate('2026-12-22')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-00-10')).toBe(false);
    expect(isValidIsoDate('2026-1-01')).toBe(false);
    expect(isValidIsoDate('22-12-2026')).toBe(false);
  });

  it('menghitung jumlah hari dan rentang bulan (termasuk Desember -> Januari)', () => {
    expect(daysInMonth(2026, 12)).toBe(31);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(monthRange({ year: 2026, month: 12 })).toEqual({
      start: '2026-12-01',
      endExclusive: '2027-01-01',
    });
    expect(monthRange({ year: 2026, month: 2 })).toEqual({
      start: '2026-02-01',
      endExclusive: '2026-03-01',
    });
  });

  it('memformat dan mem-parse month key', () => {
    expect(monthKey(2026, 3)).toBe('2026-03');
    expect(parseMonthKey('2026-03')).toEqual({ year: 2026, month: 3 });
    expect(parseMonthKey('2026-13')).toBeNull();
    expect(parseMonthKey('2026-3')).toBeNull();
    expect(monthKeyOf('2026-12-22')).toBe('2026-12');
    expect(currentMonthKey(new Date(2026, 11, 22))).toBe('2026-12');
  });

  it('menambah bulan dengan menjepit tanggal ke akhir bulan', () => {
    expect(addMonths({ year: 2026, month: 1, day: 31 }, 1)).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
    expect(addMonths({ year: 2026, month: 12, day: 15 }, 1)).toEqual({
      year: 2027,
      month: 1,
      day: 15,
    });
    expect(addMonths({ year: 2026, month: 1, day: 15 }, -1)).toEqual({
      year: 2025,
      month: 12,
      day: 15,
    });
  });

  it('menghitung tanggal 1 beberapa bulan lalu, tenggat tahun, dan selisih bulan', () => {
    expect(firstDayMonthsAgo(40, { year: 2026, month: 12, day: 22 })).toBe('2023-08-01');
    expect(firstDayMonthsAgo(0, { year: 2026, month: 12, day: 22 })).toBe('2026-12-01');
    expect(
      toIsoDate(addYearsToFirstDay({ year: 2026, month: 6, day: 15 }, 1)),
    ).toBe('2027-06-01');
    expect(firstDayOfMonth({ year: 2026, month: 12, day: 22 })).toEqual({
      year: 2026,
      month: 12,
      day: 1,
    });
    expect(monthsBetween({ year: 2026, month: 12 }, { year: 2027, month: 6 })).toBe(6);
    expect(monthsBetween({ year: 2027, month: 6 }, { year: 2026, month: 12 })).toBe(-6);
  });

  it('mengambil hari ini dari jam lokal server', () => {
    const now = new Date(2026, 11, 22, 23, 59, 59);
    expect(todayIso(now)).toBe('2026-12-22');
    expect(daysLeftInMonth({ year: 2026, month: 12, day: 22 })).toBe(9);
    expect(daysLeftInMonth({ year: 2026, month: 12, day: 31 })).toBe(0);
    expect(dayOfIsoDate('2026-12-22')).toBe(22);
  });
});
