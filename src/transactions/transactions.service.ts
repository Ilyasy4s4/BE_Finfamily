import {
  BadRequestException,
  ForbiddenException,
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
  type FindOptionsWhere,
} from 'typeorm';
import { User } from '../auth/entities/user.entity.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  monthRange,
  parseMonthKey,
  todayIso,
} from '../common/utils/date-only.js';
import { classifyItemName } from '../domain/classification.js';
import { suggestPos } from '../domain/pos.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import { Transaction } from './entities/transaction.entity.js';
import {
  toTransactionView,
  type TransactionView,
} from './transaction-view.js';

export interface TransactionListResult {
  items: TransactionView[];
  total: number;
  limit: number;
  offset: number;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

type AccessMode = 'view' | 'edit';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(FamilyMember)
    private readonly members: Repository<FamilyMember>,
  ) {}

  /** Ubah baris transaksi menjadi bentuk tampilan (lengkap dengan pencatat). */
  async toViews(rows: Transaction[]): Promise<TransactionView[]> {
    if (rows.length === 0) return [];
    const authorIds = [...new Set(rows.map((row) => row.authorId))];
    const authors = await this.users.findBy({ id: In(authorIds) });
    const byId = new Map(authors.map((author) => [author.id, author]));
    return rows.map((row) => toTransactionView(row, byId.get(row.authorId)));
  }

  private async viewOf(row: Transaction): Promise<TransactionView> {
    const author = await this.users.findOneBy({ id: row.authorId });
    return toTransactionView(row, author);
  }

  private assertNotFuture(date: string, message: string): void {
    if (date > todayIso()) {
      throw new BadRequestException(message);
    }
  }

  /**
   * Riwayat transaksi ruang aktif, terbaru di atas.
   * - Kepala/Pasangan tanpa memberEmail: transaksi keluarga.
   * - Kepala/Pasangan dengan memberEmail: transaksi pribadi anggota tersebut.
   * - Anak: hanya transaksi pribadinya sendiri.
   */
  async list(
    user: AuthUser,
    query: ListTransactionsQueryDto,
  ): Promise<TransactionListResult> {
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const offset = query.offset ?? 0;
    const where: FindOptionsWhere<Transaction> = { familyId: user.familyId };

    if (query.month) {
      const range = monthRange(parseMonthKey(query.month)!);
      where.date = And(
        MoreThanOrEqual(range.start),
        LessThan(range.endExclusive),
      );
    }
    if (query.kategori) {
      where.kategori = query.kategori;
    }

    if (user.role === 'anak') {
      if (
        query.memberEmail &&
        query.memberEmail.trim().toLowerCase() !== user.email
      ) {
        throw new ForbiddenException(
          'Anak hanya dapat melihat transaksi pribadinya sendiri',
        );
      }
      where.isPersonal = true;
      where.authorId = user.id;
    } else if (query.memberEmail) {
      const email = query.memberEmail.trim().toLowerCase();
      const member = await this.users.findOneBy({ email });
      const membership = member
        ? await this.members.findOneBy({
            familyId: user.familyId,
            userId: member.id,
          })
        : null;
      if (!member || !membership) {
        throw new NotFoundException('Anggota keluarga tidak ditemukan');
      }
      where.isPersonal = true;
      where.authorId = member.id;
    } else {
      where.isPersonal = false;
    }

    const [rows, total] = await this.transactions.findAndCount({
      where,
      order: { date: 'DESC', createdAt: 'DESC', id: 'DESC' },
      skip: offset,
      take: limit,
    });
    return { items: await this.toViews(rows), total, limit, offset };
  }

  private async findAccessible(
    user: AuthUser,
    id: string,
    mode: AccessMode,
  ): Promise<Transaction> {
    const row = await this.transactions.findOneBy({ id });
    if (!row || row.familyId !== user.familyId) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }
    if (user.role === 'anak') {
      if (!(row.isPersonal && row.authorId === user.id)) {
        throw new ForbiddenException(
          mode === 'view'
            ? 'Anak hanya dapat melihat transaksi pribadinya sendiri'
            : 'Anak hanya dapat mengubah transaksi pribadinya sendiri',
        );
      }
      return row;
    }
    if (mode === 'edit' && row.isPersonal && row.authorId !== user.id) {
      throw new ForbiddenException(
        'Transaksi pribadi hanya dapat diubah oleh pencatatnya',
      );
    }
    return row;
  }

  async getOne(user: AuthUser, id: string): Promise<TransactionView> {
    const row = await this.findAccessible(user, id, 'view');
    return this.viewOf(row);
  }

  /**
   * Catat transaksi baru. Anak selalu tercatat sebagai transaksi pribadi
   * (mengurangi jatah); Kepala/Pasangan mencatat transaksi keluarga.
   */
  async create(
    user: AuthUser,
    dto: CreateTransactionDto,
  ): Promise<TransactionView> {
    const date = dto.date ?? todayIso();
    this.assertNotFuture(
      date,
      'Tanggal transaksi tidak boleh melebihi hari ini',
    );
    const name = dto.name.trim();
    const kategori = dto.kategori ?? classifyItemName(name);
    const row = await this.transactions.save(
      this.transactions.create({
        familyId: user.familyId,
        name,
        amount: dto.amount,
        kategori,
        pos: dto.pos ?? suggestPos(name, kategori),
        date,
        note: dto.note?.trim() ?? '',
        authorId: user.id,
        isPersonal: user.role === 'anak',
      }),
    );
    return this.viewOf(row);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateTransactionDto,
  ): Promise<TransactionView> {
    const row = await this.findAccessible(user, id, 'edit');
    if (dto.date !== undefined) {
      this.assertNotFuture(
        dto.date,
        'Tanggal transaksi tidak boleh melebihi hari ini',
      );
      row.date = dto.date;
    }
    if (dto.name !== undefined) row.name = dto.name.trim();
    if (dto.amount !== undefined) row.amount = dto.amount;
    if (dto.kategori !== undefined) row.kategori = dto.kategori;
    if (dto.pos !== undefined) row.pos = dto.pos;
    if (dto.note !== undefined) row.note = dto.note.trim();
    const saved = await this.transactions.save(row);
    return this.viewOf(saved);
  }

  async remove(user: AuthUser, id: string): Promise<null> {
    const row = await this.findAccessible(user, id, 'edit');
    await this.transactions.delete({ id: row.id });
    return null;
  }
}
