import type { DateParts } from '../common/utils/date-only.js';
import type { PlanRecord } from '../finance/finance-state.service.js';
import {
  buildPlanAdvice,
  computePlanMetrics,
  type PlanAssessment,
  type PlanGoal,
  type PlanStatus,
} from '../domain/plan.js';

export interface PlanDepositView {
  id: string;
  amount: number;
  date: string;
  note: string;
}

/** Bentuk rencana yang dikirim ke klien: data tersimpan + metrik + penilaian. */
export interface PlanView {
  id: string;
  goal: PlanGoal;
  goalLabel: string;
  name: string;
  targetAmount: number;
  years: number;
  startDate: string;
  deadline: string;
  deposits: PlanDepositView[];
  createdAt: string;
  updatedAt: string;
  /** Tabungan ideal per bulan = target / (tahun x 12). */
  monthlySaving: number;
  /** Total setoran yang sudah masuk. */
  saved: number;
  /** Sisa target yang belum tercapai (0 jika sudah tercapai). */
  remaining: number;
  /** Progres 0..1. */
  progress: number;
  monthsLeft: number;
  /** Uang yang perlu disisihkan per bulan mulai bulan acuan. */
  monthlyNeed: number;
  status: PlanStatus;
  statusLabel: string;
  depositsCount: number;
  /** Perbandingan kebutuhan bulanan dengan uang yang tersedia untuk rencana ini. */
  assessment: PlanAssessment;
  /** Saran jika uang tersedia belum mencukupi; null jika sudah cukup. */
  advice: string | null;
}

export function toPlanView(
  plan: PlanRecord,
  assessment: PlanAssessment,
  now: DateParts,
): PlanView {
  const metrics = computePlanMetrics(plan, now);
  return {
    id: plan.id,
    goal: plan.goal,
    goalLabel: metrics.goalLabel,
    name: plan.name,
    targetAmount: plan.targetAmount,
    years: plan.years,
    startDate: plan.startDate,
    deadline: plan.deadline,
    deposits: plan.deposits.map((deposit) => ({
      id: deposit.id,
      amount: deposit.amount,
      date: deposit.date,
      note: deposit.note,
    })),
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    monthlySaving: metrics.monthlySaving,
    saved: metrics.saved,
    remaining: metrics.remaining,
    progress: metrics.progress,
    monthsLeft: metrics.monthsLeft,
    monthlyNeed: metrics.monthlyNeed,
    status: metrics.status,
    statusLabel: metrics.statusLabel,
    depositsCount: metrics.depositsCount,
    assessment,
    advice: assessment.sufficient ? null : buildPlanAdvice(assessment),
  };
}
