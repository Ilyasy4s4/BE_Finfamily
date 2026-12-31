import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  And,
  In,
  LessThan,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { User } from '../auth/entities/user.entity.js';
import {
  FAMILY_ROLE_LABELS,
  type AuthUser,
} from '../common/interfaces/auth-user.interface.js';
import {
  currentMonthKey,
  dayOfIsoDate,
  daysInMonth,
  monthKey,
  monthRange,
  type MonthParts,
  todayParts,
} from '../common/utils/date-only.js';
import { formatTenths, sharesInTenths } from '../common/utils/percent.js';
import type { BudgetSnapshot, UsageSummary } from '../domain/budget.js';
import {
  buildUsageSummary,
} from '../domain/budget.js';
import {
  buildChildSpendingInsight,
  type ChildSpendingInsight,
} from '../domain/classification.js';
import type { FinanceSetupValues } from '../domain/finance.js';
import type { PosSummary } from '../domain/pos.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import {
  FinanceStateService,
  type CategoryTotals,
} from '../finance/finance-state.service.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import type { TransactionView } from '../transactions/transaction-view.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { AnalysisQueryDto } from './dto/analysis-query.dto.js';

export interface AnalysisShares {
  primer: { tenths: number; percentLabel: string };
  sekunder: { tenths: number; percentLabel: string };
  tersier: { tenths: number; percentLabel: string };
}

export interface AuthorBreakdown {
  authorId: string;
  authorName: string;
  authorEmail: string;
  total: number;
  primer: number;
  sekunder: number;
  tersier: number;
  /** Porsi pengeluaran yang dicatat (persen, satuan sepersepuluh). */
  tenths: number;
  percentLabel: string;
  transactionCount: number;
}

export interface AnalysisSummary {
  month: string;
  totals: CategoryTotals;
  pos: PosSummary[];
  shares: AnalysisShares;
  usage: UsageSummary;
  budget: BudgetSnapshot;
  setup: FinanceSetupValues | null;
  /** Kebutuhan pokok bulanan dari Pengaturan Keuangan (0 jika belum diisi). */
  kebutuhan: number;
  byAuthor: AuthorBreakdown[];
}

export interface ChildMemberView {
  id: string;
  name: string;
  email: string;
  role: 'anak';
  roleLabel: string;
  allowance: number;
}

export interface ChildTotals {
  primer: number;
  sekunder: number;
  tersier: number;
  total: number;
  /** Kebutuhan = Primer. */
  needs: number;
  /** Keinginan = Sekunder + Tersier. */
  wants: number;
}

export interface ChildAnalysisView {
  month: string;
  member: ChildMemberView;
  allowance: number;
  hasJatah: boolean;
  totals: ChildTotals;
  /** Pemakaian jatah: total pengeluaran pribadi (semua kategori) terhadap jatah. */
  usage: UsageSummary;
  insight: ChildSpendingInsight;
  /** 3 pengeluaran pribadi terbesar bulan tersebut. */
  topTransactions: TransactionView[];
  /** Total pengeluaran pribadi per minggu (M1 = tanggal 1-7, dst.). */
  weekly: { week: number; total: number }[];
  /** Nomor minggu berjalan (1-based) bila bulan acuan = bulan berjalan. */
  currentWeek: number | null;
  transactionCount: number;
}

export interface ChildMonitorView {
  month: string;
  member: ChildMemberView;
  allowance: number;
  /** Pemakaian jatah bulan acuan (semua pengeluaran pribadi). */
  used: number;
  /** Jatah - terpakai; bisa negatif jika melebihi jatah. */
  remaining: number;
  usage: UsageSummary;
  totals: ChildTotals;
  /** Semua transaksi pribadi Anak (all-time), terbaru lebih dulu. */
  transactions: TransactionView[];
  totalTransactions: number;
}

