import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';

/**
 * Catatan penyimpanan hasil scan struk. Kunci idempotensi mencegah transaksi
 * ganda saat tombol simpan tertekan dua kali.
 */
@Entity('receipt_saves')
@Unique('uq_receipt_saves_idempotency', [
  'familyId',
  'userId',
  'idempotencyKey',
])
export class ReceiptSave {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid' })
  familyId: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 100 })
  idempotencyKey: string;

  @Column({ name: 'transaction_ids', type: 'jsonb' })
  transactionIds: string[];

  @Column({ type: 'bigint', transformer: bigintNumber })
  total: number;

  @Column({ name: 'item_count', type: 'smallint' })
  itemCount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
