import { describe, expect, it } from 'vitest';
import {
  clamp,
  divRoundHalfUp,
  formatNumber,
  formatRupiah,
} from './money.js';

describe('common/utils/money', () => {
  it('memformat angka dengan pemisah ribuan titik', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(1000)).toBe('1.000');
    expect(formatNumber(1_500_000)).toBe('1.500.000');
    expect(formatNumber(-500_000)).toBe('-500.000');
    expect(formatNumber(12_345_678)).toBe('12.345.678');
  });

  it('memformat rupiah dengan awalan Rp', () => {
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(45_000)).toBe('Rp 45.000');
    expect(formatRupiah(8_000_000)).toBe('Rp 8.000.000');
    expect(formatRupiah(-500_000)).toBe('-Rp 500.000');
  });

  it('membagi bulat dengan pembulatan ke atas pada 0,5', () => {
    expect(divRoundHalfUp(1, 2)).toBe(1);
    expect(divRoundHalfUp(1, 3)).toBe(0);
    expect(divRoundHalfUp(5, 2)).toBe(3);
    expect(divRoundHalfUp(1000, 12)).toBe(83);
    expect(divRoundHalfUp(6, 12)).toBe(1);
    expect(divRoundHalfUp(38_000_000, 120)).toBe(316_667);
  });

  it('menjepit nilai pada rentang min..max', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });
});
