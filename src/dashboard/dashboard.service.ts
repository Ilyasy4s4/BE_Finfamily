import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { And, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { User } from '../auth/entities/user.entity.js';
import {
  FAMILY_ROLE_LABELS,
  type AuthUser,
} from '../common/interfaces/auth-user.interface.js';
import {
  monthKey,
  monthRange,
  todayParts,
} from '../common/utils/date-only.js';
import { buildUsageSummary, type BudgetSnapshot, type UsageSummary } from '../domain/budget.js';
import {
  buildChildAlert,
  buildChildTip,
  buildHomeTip,
  type ChildAlert,
} from '../domain/home.js';
import {
  buildChildSpendingInsight,
  type ChildSpendingInsight,
} from '../domain/classification.js';
import {
  buildFinanceSetupView,
  buildFinancialInsight,
  type FinanceSetupView,
  type FinancialInsight,
} from '../domain/finance.js';
import {
  assessPlan,
  computePlanMetrics,
} from '../domain/plan.js';
import type { PosSummary } from '../domain/pos.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import {
  FinanceStateService,
  type CategoryTotals,
} from '../finance/finance-state.service.js';
import {
  NotificationsService,
  type NotificationView,
} from '../notifications/notifications.service.js';
import type { PlanView } from '../plans/plan-view.js';
import { toPlanView } from '../plans/plan-view.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import type { TransactionView } from '../transactions/transaction-view.js';
import { TransactionsService } from '../transactions/transactions.service.js';

export interface DashboardNotifications {
  month: string;
  items: NotificationView[];
  unreadCount: number;
  total: number;
}

/** Beranda Kepala Keluarga & Pasangan. */
export interface FamilyDashboardView {
  month: string;
  budget: BudgetSnapshot;
  totals: CategoryTotals;
  pos: PosSummary[];
  usage: UsageSummary;
  /** Sisa batas belanja = limit - used (bisa negatif). */
  remaining: number;
  setup: FinanceSetupView | null;
  insight: FinancialInsight | null;
  tip: string;
  notifications: DashboardNotifications;
  /** 3 transaksi keluarga terbaru (tanpa transaksi pribadi Anak). */
  recentTransactions: TransactionView[];
  /** Rencana belum tercapai dengan tenggat terdekat; null jika tidak ada. */
  targetPlan: PlanView | null;
}

export interface ChildDashboardMember {
  id: string;
  name: string;
  email: string;
  role: 'anak';
  roleLabel: string;
  allowance: number;
}

/** Beranda Anak: hanya jatah dan transaksi pribadi. */
export interface ChildDashboardView {
  month: string;
  member: ChildDashboardMember;
  allowance: number;
  hasJatah: boolean;
  /** Pemakaian jatah bulan berjalan (semua pengeluaran pribadi). */
  used: number;
  /** Sisa jatah; 0 bila jatah belum ditetapkan (bisa negatif bila melebihi). */
  remaining: number;
  usage: UsageSummary;
  totals: CategoryTotals;
  /** Kebutuhan (Primer). */
  needs: number;
  /** Keinginan (Sekunder + Tersier). */
  wants: number;
  insight: ChildSpendingInsight;
  alert: ChildAlert | null;
  tip: string | null;
  /** Transaksi pribadi terbaru (newest first, maksimal 3). */
  recentTransactions: TransactionView[];
}

const RECENT_LIMIT = 3;

