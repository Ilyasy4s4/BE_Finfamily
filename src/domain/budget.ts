// Ringkasan uang bulanan satu ruang pada satu bulan.
//
// Rumusnya satu-satunya di aplikasi:
//   sisa awal (Pengaturan Awal) + porsi pemasukan tambahan
//   - alokasi Plan = batas belanja Sekunder + Tersier.

export interface BudgetSnapshot {
  /** Sisa uang dari Pengaturan Awal (gaji - kebutuhan - cicilan - tagihan). */
  baseSisa: number;
  /** Porsi pemasukan tambahan yang boleh menambah batas belanja bulan ini. */
  extra: number;
  /** Total uang yang disisihkan untuk semua Plan aktif per bulan. */
  planAllocation: number;
  /** Uang bulanan sebelum dikurangi Plan. */
  beforePlan: number;
  /** Uang yang belum dialokasikan (bisa negatif jika Plan berlebih). */
  unallocated: number;
  overAllocated: boolean;
  /** Batas belanja Sekunder + Tersier (tidak pernah di bawah 0). */
  limit: number;
}

export function buildBudgetSnapshot(input: {
  baseSisa: number;
  extra: number;
  planAllocation: number;
}): BudgetSnapshot {
  const beforePlan = input.baseSisa + input.extra;
  const unallocated = beforePlan - input.planAllocation;
  return {
    baseSisa: input.baseSisa,
    extra: input.extra,
    planAllocation: input.planAllocation,
    beforePlan,
    unallocated,
    overAllocated: unallocated < 0,
    limit: unallocated < 0 ? 0 : unallocated,
  };
}

/**
 * Uang yang tersedia untuk satu rencana: uang bulanan dikurangi alokasi
 * rencana LAIN. Untuk rencana baru (belum disimpan) kirim ownMonthlyNeed = 0.
 */
export function availableForPlan(
  budget: BudgetSnapshot,
  ownMonthlyNeed: number,
): number {
  return budget.beforePlan - (budget.planAllocation - ownMonthlyNeed);
}

export type UsageStatus = 'aman' | 'waspada' | 'merah' | 'melebihi';

export const USAGE_STATUS_LABELS: Record<UsageStatus, string> = {
  aman: 'Aman',
  waspada: 'Waspada 70%',
  merah: 'Merah 90%',
  melebihi: 'Melebihi 100%',
};

export interface UsageSummary {
  /** Total pengeluaran Sekunder + Tersier. */
  used: number;
  /** Batas belanja (atau jatah untuk Anak). */
  limit: number;
  ratio: number;
  percent: number;
  /** limit - used; bisa negatif jika melebihi batas. */
  remaining: number;
  status: UsageStatus;
  statusLabel: string;
}

/**
 * Status pemakaian: Aman < 70%, Waspada >= 70%, Merah >= 90%,
 * Melebihi >= 100% (test case ANL_017). Memakai bilangan bulat agar ambang
 * tepat di 70%, 90%, dan 100%.
 */
export function buildUsageSummary(used: number, limit: number): UsageSummary {
  const ratio = limit <= 0 ? (used > 0 ? 1 : 0) : used / limit;
  const percent = Math.round(ratio * 100);
  let status: UsageStatus;
  if (limit <= 0) {
    status = used > 0 ? 'melebihi' : 'aman';
  } else if (used >= limit) {
    status = 'melebihi';
  } else if (used * 10 >= limit * 9) {
    status = 'merah';
  } else if (used * 10 >= limit * 7) {
    status = 'waspada';
  } else {
    status = 'aman';
  }
  return {
    used,
    limit,
    ratio,
    percent,
    remaining: limit - used,
    status,
    statusLabel: USAGE_STATUS_LABELS[status],
  };
}
