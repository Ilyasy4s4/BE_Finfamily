import { KATEGORI_LABELS, type Kategori } from '../domain/classification.js';
import { effectivePos, type Pos } from '../domain/pos.js';
import type { Transaction } from './entities/transaction.entity.js';

/** Bentuk transaksi yang dikirim ke klien (Flutter). */
export interface TransactionView {
  id: string;
  familyId: string;
  name: string;
  amount: number;
  kategori: Kategori;
  kategoriLabel: string;
  pos: Pos;
  date: string;
  note: string;
  authorId: string;
  authorEmail: string;
  authorName: string;
  isPersonal: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthorInfo {
  id: string;
  name: string;
  email: string;
}

export function toTransactionView(
  row: Transaction,
  author?: Pick<AuthorInfo, 'name' | 'email'> | null,
): TransactionView {
  return {
    id: row.id,
    familyId: row.familyId,
    name: row.name,
    amount: row.amount,
    kategori: row.kategori,
    kategoriLabel: KATEGORI_LABELS[row.kategori],
    pos: effectivePos(row),
    date: row.date,
    note: row.note,
    authorId: row.authorId,
    authorEmail: author?.email ?? '',
    authorName: author?.name ?? '',
    isPersonal: row.isPersonal,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
