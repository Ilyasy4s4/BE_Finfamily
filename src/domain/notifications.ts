import { type DateParts, monthKey } from '../common/utils/date-only.js';
import { formatRupiah } from '../common/utils/money.js';
import type { UsageSummary } from './budget.js';
import {
  pengeluaranTetap,
  sisaUangBebas,
  type FinanceSetupValues,
} from './finance.js';
import {
  assessPlan,
  computePlanMetrics,
  type PlanValues,
} from './plan.js';

export type NotificationLevel = 'info' | 'warning' | 'danger';

/** Satu pengingat in-app; `id` stabil per bulan/kondisi. */
export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  level: NotificationLevel;
  /** Tab MainShell yang dibuka saat kartu diketuk (2 = Analisis, 3 = Plan). */
  actionTab: number | null;
}

export function notificationKey(month: Pick<DateParts, 'year' | 'month'>): string {
  return monthKey(month.year, month.month);
}

/**
 * Menyusun pengingat dari kondisi keuangan saat ini. Daftar notifikasi tidak
 * disimpan; yang disimpan hanya status "sudah dibaca".
 */
export function buildNotifications(args: {
  month: DateParts;
  summary: UsageSummary;
  setup: FinanceSetupValues | null;
  /** Plans sudah diurutkan berdasarkan tenggat terdekat. */
  plans: (PlanValues & { id: string })[];
  extraLimit: number;
}): NotificationItem[] {
  const { month, summary, setup, plans, extraLimit } = args;
  const key = notificationKey(month);
  const items: NotificationItem[] = [];

  if (setup === null) {
    return [
      {
        id: `empty-${key}`,
        title: 'Lengkapi pengaturan keuangan',
        message:
          'Isi pemasukan dan pengeluaran tetap agar batas belanja dan ' +
          'saran bisa dihitung.',
        level: 'info',
        actionTab: null,
      },
    ];
  }

  const sisa = sisaUangBebas(setup);

  if (sisa < 0) {
    items.push({
      id: `fixed-${key}`,
      title: 'Pengeluaran tetap melebihi pemasukan',
      message:
        `Total pengeluaran tetap ${formatRupiah(pengeluaranTetap(setup))} ` +
        `lebih besar ${formatRupiah(-sisa)} dari pemasukan. ` +
        'Kurangi atau negosiasi tagihan tetap dulu.',
      level: 'danger',
      actionTab: null,
    });
  }

  if (summary.limit > 0) {
    if (summary.ratio >= 1.0) {
      items.push({
        id: `budget-${key}-100`,
        title: 'Batas belanja sudah terlampaui',
        message:
          `Pengeluaran Sekunder + Tersier ${formatRupiah(summary.used)} ` +
          `melewati batas ${formatRupiah(summary.limit)}. ` +
          'Tahan belanja non-primer sampai akhir bulan.',
        level: 'danger',
        actionTab: 2,
      });
    } else if (summary.ratio >= 0.9) {
      items.push({
        id: `budget-${key}-90`,
        title: `Batas belanja tinggal ${100 - summary.percent}%`,
        message:
          `Pemakaian sudah ${summary.percent}% dari batas. ` +
          `Sisa ${formatRupiah(summary.limit - summary.used)} untuk ` +
          'Sekunder dan Tersier bulan ini.',
        level: 'danger',
        actionTab: 2,
      });
    } else if (summary.ratio >= 0.7) {
      items.push({
        id: `budget-${key}-70`,
        title: `Pemakaian batas sudah ${summary.percent}%`,
        message:
          `Sisa ${formatRupiah(summary.limit - summary.used)}. ` +
          'Mulai kurangi belanja Sekunder dan Tersier.',
        level: 'warning',
        actionTab: 2,
      });
    }
  }

  if (setup.gaji > 0) {
    const debtRatio = setup.cicilan / setup.gaji;
    if (debtRatio > 0.3) {
      items.push({
        id: `debt-${key}`,
        title: 'Cicilan cukup berat',
        message:
          `Cicilan ${Math.round(debtRatio * 100)}% dari pemasukan. ` +
          'Targetkan total cicilan di bawah 30%.',
        level: 'warning',
        actionTab: null,
      });
    }

    const billRatio = setup.tagihanLain / setup.gaji;
    if (billRatio > 0.15) {
      items.push({
        id: `bill-${key}`,
        title: 'Tagihan rutin perlu diaudit',
        message:
          `Tagihan rutin ${Math.round(billRatio * 100)}% dari pemasukan. ` +
          'Periksa langganan yang bisa ditunda.',
        level: 'warning',
        actionTab: null,
      });
    }
  }

  const beforePlan = sisa + extraLimit;
  const allocation = plans.reduce(
    (sum, plan) => sum + computePlanMetrics(plan, month).monthlyNeed,
    0,
  );
  for (const plan of plans.slice(0, 3)) {
    const ownNeed = computePlanMetrics(plan, month).monthlyNeed;
    const available = beforePlan - (allocation - ownNeed);
    const assessment = assessPlan(plan, available, month);
    if (assessment.sufficient) continue;
    const years = assessment.yearsNeeded;
    items.push({
      id: `plan-${plan.id}`,
      title: `Plan ${plan.name} belum tercapai`,
      message:
        `Perlu ${formatRupiah(assessment.needed)} per bulan, ` +
        `kurang ${formatRupiah(assessment.shortfall)}.` +
        `${years === null ? '' : ` Coba perpanjang ke ${years} tahun.`}`,
      level: 'warning',
      actionTab: 3,
    });
  }

  if (extraLimit > 0) {
    items.push({
      id: `income-${key}`,
      title: 'Batas belanja bertambah',
      message:
        `Pemasukan tambahan menambah ${formatRupiah(extraLimit)} ke ` +
        'batas belanja bulan ini.',
      level: 'info',
      actionTab: null,
    });
  }

  if (items.length === 0) {
    items.push({
      id: `safe-${key}`,
      title: 'Keuangan bulan ini masih aman',
      message:
        summary.limit > 0 && summary.used === 0
          ? 'Belum ada pengeluaran Sekunder atau Tersier. ' +
            `Batas ${formatRupiah(summary.limit)} masih utuh.`
          : 'Pemakaian batas masih di bawah 70%. ' +
            'Pertahankan pola belanja sekarang.',
      level: 'info',
      actionTab: 2,
    });
  }

  return items;
}
