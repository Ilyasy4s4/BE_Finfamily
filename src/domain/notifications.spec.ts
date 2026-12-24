import { describe, expect, it } from 'vitest';
import type { DateParts } from '../common/utils/date-only.js';
import { buildUsageSummary, type BudgetSnapshot } from './budget.js';
import { normalizeFinanceSetup } from './finance.js';
import { buildNotifications } from './notifications.js';
import type { PlanValues } from './plan.js';

const MONTH: DateParts = { year: 2026, month: 12, day: 1 };

const SEED_SETUP = normalizeFinanceSetup({
  gaji: 8_000_000,
  kebutuhan: 4_000_000,
  cicilan: 1_500_000,
});

function planWith(
  id: string,
  overrides: Partial<PlanValues> & { goal: PlanValues['goal'] },
): PlanValues & { id: string } {
  return {
    id,
    name: `Rencana ${id}`,
    targetAmount: 12_000_000,
    years: 1,
    startDate: '2026-12-01',
    deposits: [],
    ...overrides,
  };
}

describe('domain/notifications', () => {
  it('mengingatkan melengkapi pengaturan bila belum ada setup', () => {
    const items = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(0, 0),
      setup: null,
      plans: [],
      extraLimit: 0,
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'empty-2026-12', actionTab: null, level: 'info' });
  });

  it('menghasilkan notifikasi batas 70% untuk data seed', () => {
    const items = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(1_050_000, 1_500_000),
      setup: SEED_SETUP,
      plans: [
        planWith('p-liburan', {
          goal: 'liburan',
          targetAmount: 9_000_000,
          startDate: '2026-06-01',
          deposits: Array.from({ length: 6 }, () => ({
            amount: 1_250_000,
            date: '2026-06-01',
          })),
        }),
      ],
      extraLimit: 0,
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'budget-2026-12-70',
      level: 'warning',
      actionTab: 2,
    });
    expect(items[0].title).toBe('Pemakaian batas sudah 70%');
    expect(items[0].message).toContain('Sisa Rp 450.000');
  });

  it('menghasilkan notifikasi aman saat tidak ada kondisi yang perlu diingatkan', () => {
    const items = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(0, 1_500_000),
      setup: SEED_SETUP,
      plans: [],
      extraLimit: 0,
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'safe-2026-12', level: 'info', actionTab: 2 });
    expect(items[0].message).toContain('Batas Rp 1.500.000 masih utuh');
  });

  it('memilih level batas 90% dan 100%', () => {
    const at90 = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(950_000, 1_000_000),
      setup: SEED_SETUP,
      plans: [],
      extraLimit: 0,
    });
    expect(at90.map((item) => item.id)).toEqual(['budget-2026-12-90']);
    expect(at90[0].level).toBe('danger');

    const at100 = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(1_200_000, 1_000_000),
      setup: SEED_SETUP,
      plans: [],
      extraLimit: 0,
    });
    expect(at100.map((item) => item.id)).toEqual(['budget-2026-12-100']);
    expect(at100[0].title).toBe('Batas belanja sudah terlampaui');
  });

  it('mengingatkan pengeluaran tetap negatif, cicilan berat, dan tagihan rutin', () => {
    const negative = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(0, 0),
      setup: normalizeFinanceSetup({ gaji: 1_000_000, kebutuhan: 1_500_000, cicilan: 0 }),
      plans: [],
      extraLimit: 0,
    });
    expect(negative.map((item) => item.id)).toEqual(['fixed-2026-12']);
    expect(negative[0].level).toBe('danger');
    expect(negative[0].message).toContain('Total pengeluaran tetap Rp 1.500.000');
    expect(negative[0].message).toContain('Rp 500.000');

    const ratios = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(0, 2_500_000),
      setup: normalizeFinanceSetup({
        gaji: 10_000_000,
        kebutuhan: 2_000_000,
        cicilan: 3_500_000,
        tagihanLain: 2_000_000,
      }),
      plans: [],
      extraLimit: 0,
    });
    expect(ratios.map((item) => item.id)).toEqual(['debt-2026-12', 'bill-2026-12']);
    expect(ratios[0].message).toContain('Cicilan 35% dari pemasukan');
    expect(ratios[1].message).toContain('Tagihan rutin 20% dari pemasukan');
  });

  it('mengingatkan Plan yang uang tersedianya belum mencukupi', () => {
    const items = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(0, 3_000_000),
      setup: normalizeFinanceSetup({ gaji: 5_000_000, kebutuhan: 2_000_000, cicilan: 0 }),
      // Butuh 5jt/bulan, tersedia 3jt -> kurang 2jt, perlu diperpanjang ke 2 tahun.
      plans: [planWith('abc', { goal: 'pendidikan', targetAmount: 60_000_000 })],
      extraLimit: 0,
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'plan-abc', level: 'warning', actionTab: 3 });
    expect(items[0].message).toContain('Perlu Rp 5.000.000 per bulan, kurang Rp 2.000.000.');
    expect(items[0].message).toContain('Coba perpanjang ke 2 tahun.');
  });

  it('memberi info saat pemasukan tambahan menambah batas belanja', () => {
    const items = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(0, 1_500_000),
      setup: SEED_SETUP,
      plans: [],
      extraLimit: 200_000,
    });
    expect(items.map((item) => item.id)).toEqual(['income-2026-12']);
    expect(items[0].message).toContain('Rp 200.000');
  });

  it('memakai perhitungan limit > 0 sehingga batas Rp 0 tidak menghasilkan notifikasi budget', () => {
    const budget: BudgetSnapshot = {
      baseSisa: 0,
      extra: 0,
      planAllocation: 0,
      beforePlan: 0,
      unallocated: 0,
      overAllocated: false,
      limit: 0,
    };
    expect(budget.limit).toBe(0);
    const items = buildNotifications({
      month: MONTH,
      summary: buildUsageSummary(100_000, 0),
      setup: SEED_SETUP,
      plans: [],
      extraLimit: 0,
    });
    expect(items.map((item) => item.id)).toEqual(['safe-2026-12']);
  });
});
