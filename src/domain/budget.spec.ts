import { describe, expect, it } from 'vitest';
import {
  availableForPlan,
  buildBudgetSnapshot,
  buildUsageSummary,
  USAGE_STATUS_LABELS,
} from './budget.js';

describe('domain/budget', () => {
  it('menghitung batas belanja = sisa awal + porsi pemasukan tambahan - alokasi Plan', () => {
    const budget = buildBudgetSnapshot({
      baseSisa: 2_500_000,
      extra: 200_000,
      planAllocation: 1_000_000,
    });
    expect(budget).toEqual({
      baseSisa: 2_500_000,
      extra: 200_000,
      planAllocation: 1_000_000,
      beforePlan: 2_700_000,
      unallocated: 1_700_000,
      overAllocated: false,
      limit: 1_700_000,
    });
  });

  it('membatasi batas belanja minimal 0 saat alokasi Plan berlebih', () => {
    const budget = buildBudgetSnapshot({
      baseSisa: 1_000_000,
      extra: 0,
      planAllocation: 1_200_000,
    });
    expect(budget.unallocated).toBe(-200_000);
    expect(budget.overAllocated).toBe(true);
    expect(budget.limit).toBe(0);
  });

  it('menghitung uang yang tersedia untuk satu rencana tanpa menghitung alokasinya sendiri', () => {
    const budget = buildBudgetSnapshot({
      baseSisa: 2_500_000,
      extra: 0,
      planAllocation: 1_000_000,
    });
    // Rencana dengan kebutuhan 350rb: 2,5jt - (1jt - 350rb) = 1,85jt.
    expect(availableForPlan(budget, 350_000)).toBe(1_850_000);
    // Rencana baru (belum punya alokasi): 2,5jt - 1jt = 1,5jt.
    expect(availableForPlan(budget, 0)).toBe(1_500_000);
  });

  it('menentukan status pemakaian tepat di ambang 70%, 90%, dan 100%', () => {
    expect(buildUsageSummary(699, 1000).status).toBe('aman');
    expect(buildUsageSummary(700, 1000)).toMatchObject({
      status: 'waspada',
      percent: 70,
      remaining: 300,
      statusLabel: 'Waspada 70%',
    });
    expect(buildUsageSummary(899, 1000).status).toBe('waspada');
    expect(buildUsageSummary(900, 1000).status).toBe('merah');
    expect(buildUsageSummary(999, 1000).status).toBe('merah');
    expect(buildUsageSummary(1000, 1000)).toMatchObject({
      status: 'melebihi',
      percent: 100,
      remaining: 0,
      statusLabel: 'Melebihi 100%',
    });
    expect(buildUsageSummary(1200, 1000)).toMatchObject({
      status: 'melebihi',
      percent: 120,
      remaining: -200,
      ratio: 1.2,
    });
  });

  it('menangani batas 0: aman bila tidak ada pengeluaran, melebihi bila ada', () => {
    expect(buildUsageSummary(0, 0)).toMatchObject({
      status: 'aman',
      ratio: 0,
      percent: 0,
      remaining: 0,
      statusLabel: USAGE_STATUS_LABELS.aman,
    });
    expect(buildUsageSummary(50_000, 0)).toMatchObject({
      status: 'melebihi',
      ratio: 1,
      percent: 100,
      remaining: -50_000,
    });
  });
});
