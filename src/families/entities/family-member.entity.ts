import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { bigintNumber } from '../../common/db/bigint.transformer.js';
import type { FamilyRole } from '../../common/interfaces/auth-user.interface.js';

/**
 * Keanggotaan AKTIF seorang pengguna di sebuah keluarga. Setiap pengguna
 * hanya punya satu baris keanggotaan (di keluarganya sendiri atau keluarga
 * lain tempat ia bergabung).
 */
@Entity('family_members')
@Unique('uq_family_members_family_user', ['familyId', 'userId'])
@Index('idx_family_members_user', ['userId'])
export class FamilyMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid' })
  familyId: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 16 })
  role: FamilyRole;

  /** Jatah bulanan untuk peran Anak (0 untuk peran lain). */
  @Column({ type: 'bigint', default: 0, transformer: bigintNumber })
  allowance: number;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joinedAt: Date;
}
