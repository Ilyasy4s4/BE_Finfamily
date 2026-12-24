import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';
import type { HousingStatus } from '../../domain/finance.js';

/** Pengaturan Keuangan bulanan satu ruang/keluarga (satu baris per keluarga). */
@Entity('finance_setups')
export class FinanceSetup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid', unique: true })
  familyId: string;

  @Column({ type: 'bigint', transformer: bigintNumber })
  gaji: number;

  @Column({ type: 'bigint', transformer: bigintNumber })
  kebutuhan: number;

  @Column({ type: 'bigint', transformer: bigintNumber })
  cicilan: number;

  /** Selalu 0: menabung dikelola lewat Plan Masa Depan. */
  @Column({ type: 'bigint', default: 0, transformer: bigintNumber })
  tabungan: number;

  @Column({
    name: 'tagihan_lain',
    type: 'bigint',
    default: 0,
    transformer: bigintNumber,
  })
  tagihanLain: number;

  @Column({ type: 'varchar', length: 20, default: 'milikSendiri' })
  housing: HousingStatus;

  @Column({ type: 'smallint', default: 1 })
  anggota: number;

  @Column({ name: 'anak_sekolah', type: 'smallint', default: 0 })
  anakSekolah: number;

  /** Porsi sisa uang untuk Sekunder (Tersier = 100 - nilai ini). */
  @Column({ name: 'sekunder_percent', type: 'smallint', default: 0 })
  sekunderPercent: number;

  @Column({ name: 'updated_by_id', type: 'uuid', nullable: true })
  updatedById: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
