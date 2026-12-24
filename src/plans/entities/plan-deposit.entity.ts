import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';

/** Satu catatan setoran ke sebuah rencana (Plan). */
@Entity('plan_deposits')
@Index('idx_plan_deposits_plan', ['planId'])
export class PlanDeposit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'plan_id', type: 'uuid' })
  planId: string;

  @Column({ type: 'bigint', transformer: bigintNumber })
  amount: number;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'text', default: '' })
  note: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
