import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';
import type { PlanGoal } from '../../domain/plan.js';

/** Rencana keuangan jangka panjang milik satu ruang/keluarga. */
@Entity('plans')
@Index('idx_plans_family_deadline', ['familyId', 'deadline'])
export class Plan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid' })
  familyId: string;

  @Column({ type: 'varchar', length: 16 })
  goal: PlanGoal;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ name: 'target_amount', type: 'bigint', transformer: bigintNumber })
  targetAmount: number;

  @Column({ type: 'smallint' })
  years: number;

  @Column({ name: 'start_date', type: 'date' })
  startDate: string;

  /** Tenggat (tanggal 1, bulan start + years), disimpan agar mudah diurutkan. */
  @Column({ type: 'date' })
  deadline: string;

  @Column({ name: 'created_by_id', type: 'uuid' })
  createdById: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
