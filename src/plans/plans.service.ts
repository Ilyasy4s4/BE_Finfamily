import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  currentMonthKey,
  todayIso,
  todayParts,
  type DateParts,
} from '../common/utils/date-only.js';
import type { BudgetSnapshot, UsageSummary } from '../domain/budget.js';
import {
  assessPlan,
  planDeadline,
} from '../domain/plan.js';
import {
  buildSavingAdvice,
  type SavingAdvice,
} from '../domain/saving-advice.js';
import {
  FinanceStateService,
  type MonthContext,
  type PlanRecord,
} from '../finance/finance-state.service.js';
import { CreateDepositDto } from './dto/create-deposit.dto.js';
import { CreatePlanDto } from './dto/create-plan.dto.js';
import { ListPlansQueryDto } from './dto/list-plans-query.dto.js';
import { UpdatePlanDto } from './dto/update-plan.dto.js';
import { PlanDeposit } from './entities/plan-deposit.entity.js';
import { Plan } from './entities/plan.entity.js';
import { toPlanView, type PlanView } from './plan-view.js';

export interface PlanListResult {
  month: string;
  budget: BudgetSnapshot;
  usage: UsageSummary;
  savingAdvice: SavingAdvice | null;
  items: PlanView[];
}

export interface SavingAdviceResult {
  month: string;
  budget: BudgetSnapshot;
  usage: UsageSummary;
  savingAdvice: SavingAdvice | null;
}

@Injectable()
export class PlansService {
  constructor(
    @InjectRepository(Plan)
    private readonly plans: Repository<Plan>,
    @InjectRepository(PlanDeposit)
    private readonly deposits: Repository<PlanDeposit>,
    private readonly state: FinanceStateService,
  ) {}

  /** Uang yang tersedia untuk rencana ini = uang bulanan - alokasi rencana lain. */
  private buildView(context: MonthContext, plan: PlanRecord): PlanView {
    const available = this.state.availableForPlan(context, plan.id);
    const assessment = assessPlan(plan, available, context.phase);
    return toPlanView(plan, assessment, context.phase);
  }

  private adviceOf(context: MonthContext): SavingAdvice | null {
    // Saran "akhir bulan" hanya relevan untuk bulan berjalan. Untuk bulan lain
    // (mis. ?month=2025-01) pakai pertengahan bulan agar hasil tidak tergantung
    // tanggal hari ini saat test/dipakai.
    const today = todayParts();
    const now: DateParts =
      context.monthKey === currentMonthKey()
        ? today
        : { year: context.month.year, month: context.month.month, day: 15 };
    return buildSavingAdvice({
      setup: context.setup,
      budget: context.budget,
      plans: context.plans,
      usage: context.usage,
      now,
    });
  }

  private async loadOwned(user: AuthUser, id: string): Promise<Plan> {
    const row = await this.plans.findOneBy({ id, familyId: user.familyId });
    if (!row) throw new NotFoundException('Rencana tidak ditemukan');
    return row;
  }

  /** Bentuk tampilan rencana pada bulan berjalan (dipakai setelah simpan/ubah). */
  private async currentView(user: AuthUser, planId: string): Promise<PlanView> {
    const month = this.state.resolveMonth();
    const context = await this.state.getMonthContext(user.familyId, month);
    const plan = context.plans.find((item) => item.id === planId);
    if (!plan) throw new NotFoundException('Rencana tidak ditemukan');
    return this.buildView(context, plan);
  }

  /**
   * Semua rencana keluarga (tenggat terdekat lebih dulu) beserta batas belanja
   * bulan acuan, status pemakaian, dan saran menabung.
   */
  async list(user: AuthUser, query: ListPlansQueryDto): Promise<PlanListResult> {
    const month = this.state.resolveMonth(query.month);
    const context = await this.state.getMonthContext(user.familyId, month);
    return {
      month: context.monthKey,
      budget: context.budget,
      usage: context.usage,
      savingAdvice: this.adviceOf(context),
      items: context.plans.map((plan) => this.buildView(context, plan)),
    };
  }

  /** Saran menabung + batas belanja bulan berjalan (tanpa daftar rencana). */
  async getSavingAdvice(
    user: AuthUser,
    query: ListPlansQueryDto,
  ): Promise<SavingAdviceResult> {
    const month = this.state.resolveMonth(query.month);
    const context = await this.state.getMonthContext(user.familyId, month);
    return {
      month: context.monthKey,
      budget: context.budget,
      usage: context.usage,
      savingAdvice: this.adviceOf(context),
    };
  }

  async getOne(
    user: AuthUser,
    id: string,
    query: ListPlansQueryDto,
  ): Promise<PlanView> {
    const month = this.state.resolveMonth(query.month);
    const context = await this.state.getMonthContext(user.familyId, month);
    const plan = context.plans.find((item) => item.id === id);
    if (!plan) throw new NotFoundException('Rencana tidak ditemukan');
    return this.buildView(context, plan);
  }

  /** Tambah rencana baru. Tenggat dihitung dari startDate + years. */
  async create(user: AuthUser, dto: CreatePlanDto): Promise<PlanView> {
    const startDate = dto.startDate ?? todayIso();
    const saved = await this.plans.save(
      this.plans.create({
        familyId: user.familyId,
        goal: dto.goal,
        name: dto.name.trim(),
        targetAmount: dto.targetAmount,
        years: dto.years,
        startDate,
        deadline: planDeadline(startDate, dto.years),
        createdById: user.id,
      }),
    );
    return this.currentView(user, saved.id);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdatePlanDto,
  ): Promise<PlanView> {
    const row = await this.loadOwned(user, id);
    if (dto.goal !== undefined) row.goal = dto.goal;
    if (dto.name !== undefined) row.name = dto.name.trim();
    if (dto.targetAmount !== undefined) row.targetAmount = dto.targetAmount;
    if (dto.years !== undefined) row.years = dto.years;
    if (dto.startDate !== undefined) row.startDate = dto.startDate;
    row.deadline = planDeadline(row.startDate, row.years);
    await this.plans.save(row);
    return this.currentView(user, row.id);
  }

  async remove(user: AuthUser, id: string): Promise<null> {
    const row = await this.loadOwned(user, id);
    await this.deposits.delete({ planId: row.id });
    await this.plans.delete({ id: row.id });
    return null;
  }

  /** Catat setoran ke rencana; mengembalikan rencana yang sudah diperbarui. */
  async addDeposit(
    user: AuthUser,
    planId: string,
    dto: CreateDepositDto,
  ): Promise<PlanView> {
    const plan = await this.loadOwned(user, planId);
    const date = dto.date ?? todayIso();
    if (date > todayIso()) {
      throw new BadRequestException(
        'Tanggal setoran tidak boleh melebihi hari ini',
      );
    }
    await this.deposits.save(
      this.deposits.create({
        planId: plan.id,
        amount: dto.amount,
        date,
        note: dto.note?.trim() ?? '',
      }),
    );
    return this.currentView(user, plan.id);
  }

  /** Hapus satu setoran; mengembalikan rencana yang sudah diperbarui. */
  async removeDeposit(
    user: AuthUser,
    planId: string,
    depositId: string,
  ): Promise<PlanView> {
    const plan = await this.loadOwned(user, planId);
    const deposit = await this.deposits.findOneBy({
      id: depositId,
      planId: plan.id,
    });
    if (!deposit) throw new NotFoundException('Setoran tidak ditemukan');
    await this.deposits.delete({ id: deposit.id });
    return this.currentView(user, plan.id);
  }
}
