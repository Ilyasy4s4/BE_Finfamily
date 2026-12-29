import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  And,
  LessThan,
  MoreThanOrEqual,
  Repository,
  type FindOptionsWhere,
} from 'typeorm';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  monthRange,
  parseMonthKey,
  todayIso,
} from '../common/utils/date-only.js';
import { CreateIncomeDto } from './dto/create-income.dto.js';
import { ListIncomesQueryDto } from './dto/list-incomes-query.dto.js';
import { UpdateIncomeDto } from './dto/update-income.dto.js';
import { ExtraIncome } from './entities/extra-income.entity.js';
import { toIncomeView, type IncomeView } from './income-view.js';

export interface IncomeListResult {
  month: string | null;
  items: IncomeView[];
  total: number;
  totalAmount: number;
  totalSpendingAllocation: number;
}

@Injectable()
export class IncomesService {
  constructor(
    @InjectRepository(ExtraIncome)
    private readonly incomes: Repository<ExtraIncome>,
  ) {}

  private async findOwned(user: AuthUser, id: string): Promise<ExtraIncome> {
    const row = await this.incomes.findOneBy({ id, familyId: user.familyId });
    if (!row) throw new NotFoundException('Pemasukan tidak ditemukan');
    return row;
  }

  private assertDate(date: string): void {
    if (date > todayIso()) {
      throw new BadRequestException(
        'Tanggal pemasukan tidak boleh melebihi hari ini',
      );
    }
  }

  private assertAllocation(amount: number, allocation: number): void {
    if (allocation > amount) {
      throw new BadRequestException(
        'Alokasi belanja tidak boleh melebihi nominal pemasukan',
      );
    }
  }

  async list(
    user: AuthUser,
    query: ListIncomesQueryDto,
  ): Promise<IncomeListResult> {
    const where: FindOptionsWhere<ExtraIncome> = { familyId: user.familyId };
    if (query.month) {
      const range = monthRange(parseMonthKey(query.month)!);
      where.date = And(
        MoreThanOrEqual(range.start),
        LessThan(range.endExclusive),
      );
    }
    const rows = await this.incomes.find({
      where,
      order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
    });
    const items = rows.map(toIncomeView);
    return {
      month: query.month ?? null,
      items,
      total: items.length,
      totalAmount: items.reduce((sum, item) => sum + item.amount, 0),
      totalSpendingAllocation: items.reduce(
        (sum, item) => sum + item.spendingAllocation,
        0,
      ),
    };
  }

  async getOne(user: AuthUser, id: string): Promise<IncomeView> {
    return toIncomeView(await this.findOwned(user, id));
  }

  async create(user: AuthUser, dto: CreateIncomeDto): Promise<IncomeView> {
    const date = dto.date ?? todayIso();
    this.assertDate(date);
    // Bawaan: seluruh pemasukan menambah batas belanja bulan ini. Pengguna
    // tetap bisa menyisihkan sebagian (termasuk 0) untuk surplus/tabungan.
    const allocation = dto.spendingAllocation ?? dto.amount;
    this.assertAllocation(dto.amount, allocation);
    const row = await this.incomes.save(
      this.incomes.create({
        familyId: user.familyId,
        amount: dto.amount,
        source: dto.source,
        date,
        note: dto.note?.trim() ?? '',
        spendingAllocation: allocation,
        createdById: user.id,
      }),
    );
    return toIncomeView(row);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateIncomeDto,
  ): Promise<IncomeView> {
    const row = await this.findOwned(user, id);
    const nextAmount = dto.amount ?? row.amount;
    const nextAllocation = dto.spendingAllocation ?? row.spendingAllocation;
    this.assertAllocation(nextAmount, nextAllocation);
    if (dto.date !== undefined) {
      this.assertDate(dto.date);
      row.date = dto.date;
    }
    if (dto.amount !== undefined) row.amount = dto.amount;
    if (dto.spendingAllocation !== undefined) {
      row.spendingAllocation = dto.spendingAllocation;
    }
    if (dto.source !== undefined) row.source = dto.source;
    if (dto.note !== undefined) row.note = dto.note.trim();
    return toIncomeView(await this.incomes.save(row));
  }

  async remove(user: AuthUser, id: string): Promise<null> {
    const row = await this.findOwned(user, id);
    await this.incomes.delete({ id: row.id });
    return null;
  }
}
