import { describe, expect, it } from 'vitest';
import type { DateParts } from '../common/utils/date-only.js';
import { buildBudgetSnapshot, buildUsageSummary } from './budget.js';
import { normalizeFinanceSetup, type FinanceSetupValues } from './finance.js';
import type { PlanValues } from './plan.js';
import { buildSavingAdvice } from './saving-advice.js';

const SEED_SETUP: FinanceSetupValues = normalizeFinanceSetup({
  gaji: 8_000_000,
  kebutuhan: 4_000_000,
  cicilan: 1_500_000,
});

const SEED_BUDGET = buildBudgetSnapshot({
  baseSisa: 2_500_000,
  extra: 0,
  planAllocation: 1_000_000,
});

const ACTIVE_PLAN: PlanValues & { id: string } = {
  id: 'plan-liburan',
  goal: 'liburan',
  name: 'Liburan Keluarga',
  targetAmount: 9_000_000,
  years: 1,
  startDate: '2026-06-01',
  deposits: [],
};

describe('domain/saving-advice', () => {
  it('tidak memberi saran bila belum ada setup atau sisa uang bebas <= 0', () => {
    expect(
      buildSavingAdvice({
        setup: null,
        budget: SEED_BUDGET,
        plans: [],
        usage: buildUsageSummary(0, 1_500_000),
        now: { year: 2026, month: 12, day: 15 },
      }),
    ).toBeNull();

    expect(
      buildSavingAdvice({
        setup: normalizeFinanceSetup({ gaji: 4_000_000, kebutuhan: 4_000_000, cicilan: 0 }),
        budget: buildBudgetSnapshot({ baseSisa: 0, extra: 0, planAllocation: 0 }),
        plans: [],
        usage: buildUsageSummary(0, 0),
        now: { year: 2026, month: 12, day: 15 },
      }),
    ).toBeNull();
  });

  it('meminta fokus kebutuhan saat kondisi keuangan ketat', () => {
    const advice = buildSavingAdvice({
      setup: normalizeFinanceSetup({ gaji: 4_000_000, kebutuhan: 3_400_000, cicilan: 400_000 }),
      budget: buildBudgetSnapshot({ baseSisa: 200_000, extra: 0, planAllocation: 0 }),
      plans: [],
      usage: buildUsageSummary(0, 200_000),
      now: { year: 2026, month: 12, day: 10 },
    });
    expect(advice).toMatchObject({
      kind: 'fokusKebutuhan',
      amount: 0,
      actionLabel: null,
      prefill: null,
      depositPlanId: null,
    });
  });

  it('menyarankan tujuan lain saat dana darurat sudah ada (data seed)', () => {
    const advice = buildSavingAdvice({
      setup: SEED_SETUP,
      budget: SEED_BUDGET,
      plans: [{ ...ACTIVE_PLAN, goal: 'darurat', id: 'plan-darurat' }, ACTIVE_PLAN],
      usage: buildUsageSummary(700_000, 1_500_000),
      now: { year: 2026, month: 12, day: 22 },
    });
    expect(advice).toMatchObject({
      kind: 'tujuanLain',
      amount: 750_000,
      actionLabel: 'Buat rencana',
      prefill: null,
      depositPlanId: null,
    });
    expect(advice?.message).toContain('Rp 1.500.000 yang belum dialokasikan');
  });

  it('menyarankan dana darurat lebih dulu bila belum ada Plan darurat', () => {
    const advice = buildSavingAdvice({
      setup: normalizeFinanceSetup({
        gaji: 8_000_000,
        kebutuhan: 4_000_000,
        cicilan: 1_500_000,
        anggota: 2,
      }),
      // Sisa awal 2,5jt, alokasi plan 0 -> bebas 2,5jt, 50% = 1,25jt.
      budget: buildBudgetSnapshot({ baseSisa: 2_500_000, extra: 0, planAllocation: 0 }),
      plans: [ACTIVE_PLAN],
      usage: buildUsageSummary(700_000, 2_500_000),
      now: { year: 2026, month: 12, day: 22 },
    });
    // Ada tanggungan: 6 x 5,5jt = 33jt; 1,25jt/bulan -> 15jt/tahun -> 3 tahun.
    expect(advice).toMatchObject({
      kind: 'danaDarurat',
      amount: 1_250_000,
      actionLabel: 'Buat dana darurat',
      depositPlanId: null,
      prefill: {
        goal: 'darurat',
        name: 'Dana Darurat',
        targetAmount: 33_000_000,
        years: 3,
      },
    });
  });

  it('menyarankan setor sisa belanja di akhir bulan saat masih longgar', () => {
    // Desember 31: sisa 0 hari; limit 1,5jt, used 0,5jt -> leftover 1jt -> setor 500rb.
    const advice = buildSavingAdvice({
      setup: SEED_SETUP,
      budget: SEED_BUDGET,
      plans: [ACTIVE_PLAN],
      usage: buildUsageSummary(500_000, 1_500_000),
      now: { year: 2026, month: 12, day: 31 },
    });
    expect(advice).toMatchObject({
      kind: 'sisaBulan',
      amount: 500_000,
      actionLabel: 'Setor sekarang',
      depositPlanId: ACTIVE_PLAN.id,
      prefill: null,
    });
    expect(advice?.message).toContain('Liburan Keluarga');
  });

  it('mengabaikan uang belum teralokasi bila kurang dari Rp 50.000', () => {
    const now: DateParts = { year: 2026, month: 12, day: 15 };
    const advice = buildSavingAdvice({
      setup: SEED_SETUP,
      budget: buildBudgetSnapshot({ baseSisa: 1_050_000, extra: 0, planAllocation: 1_010_000 }),
      plans: [ACTIVE_PLAN],
      usage: buildUsageSummary(50_000, 40_000),
      now,
    });
    expect(advice).toBeNull();
  });
});
