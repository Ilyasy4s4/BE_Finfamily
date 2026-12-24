import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 150, unique: true })
  email: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash: string;

  /** true setelah pengguna menyimpan Pengaturan Keuangan pertamanya. */
  @Column({ name: 'setup_done', type: 'boolean', default: false })
  setupDone: boolean;

  /**
   * Ruang/keluarga yang sedang aktif. Awalnya keluarga pribadi milik sendiri;
   * berubah saat bergabung ke keluarga lain, dan kembali saat keluar/dikeluarkan.
   */
  @Index('idx_users_active_family')
  @Column({ name: 'active_family_id', type: 'uuid', nullable: true })
  activeFamilyId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
