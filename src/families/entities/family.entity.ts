import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Satu ruang keluarga. Setiap pengguna selalu memiliki satu keluarga pribadi. */
@Entity('families')
export class Family {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  /** Pemilik ruang = Kepala Keluarga. Satu pengguna hanya punya satu keluarga pribadi. */
  @Column({ name: 'owner_id', type: 'uuid', unique: true })
  ownerId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
