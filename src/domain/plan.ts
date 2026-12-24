import {
  type DateParts,
  firstDayOfMonth,
  monthsBetween,
  parseIsoDate,
  toIsoDate,
  addYearsToFirstDay,
} from '../common/utils/date-only.js';
import { clamp, divRoundHalfUp, formatRupiah } from '../common/utils/money.js';

export type PlanGoal =
  | 'pendidikan'
  | 'rumah'
  | 'pensiun'
  | 'darurat'
  | 'liburan'
  | 'lainnya';

export type PlanStatus =
  | 'tercapai'
  | 'hampirTercapai'
  | 'onTrack'
  | 'butuhAkselerasi';

export const PLAN_GOALS: readonly PlanGoal[] = [
  'pendidikan',
  'rumah',
  'pensiun',
  'darurat',
  'liburan',
  'lainnya',
];

export const PLAN_GOAL_LABELS: Record<PlanGoal, string> = {
  pendidikan: 'Dana pendidikan',
  rumah: 'Pembelian rumah',
  pensiun: 'Dana pensiun',
  darurat: 'Dana darurat',
  liburan: 'Liburan',
  lainnya: 'Lainnya',
};

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  tercapai: 'Tercapai',
  hampirTercapai: 'Hampir Tercapai',
  onTrack: 'On Track',
  butuhAkselerasi: 'Butuh Akselerasi',
};

export interface PlanDepositValues {
  amount: number;
  date: string;
  note?: string;
}

export interface PlanValues {
  id?: string;
  goal: PlanGoal;
  name: string;
  targetAmount: number;
  years: number;
  startDate: string;
  deposits: PlanDepositValues[];
}

export interface PlanMetrics {
  monthlySaving: number;
  saved: number;
  progress: number;
  remaining: number;
  /** Tenggat: bulan yang sama `years` tahun setelah startDate (tanggal 1). */
  deadline: string;
  monthsLeft: number;
  /** Uang yang perlu disisihkan per bulan mulai `now`. */
  monthlyNeed: number;
  status: PlanStatus;
  statusLabel: string;
  goalLabel: string;
  depositsCount: number;
}

export interface PlanAssessment {
  /** Uang bulanan yang tersedia untuk rencana ini. */
  available: number;
  needed: number;
  sufficient: boolean;
  /** Kekurangan per bulan (0 jika mencukupi). */
  shortfall: number;
  /** Lama waktu minimal (tahun, dibulatkan ke atas) agar uang tersedia cukup. */
  yearsNeeded: number | null;
}

/** Tenggat Plan dalam format YYYY-MM-DD (tanggal 1, bulan start + years). */
export function planDeadline(startDate: string, years: number): string {
  const start = parseIsoDate(startDate);
  return toIsoDate(addYearsToFirstDay(start, years));
}

/** Tabungan per bulan = target / (tahun x 12), dibulatkan ke rupiah terdekat. */
export function monthlySaving(targetAmount: number, years: number): number {
  const months = years * 12;
  return divRoundHalfUp(targetAmount, months);
}

export function totalSaved(deposits: { amount: number }[]): number {
  return deposits.reduce((sum, deposit) => sum + deposit.amount, 0);
}

export function remainingTarget(targetAmount: number, saved: number): number {
  return saved >= targetAmount ? 0 : targetAmount - saved;
}

export function planProgress(targetAmount: number, saved: number): number {
  if (targetAmount <= 0) return 0;
  return clamp(saved / targetAmount, 0, 1);
}

/** Sisa bulan sampai tenggat (minimal 0). */
export function planMonthsLeft(deadline: string, now: DateParts): number {
  const diff = monthsBetween(now, parseIsoDate(deadline));
  return diff < 0 ? 0 : diff;
}

/**
 * Uang yang perlu disisihkan per bulan mulai `now`: sisa target dibagi sisa
 * bulan sampai tenggat (dibulatkan ke rupiah terdekat). 0 jika sudah tercapai.
 */
export function planMonthlyNeed(
  remaining: number,
  monthsLeft: number,
): number {
  if (remaining <= 0) return 0;
  const months = monthsLeft < 1 ? 1 : monthsLeft;
  return divRoundHalfUp(remaining, months);
}

export function computePlanMetrics(
  plan: PlanValues,
  now: DateParts,
): PlanMetrics {
  const saved = totalSaved(plan.deposits);
  const remaining = remainingTarget(plan.targetAmount, saved);
  const progress = planProgress(plan.targetAmount, saved);
  const deadline = planDeadline(plan.startDate, plan.years);
  const monthsLeft = planMonthsLeft(deadline, now);
  const monthlyNeed = planMonthlyNeed(remaining, monthsLeft);

  let status: PlanStatus;
  if (saved >= plan.targetAmount) {
    status = 'tercapai';
  } else if (progress >= 0.9) {
    status = 'hampirTercapai';
  } else {
    const total = plan.years * 12;
    const elapsed = clamp(total - monthsLeft, 0, total);
    const ideal = elapsed / total;
    status = progress >= ideal * 0.9 ? 'onTrack' : 'butuhAkselerasi';
  }

  return {
    monthlySaving: monthlySaving(plan.targetAmount, plan.years),
    saved,
    progress,
    remaining,
    deadline,
    monthsLeft,
    monthlyNeed,
    status,
    statusLabel: PLAN_STATUS_LABELS[status],
    goalLabel: PLAN_GOAL_LABELS[plan.goal],
    depositsCount: plan.deposits.length,
  };
}

/** Perbandingan rencana dengan uang bulanan yang tersedia untuk rencana ini. */
export function assessPlan(
  plan: Pick<PlanValues, 'targetAmount' | 'years' | 'startDate' | 'deposits'>,
  available: number,
  now: DateParts,
): PlanAssessment {
  const metrics = computePlanMetrics({ ...plan, goal: 'lainnya', name: '' }, now);
  const needed = metrics.monthlyNeed;
  const sufficient = needed <= available;
  const shortfall = sufficient ? 0 : needed - available;
  let yearsNeeded: number | null = null;
  if (available > 0) {
    const perYear = available * 12;
    yearsNeeded = Math.ceil(metrics.remaining / perYear);
  }
  return { available, needed, sufficient, shortfall, yearsNeeded };
}

/** Saran untuk rencana yang uang tersedianya belum mencukupi. */
export function buildPlanAdvice(assessment: PlanAssessment): string {
  const needed = assessment.yearsNeeded;
  if (needed === null) {
    return 'Saran: kurangi pengeluaran Sekunder dan Tersier agar ada sisa uang bulanan, lalu atur ulang rencana.';
  }
  return `Saran: kurangi pengeluaran Sekunder atau Tersier sebesar ${formatRupiah(assessment.shortfall)} per bulan, atau perpanjang waktu menjadi ${needed} tahun dari sekarang.`;
}

/** Tanggal sekarang sebagai DateParts untuk perhitungan Plan. */
export function planNow(date: DateParts): DateParts {
  return firstDayOfMonth(date);
}
