import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';

export type IncomeSource = 'gaji' | 'freelance' | 'bonus' | 'beasiswa' | 'lainnya';

export const INCOME_SOURCES: readonly IncomeSource[] = [
  'gaji',
  'freelance',
  'bonus',
  'beasiswa',
  'lainnya',
];

export const INCOME_SOURCE_LABELS: Record<IncomeSource, string> = {
  gaji: 'Gaji',
  freelance: 'Freelance',
  bonus: 'Bonus',
  beasiswa: 'Beasiswa',
  lainnya: 'Lainnya',
};

/** Pemasukan tambahan di luar gaji utama yang benar-benar diterima. */
@Entity('extra_incomes')
@Index('idx_extra_incomes_family_date', ['familyId', 'date'])
export class ExtraIncome {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid' })
  familyId: string;

  @Column({ type: 'bigint', transformer: bigintNumber })
  amount: number;

  @Column({ type: 'varchar', length: 16 })
  source: IncomeSource;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'text', default: '' })
  note: string;

  /**
   * Porsi yang boleh menambah batas belanja bulan ini. Sisanya dianggap
   * surplus/tabungan supaya pemasukan tidak langsung habis.
   */
  @Column({
    name: 'spending_allocation',
    type: 'bigint',
    default: 0,
    transformer: bigintNumber,
  })
  spendingAllocation: number;

  @Column({ name: 'created_by_id', type: 'uuid' })
  createdById: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
