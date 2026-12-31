import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';
import type { Kategori } from '../../domain/classification.js';
import type { Pos } from '../../domain/pos.js';

@Entity('transactions')
@Index('idx_transactions_family_date', ['familyId', 'date'])
@Index('idx_transactions_family_personal', ['familyId', 'isPersonal', 'authorId'])
@Index('idx_transactions_author', ['authorId'])
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid' })
  familyId: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'bigint', transformer: bigintNumber })
  amount: number;

  @Column({ type: 'varchar', length: 16 })
  kategori: Kategori;

  /** Pos anggaran; null pada data lama (diturunkan dari kategori). */
  @Column({ type: 'varchar', length: 16, nullable: true })
  pos: Pos | null;

  /** Tanggal transaksi (YYYY-MM-DD), tidak pernah melebihi hari ini. */
  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'text', default: '' })
  note: string;

  @Column({ name: 'author_id', type: 'uuid' })
  authorId: string;

  /**
   * true = transaksi pribadi Anak (dihitung dari jatah, bukan batas keluarga
   * dan tidak ikut tampil di daftar/analisis keuangan keluarga).
   */
  @Column({ name: 'is_personal', type: 'boolean', default: false })
  isPersonal: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
