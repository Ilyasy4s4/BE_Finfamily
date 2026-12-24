import { describe, expect, it } from 'vitest';
import type { DateParts } from '../common/utils/date-only.js';
import {
  assessPlan,
  buildPlanAdvice,
  computePlanMetrics,
  monthlySaving,
  planDeadline,
  planMonthsLeft,
  planMonthlyNeed,
  planProgress,
  remainingTarget,
  totalSaved,
  type PlanValues,
} from './plan.js';

const NOW: DateParts = { year: 2026, month: 12, day: 22 };

function plan(overrides: Partial<PlanValues> = {}): PlanValues {
  return {
    goal: 'liburan',
    name: 'Liburan Keluarga',
    targetAmount: 9_000_000,
    years: 1,
    startDate: '2026-06-01',
    deposits: Array.from({ length: 6 }, () => ({
      amount: 1_250_000,
      date: '2026-06-01',
      note: 'Setoran bulanan',
    })),
    ...overrides,
  };
}

describe('domain/plan', () => {
  it('menghitung tenggat selalu di tanggal 1 bulan yang sama setelah `years` tahun', () => {
    expect(planDeadline('2026-06-01', 1)).toBe('2027-06-01');
    expect(planDeadline('2026-12-22', 10)).toBe('2036-12-01');
    expect(planDeadline('2024-02-29', 2)).toBe('2026-02-01');
  });

  it('membulatkan tabungan bulanan ke rupiah terdekat (0,5 dibulatkan ke atas)', () => {
    expect(monthlySaving(9_000_000, 1)).toBe(750_000);
    expect(monthlySaving(38_000_000, 10)).toBeCloseTo(316_667, 0);
    expect(monthlySaving(1_000, 1)).toBe(83);
    expect(monthlySaving(6, 1)).toBe(1);
  });

  it('menghitung total setoran, sisa target, dan progres yang dijepit 0..1', () => {
    expect(totalSaved([{ amount: 100 }, { amount: 250 }])).toBe(350);
    expect(remainingTarget(1_000, 350)).toBe(650);
    expect(remainingTarget(1_000, 1_200)).toBe(0);
    expect(planProgress(1_000, 250)).toBe(0.25);
    expect(planProgress(1_000, 1_500)).toBe(1);
    expect(planProgress(0, 500)).toBe(0);
  });

  it('menghitung sisa bulan dan kebutuhan per bulan', () => {
    expect(planMonthsLeft('2027-06-01', NOW)).toBe(6);
    expect(planMonthsLeft('2026-12-01', NOW)).toBe(0);
    expect(planMonthsLeft('2026-01-01', NOW)).toBe(0);
    expect(planMonthlyNeed(0, 6)).toBe(0);
    expect(planMonthlyNeed(1_500_000, 6)).toBe(250_000);
    // Sisa bulan 0 tetap dihitung minimal 1 bulan.
    expect(planMonthlyNeed(1_200_000, 0)).toBe(1_200_000);
  });

  it('menghitung metrik rencana Liburan pada data seed', () => {
    const metrics = computePlanMetrics(plan(), NOW);
    expect(metrics).toMatchObject({
      monthlySaving: 750_000,
      saved: 7_500_000,
      remaining: 1_500_000,
      deadline: '2027-06-01',
      monthsLeft: 6,
      monthlyNeed: 250_000,
      status: 'onTrack',
      statusLabel: 'On Track',
      goalLabel: 'Liburan',
      depositsCount: 6,
    });
    expect(metrics.progress).toBeCloseTo(5 / 6, 6);
  });

  it('menentukan status tercapai, hampir tercapai, on track, dan butuh akselerasi', () => {
    expect(
      computePlanMetrics(
        plan({ deposits: [{ amount: 9_000_000, date: '2026-12-01' }] }),
        NOW,
      ),
    ).toMatchObject({
      status: 'tercapai',
      remaining: 0,
      progress: 1,
      monthlyNeed: 0,
    });

    expect(
      computePlanMetrics(
        plan({ targetAmount: 10_000_000, deposits: [{ amount: 9_500_000, date: '2026-12-01' }] }),
        NOW,
      ).status,
    ).toBe('hampirTercapai');

    // Belum ada setoran sama sekali padahal tenggat sudah lewat.
    expect(
      computePlanMetrics(
        plan({ startDate: '2025-01-01', deposits: [], targetAmount: 12_000_000 }),
        { year: 2026, month: 1, day: 1 },
      ),
    ).toMatchObject({ status: 'butuhAkselerasi', monthsLeft: 0, monthlyNeed: 12_000_000 });
  });

  it('menilai kecukupan uang bulanan untuk rencana + saran', () => {
    const p = plan({ targetAmount: 60_000_000, deposits: [], startDate: '2026-12-01' });
    // Kebutuhan per bulan 5jt, tersedia 3jt -> kurang 2jt per bulan.
    const assessment = assessPlan(p, 3_000_000, NOW);
    expect(assessment).toEqual({
      available: 3_000_000,
      needed: 5_000_000,
      sufficient: false,
      shortfall: 2_000_000,
      yearsNeeded: 2,
    });
    expect(buildPlanAdvice(assessment)).toBe(
      'Saran: kurangi pengeluaran Sekunder atau Tersier sebesar Rp 2.000.000 per bulan, atau perpanjang waktu menjadi 2 tahun dari sekarang.',
    );

    const enough = assessPlan(p, 5_000_000, NOW);
    expect(enough).toMatchObject({ sufficient: true, shortfall: 0, yearsNeeded: 1 });

    const noMoney = assessPlan(p, 0, NOW);
    expect(noMoney).toMatchObject({ sufficient: false, shortfall: 5_000_000, yearsNeeded: null });
    expect(buildPlanAdvice(noMoney)).toContain('kurangi pengeluaran Sekunder dan Tersier');
  });
});