function childTotals(rows: Transaction[]): ChildTotals {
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
    needs: primer,
    wants: sekunder + tersier,
  };
}

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(FamilyMember)
    private readonly members: Repository<FamilyMember>,
    private readonly state: FinanceStateService,
    private readonly transactionsService: TransactionsService,
  ) {}

  /**
   * Analisis keuangan keluarga satu bulan: total per kategori, porsi persen,
   * status pemakaian batas, pengaturan kebutuhan, dan rincian per pencatat.
   */
  async summary(
    user: AuthUser,
    query: AnalysisQueryDto,
  ): Promise<AnalysisSummary> {
    const month = this.state.resolveMonth(query.month);
    const context = await this.state.getMonthContext(user.familyId, month);
    const tenths = sharesInTenths([
      context.totals.primer,
      context.totals.sekunder,
      context.totals.tersier,
    ]);

    const rows = await this.transactions.find({
      where: {
        familyId: user.familyId,
        isPersonal: false,
        date: And(
          MoreThanOrEqual(context.range.start),
          LessThan(context.range.endExclusive),
        ),
      },
    });
    const authorIds = [...new Set(rows.map((row) => row.authorId))];
    const authors =
      authorIds.length > 0
        ? await this.users.findBy({ id: In(authorIds) })
        : [];
    const authorById = new Map(authors.map((author) => [author.id, author]));

    const grouped = new Map<
      string,
      {
        total: number;
        primer: number;
        sekunder: number;
        tersier: number;
        count: number;
      }
    >();
    for (const row of rows) {
      const bucket = grouped.get(row.authorId) ?? {
        total: 0,
        primer: 0,
        sekunder: 0,
        tersier: 0,
        count: 0,
      };
      bucket.total += row.amount;
      bucket[row.kategori] += row.amount;
      bucket.count += 1;
      grouped.set(row.authorId, bucket);
    }

    const entries = [...grouped.entries()].sort((a, b) => {
      const byTotal = b[1].total - a[1].total;
      if (byTotal !== 0) return byTotal;
      const aName = authorById.get(a[0])?.name ?? '';
      const bName = authorById.get(b[0])?.name ?? '';
      return aName.localeCompare(bName);
    });
    const authorShares = sharesInTenths(entries.map(([, bucket]) => bucket.total));
    const byAuthor: AuthorBreakdown[] = entries.map(([authorId, bucket], index) => {
      const author = authorById.get(authorId);
      return {
        authorId,
        authorName: author?.name ?? '',
        authorEmail: author?.email ?? '',
        total: bucket.total,
        primer: bucket.primer,
        sekunder: bucket.sekunder,
        tersier: bucket.tersier,
        tenths: authorShares[index] ?? 0,
        percentLabel: formatTenths(authorShares[index] ?? 0),
        transactionCount: bucket.count,
      };
    });

    return {
      month: context.monthKey,
      totals: context.totals,
      pos: context.pos,
      shares: {
        primer: { tenths: tenths[0], percentLabel: formatTenths(tenths[0]) },
        sekunder: { tenths: tenths[1], percentLabel: formatTenths(tenths[1]) },
        tersier: { tenths: tenths[2], percentLabel: formatTenths(tenths[2]) },
      },
      usage: context.usage,
      budget: context.budget,
      setup: context.setup,
      kebutuhan: context.setup?.kebutuhan ?? 0,
      byAuthor,
    };
  }

  /** Cari anggota keluarga aktif berdasarkan email; harus berperan Anak. */
  private async resolveChild(
    familyId: string,
    email: string,
  ): Promise<{ child: User; membership: FamilyMember }> {
    const normalized = email.trim().toLowerCase();
    const child = await this.users.findOneBy({ email: normalized });
    const membership = child
      ? await this.members.findOneBy({ familyId, userId: child.id })
      : null;
    if (!child || !membership) {
      throw new NotFoundException('Anggota keluarga tidak ditemukan');
    }
    if (membership.role !== 'anak') {
      throw new BadRequestException('Anggota tersebut bukan Anak');
    }
    return { child, membership };
  }

  private toMemberView(child: User, membership: FamilyMember): ChildMemberView {
    return {
      id: child.id,
      name: child.name,
      email: child.email,
      role: 'anak',
      roleLabel: FAMILY_ROLE_LABELS.anak,
      allowance: membership.allowance,
    };
  }

  private async monthRowsOf(
    membership: FamilyMember,
    childId: string,
    month: MonthParts,
  ): Promise<Transaction[]> {
    const range = monthRange(month);
    return this.transactions.find({
      where: {
        familyId: membership.familyId,
        isPersonal: true,
        authorId: childId,
        date: And(
          MoreThanOrEqual(range.start),
          LessThan(range.endExclusive),
        ),
      },
      order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
    });
  }

  private async buildChildAnalysis(
    child: User,
    membership: FamilyMember,
    month: MonthParts,
  ): Promise<ChildAnalysisView> {
    const rows = await this.monthRowsOf(membership, child.id, month);
    const views = await this.transactionsService.toViews(rows);
    const viewById = new Map(views.map((view) => [view.id, view]));
    const totals = childTotals(rows);
    const allowance = membership.allowance;
    const usage = buildUsageSummary(totals.total, allowance);
    const insight = buildChildSpendingInsight(totals.total, totals.wants);

    const topRows = [...rows]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);
    const topTransactions = topRows
      .map((row) => viewById.get(row.id))
      .filter((view): view is TransactionView => view !== undefined);

    const days = daysInMonth(month.year, month.month);
    const weekCount = Math.ceil(days / 7);
    const buckets = Array.from({ length: weekCount }, () => 0);
    for (const row of rows) {
      const index = Math.min(
        Math.max(Math.floor((dayOfIsoDate(row.date) - 1) / 7), 0),
        weekCount - 1,
      );
      buckets[index] += row.amount;
    }
    const today = todayParts();
    const isCurrentMonth =
      monthKey(month.year, month.month) === currentMonthKey();
    const currentWeek = isCurrentMonth
      ? Math.min(Math.floor((today.day - 1) / 7), weekCount - 1) + 1
      : null;

    return {
      month: monthKey(month.year, month.month),
      member: this.toMemberView(child, membership),
      allowance,
      hasJatah: allowance > 0,
      totals,
      usage,
      insight,
      topTransactions,
      weekly: buckets.map((total, index) => ({ week: index + 1, total })),
      currentWeek,
      transactionCount: rows.length,
    };
  }

  /** Analisis jatah pribadi Anak yang sedang login. */
  async childSelf(
    user: AuthUser,
    query: AnalysisQueryDto,
  ): Promise<ChildAnalysisView> {
    const month = this.state.resolveMonth(query.month);
    const { child, membership } = await this.resolveChild(
      user.familyId,
      user.email,
    );
    return this.buildChildAnalysis(child, membership, month);
  }

  /** Laporan analisis satu Anak untuk Kepala Keluarga / Pasangan. */
  async childReport(
    user: AuthUser,
    email: string,
    query: AnalysisQueryDto,
  ): Promise<ChildAnalysisView> {
    const month = this.state.resolveMonth(query.month);
    const { child, membership } = await this.resolveChild(
      user.familyId,
      email,
    );
    return this.buildChildAnalysis(child, membership, month);
  }

  /**
   * Pemantauan Anak oleh Kepala Keluarga: jatah, pemakaian & sisa bulan acuan,
   * serta seluruh riwayat transaksi pribadinya.
   */
  async monitorChild(
    user: AuthUser,
    email: string,
    query: AnalysisQueryDto,
  ): Promise<ChildMonitorView> {
    const month = this.state.resolveMonth(query.month);
    const { child, membership } = await this.resolveChild(
      user.familyId,
      email,
    );
    const [monthRows, allRows] = await Promise.all([
      this.monthRowsOf(membership, child.id, month),
      this.transactions.find({
        where: {
          familyId: membership.familyId,
          isPersonal: true,
          authorId: child.id,
        },
        order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
      }),
    ]);
    const totals = childTotals(monthRows);
    const allowance = membership.allowance;
    const usage = buildUsageSummary(totals.total, allowance);
    return {
      month: monthKey(month.year, month.month),
      member: this.toMemberView(child, membership),
      allowance,
      used: totals.total,
      remaining: allowance - totals.total,
      usage,
      totals,
      transactions: await this.transactionsService.toViews(allRows),
      totalTransactions: allRows.length,
    };
  }
}
