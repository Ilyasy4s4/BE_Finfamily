import {
  type DateParts,
  daysInMonth,
} from '../common/utils/date-only.js';
import { formatRupiah } from '../common/utils/money.js';
import type { BudgetSnapshot, UsageSummary } from './budget.js';
import {
  classifyFinanceCondition,
  pengeluaranTetap,
  sisaUangBebas,
  jumlahTanggungan,
  type FinanceSetupValues,
} from './finance.js';
import {
  computePlanMetrics,
  type PlanGoal,
  type PlanValues,
} from './plan.js';

export type SavingAdviceKind =
  | 'danaDarurat'
  | 'tujuanLain'
  | 'sisaBulan'
  | 'fokusKebutuhan';

export interface PlanPrefill {
  goal: PlanGoal;
  name: string;
  targetAmount: number;
  years: number;
}

/** Isian awal untuk form Tambah Rencana yang datang dari saran. */
export interface SavingAdvice {
  kind: SavingAdviceKind;
  title: string;
  message: string;
  /** Nominal yang disarankan per bulan (atau sekali setor untuk sisaBulan). */
  amount: number;
  /** null = hanya informasi, tanpa tombol aksi. */
  actionLabel: string | null;
  prefill: PlanPrefill | null;
  /** Diisi jika tombol membuka form Setor untuk rencana ini. */
  depositPlanId: string | null;
}

const STEP = 50_000;

function floorStep(value: number): number {
  return Math.floor(value / STEP) * STEP;
}

/**
 * Saran menabung dari aplikasi.
 *
 * Urutan: (1) kondisi ketat -> fokus kebutuhan, (2) akhir bulan dan batas
 * belanja masih longgar -> setor sisanya ke Plan, (3) ada uang yang belum
 * dialokasikan -> dana darurat dulu, lalu tujuan lain.
 */
export function buildSavingAdvice(args: {
  setup: FinanceSetupValues | null;
  budget: BudgetSnapshot;
  /** Plans sudah diurutkan berdasarkan tenggat terdekat. */
  plans: (PlanValues & { id: string })[];
  usage: UsageSummary;
  now: DateParts;
}): SavingAdvice | null {
  const { setup, budget, plans, usage, now } = args;
  if (setup === null || sisaUangBebas(setup) <= 0) return null;

  const condition = classifyFinanceCondition(setup);
  if (condition === 'kritis' || condition === 'overleveraged') {
    return {
      kind: 'fokusKebutuhan',
      title: 'Fokus kebutuhan dulu',
      message:
        'Keuangan bulan ini masih ketat. Penuhi kebutuhan pokok lebih ' +
        'dulu. Saran menabung muncul saat ada uang lebih.',
      amount: 0,
      actionLabel: null,
      prefill: null,
      depositPlanId: null,
    };
  }

  const active = plans.filter(
    (plan) => computePlanMetrics(plan, now).remaining > 0,
  );

  // Akhir bulan dan batas belanja masih longgar: setor sebagian sisanya.
  const daysLeft = daysInMonth(now.year, now.month) - now.day;
  if (
    daysLeft <= 7 &&
    active.length > 0 &&
    budget.limit > 0 &&
    usage.status === 'aman'
  ) {
    const leftover = budget.limit - usage.used;
    const amount = floorStep(Math.floor(leftover / 2));
    if (amount >= STEP) {
      const target =
        active.find(
          (plan) => computePlanMetrics(plan, now).status === 'butuhAkselerasi',
        ) ?? active[0];
      return {
        kind: 'sisaBulan',
        title: 'Batas belanja masih longgar',
        message:
          `Batas belanja bulan ini tersisa ${formatRupiah(leftover)}. ` +
          `Setorkan sekitar ${formatRupiah(amount)} ke ${target.name} ` +
          'supaya lebih cepat tercapai.',
        amount,
        actionLabel: 'Setor sekarang',
        prefill: null,
        depositPlanId: target.id,
      };
    }
  }

  // Ada uang bulanan yang belum dialokasikan ke Plan mana pun.
  const free = budget.unallocated;
  if (free < STEP) return null;

  const share = condition === 'aman' ? 0.5 : 0.3;
  let amount = floorStep(Math.floor(free * share));
  if (amount < STEP) amount = STEP;

  const hasEmergency = plans.some((plan) => plan.goal === 'darurat');
  const fixedCost = pengeluaranTetap(setup);
  if (!hasEmergency && fixedCost > 0) {
    const months = jumlahTanggungan(setup) > 0 ? 6 : 3;
    const raw = months * fixedCost;
    const target = Math.ceil(raw / 100_000) * 100_000;
    const perYear = amount * 12;
    const years = Math.min(50, Math.max(1, Math.ceil(target / perYear)));
    return {
      kind: 'danaDarurat',
      title: 'Mulai dari dana darurat',
      message:
        `Kamu punya ${formatRupiah(free)} yang belum dialokasikan. ` +
        `Dana darurat sebaiknya ${months} bulan biaya tetap ` +
        `(${formatRupiah(target)}). Menyisihkan sekitar ` +
        `${formatRupiah(amount)} per bulan, targetnya tercapai ` +
        `dalam ±${years} tahun.`,
      amount,
      actionLabel: 'Buat dana darurat',
      prefill: {
        goal: 'darurat',
        name: 'Dana Darurat',
        targetAmount: target,
        years,
      },
      depositPlanId: null,
    };
  }

  return {
    kind: 'tujuanLain',
    title: 'Ada uang yang bisa ditabung',
    message:
      `Kamu punya ${formatRupiah(free)} yang belum dialokasikan. ` +
      `Menyisihkan sekitar ${formatRupiah(amount)} per bulan bisa untuk ` +
      'tujuan lain seperti pendidikan, rumah, atau liburan.',
    amount,
    actionLabel: 'Buat rencana',
    prefill: null,
    depositPlanId: null,
  };
}