function totalsOf(rows: Transaction[]): CategoryTotals {
  let primer = 0;
  let sekunder = 0;
  let tersier = 0;
  for (const row of rows) {
    if (row.kategori === 'primer') primer += row.amount;
    else if (row.kategori === 'sekunder') sekunder += row.amount;
    else if (row.kategori === 'tersier') tersier += row.amount;
  }
  return {
    primer,
    sekunder,
    tersier,
    total: primer + sekunder + tersier,
    used: sekunder + tersier,
  };
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(FamilyMember)
    private readonly members: Repository<FamilyMember>,
    private readonly state: FinanceStateService,
    private readonly transactionsService: TransactionsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Ringkasan Beranda Kepala Keluarga / Pasangan untuk bulan berjalan:
   * batas belanja, pemakaian, sisa, pengaturan, insight, tip, notifikasi,
   * transaksi keluarga terbaru, dan target Plan terdekat.
   */
  async family(user: AuthUser): Promise<FamilyDashboardView> {
    const month = this.state.resolveMonth();
    const [context, notificationResult, recentRows] = await Promise.all([
      this.state.getMonthContext(user.familyId, month),
      this.notificationsService.list(user, {
        month: monthKey(month.year, month.month),
      }),
      this.transactions.find({
        where: { familyId: user.familyId, isPersonal: false },
        order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
        take: RECENT_LIMIT,
      }),
    ]);

    const remaining = context.budget.limit - context.totals.used;
    const setup: FinanceSetupView | null =
      context.setup && context.setupRow
        ? buildFinanceSetupView(context.setup, context.setupRow.sekunderPercent)
        : null;
    const insight: FinancialInsight | null = context.setup
      ? buildFinancialInsight(context.setup)
      : null;
    const tip = buildHomeTip({
      isKepala: user.role === 'kepala',
      budget: context.budget,
      summary: context.usage,
      remaining,
      now: todayParts(),
    });

    // Rencana belum tercapai dengan tenggat terdekat (daftar sudah urut tenggat).
    const openPlan =
      context.plans.find(
        (plan) => computePlanMetrics(plan, context.phase).remaining > 0,
      ) ?? null;
    const targetPlan: PlanView | null = openPlan
      ? toPlanView(
          openPlan,
          assessPlan(
            openPlan,
            this.state.availableForPlan(context, openPlan.id),
            context.phase,
          ),
          context.phase,
        )
      : null;

    return {
      month: context.monthKey,
      budget: context.budget,
      totals: context.totals,
      pos: context.pos,
      usage: context.usage,
      remaining,
      setup,
      insight,
      tip,
      notifications: {
        month: notificationResult.month,
        items: notificationResult.items,
        unreadCount: notificationResult.unreadCount,
        total: notificationResult.total,
      },
      recentTransactions: await this.transactionsService.toViews(recentRows),
      targetPlan,
    };
  }

  /**
   * Ringkasan Beranda Anak: jatah bulan berjalan, pemakaian, sisa, kebutuhan
   * vs keinginan, kotak peringatan, tip, dan transaksi pribadi terbaru.
   */
  async child(user: AuthUser): Promise<ChildDashboardView> {
    const month = this.state.resolveMonth();
    const range = monthRange(month);
    const [memberRow, userRow, monthRows, recentRows] = await Promise.all([
      this.members.findOneBy({ familyId: user.familyId, userId: user.id }),
      this.users.findOneBy({ id: user.id }),
      this.transactions.find({
        where: {
          familyId: user.familyId,
          isPersonal: true,
          authorId: user.id,
          date: And(
            MoreThanOrEqual(range.start),
            LessThan(range.endExclusive),
          ),
        },
        order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
      }),
      this.transactions.find({
        where: {
          familyId: user.familyId,
          isPersonal: true,
          authorId: user.id,
        },
        order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
        take: RECENT_LIMIT,
      }),
    ]);
    if (!memberRow || !userRow) {
      throw new NotFoundException('Anggota keluarga tidak ditemukan');
    }

    const totals = totalsOf(monthRows);
    const allowance = memberRow.allowance;
    const hasJatah = allowance > 0;
    const used = totals.total;
    const usage = buildUsageSummary(used, allowance);
    const remaining = hasJatah ? allowance - used : 0;
    const today = todayParts();

    return {
      month: monthKey(month.year, month.month),
      member: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        role: 'anak',
        roleLabel: FAMILY_ROLE_LABELS.anak,
        allowance,
      },
      allowance,
      hasJatah,
      used,
      remaining,
      usage,
      totals,
      needs: totals.primer,
      wants: totals.sekunder + totals.tersier,
      insight: buildChildSpendingInsight(used, totals.sekunder + totals.tersier),
      alert: buildChildAlert(usage, hasJatah),
      tip: buildChildTip(usage, remaining, today),
      recentTransactions: await this.transactionsService.toViews(recentRows),
    };
  }
}
