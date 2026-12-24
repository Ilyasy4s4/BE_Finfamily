import {
  INCOME_SOURCE_LABELS,
  type ExtraIncome,
  type IncomeSource,
} from './entities/extra-income.entity.js';

export interface IncomeView {
  id: string;
  familyId: string;
  amount: number;
  source: IncomeSource;
  sourceLabel: string;
  date: string;
  note: string;
  spendingAllocation: number;
  /** Bagian pemasukan yang tidak menambah batas belanja (dianggap surplus). */
  surplus: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export function toIncomeView(row: ExtraIncome): IncomeView {
  return {
    id: row.id,
    familyId: row.familyId,
    amount: row.amount,
    source: row.source,
    sourceLabel: INCOME_SOURCE_LABELS[row.source],
    date: row.date,
    note: row.note,
    spendingAllocation: row.spendingAllocation,
    surplus: row.amount - row.spendingAllocation,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
