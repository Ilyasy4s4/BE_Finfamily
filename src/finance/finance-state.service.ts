import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { And, In, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import {
  currentMonthKey,
  firstDayOfMonth,
  monthKey,
  type DateParts,
  type MonthParts,
  type MonthRange,
  monthRange,
  parseMonthKey,
} from '../common/utils/date-only.js';
import {
  buildBudgetSnapshot,
  buildUsageSummary,
  type BudgetSnapshot,
  type UsageSummary,
} from '../domain/budget.js';
import {
  normalizeFinanceSetup,
  sisaUangBebas,
  type FinanceSetupValues,
} from '../domain/finance.js';
import {
  computePlanMetrics,
  type PlanGoal,
  type PlanValues,
} from '../domain/plan.js';
import { summarizePos, type PosSummary } from '../domain/pos.js';
import { ExtraIncome } from '../incomes/entities/extra-income.entity.js';
import { PlanDeposit } from '../plans/entities/plan-deposit.entity.js';
import { Plan } from '../plans/entities/plan.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { FinanceSetup } from './entities/finance-setup.entity.js';

/** Plan lengkap dengan id & setoran (bentuk yang dipakai logika domain). */
export interface PlanRecord extends PlanValues {
  id: string;
  goal: PlanGoal;
  name: string;
  targetAmount: number;
  years: number;
  startDate: string;
  deadline: string;
  deposits: { id: string; amount: number; date: string; note: string }[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryTotals {
  primer: number;
  sekunder: number;
  tersier: number;
  total: number;
  /** Pemakaian bebas belanja: pos bebas + kelebihan pos lain. */
  used: number;
}

export interface MonthContext {
  month: MonthParts;
  monthKey: string;
  /** Tanggal 1 bulan tersebut, untuk perhitungan Plan. */
  phase: DateParts;
  range: MonthRange;
  setupRow: FinanceSetup | null;
  setup: FinanceSetupValues | null;
  /** Porsi pemasukan tambahan bulan ini yang boleh menambah batas belanja. */
  extra: number;
  plans: PlanRecord[];
  planAllocation: number;
  budget: BudgetSnapshot;
  totals: CategoryTotals;
  usage: UsageSummary;
  /** Jatah & pemakaian pos kebutuhan, tagihan, cicilan. */
  pos: PosSummary[];
}

/**
 * Sumber tunggal perhitungan uang bulanan satu ruang keluarga:
 *   sisa awal (Pengaturan Keuangan) + porsi pemasukan tambahan
 *   - alokasi semua Plan = batas belanja Sekunder + Tersier.
 * Dipakai Beranda, Analisis, Plan, Notifikasi, dan Dashboard supaya
 * angkanya selalu konsisten.
 */
@Injectable()
export class FinanceStateService {
  constructor(
    @InjectRepository(FinanceSetup)
    private readonly setups: Repository<FinanceSetup>,
    @InjectRepository(ExtraIncome)
    private readonly incomes: Repository<ExtraIncome>,
    @InjectRepository(Plan)
    private readonly plans: Repository<Plan>,
    @InjectRepository(PlanDeposit)
    private readonly deposits: Repository<PlanDeposit>,
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
  ) {}

  /** Bulan dari query `YYYY-MM`; kosong = bulan berjalan (waktu lokal server). */
  resolveMonth(month?: string): MonthParts {
    if (!month) {
      return parseMonthKey(currentMonthKey()) as MonthParts;
    }
    const parsed = parseMonthKey(month);
    if (!parsed) {
      throw new BadRequestException('Bulan harus berformat YYYY-MM');
    }
    return parsed;
  }

  setupValues(row: FinanceSetup | null): FinanceSetupValues | null {
    if (!row) return null;
    return normalizeFinanceSetup({
      gaji: row.gaji,
      kebutuhan: row.kebutuhan,
      cicilan: row.cicilan,
      tabungan: row.tabungan,
      tagihanLain: row.tagihanLain,
      housing: row.housing,
      anggota: row.anggota,
      anakSekolah: row.anakSekolah,
    });
  }

  /** Semua Plan satu keluarga beserta setorannya, urut tenggat terdekat. */
  async loadPlans(familyId: string): Promise<PlanRecord[]> {
    const rows = await this.plans.find({
      where: { familyId },
      order: { deadline: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
    if (rows.length === 0) return [];
    const depositRows = await this.deposits.find({
      where: { planId: In(rows.map((row) => row.id)) },
      order: { date: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
    const byPlan = new Map<string, PlanRecord['deposits']>();
    for (const deposit of depositRows) {
      const list = byPlan.get(deposit.planId) ?? [];
      list.push({
        id: deposit.id,
        amount: deposit.amount,
        date: deposit.date,
        note: deposit.note,
      });
      byPlan.set(deposit.planId, list);
    }
    return rows.map((row) => ({
      id: row.id,
      goal: row.goal,
      name: row.name,
      targetAmount: row.targetAmount,
      years: row.years,
      startDate: row.startDate,
      deadline: row.deadline,
      deposits: byPlan.get(row.id) ?? [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }

  /** Total alokasi bulanan semua Plan pada bulan tertentu. */
  planAllocationOf(plans: PlanRecord[], phase: DateParts): number {
    return plans.reduce((sum, plan) => {
      // Plan yang sudah tercapai tidak lagi mengurangi batas belanja.
      if (computePlanMetrics(plan, phase).remaining <= 0) return sum;
      return sum + computePlanMetrics(plan, phase).monthlyNeed;
    }, 0);
  }

  /** Uang yang tersedia untuk satu rencana (dikurangi alokasi rencana lain). */
  availableForPlan(context: MonthContext, planId: string | null): number {
    const own = planId
      ? (context.plans.find((plan) => plan.id === planId) ?? null)
      : null;
    const ownNeed =
      own && computePlanMetrics(own, context.phase).remaining > 0
        ? computePlanMetrics(own, context.phase).monthlyNeed
        : 0;
    return context.budget.beforePlan - (context.budget.planAllocation - ownNeed);
  }

  /** Total pengeluaran keluarga (tanpa transaksi pribadi Anak) satu bulan. */
  totalsOf(rows: Transaction[], bebasTerpakai: number): CategoryTotals {
    let primer = 0;
    let sekunder = 0;
    let tersier = 0;
    for (const row of rows) {
      if (row.isPersonal) continue;
      if (row.kategori === 'primer') primer += row.amount;
      else if (row.kategori === 'sekunder') sekunder += row.amount;
      else if (row.kategori === 'tersier') tersier += row.amount;
    }
    return {
      primer,
      sekunder,
      tersier,
      total: primer + sekunder + tersier,
      used: bebasTerpakai,
    };
  }

  /** Ringkasan lengkap satu ruang pada satu bulan. */
  async getMonthContext(
    familyId: string,
    month: MonthParts,
  ): Promise<MonthContext> {
    const range = monthRange(month);
    const phase = firstDayOfMonth({ year: month.year, month: month.month, day: 1 });
    const inMonth = And(
      MoreThanOrEqual(range.start),
      LessThan(range.endExclusive),
    );

    const [setupRow, monthIncomes, plans, monthTransactions] = await Promise.all([
      this.setups.findOneBy({ familyId }),
      this.incomes.find({ where: { familyId, date: inMonth } }),
      this.loadPlans(familyId),
      this.transactions.find({
        where: { familyId, isPersonal: false, date: inMonth },
      }),
    ]);

    const setup = this.setupValues(setupRow);
    const baseSisa = setup ? sisaUangBebas(setup) : 0;
    const extra = monthIncomes.reduce(
      (sum, income) => sum + income.spendingAllocation,
      0,
    );
    const planAllocation = this.planAllocationOf(plans, phase);
    const budget = buildBudgetSnapshot({ baseSisa, extra, planAllocation });
    const breakdown = summarizePos(monthTransactions, setup);
    const totals = this.totalsOf(monthTransactions, breakdown.bebasTerpakai);
    const usage = buildUsageSummary(totals.used, budget.limit);

    return {
      month,
      monthKey: monthKey(month.year, month.month),
      phase,
      range,
      setupRow,
      setup,
      extra,
      plans,
      planAllocation,
      budget,
      totals,
      usage,
      pos: breakdown.pos,
    };
  }
}
