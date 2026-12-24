import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/** Status "sudah dibaca" untuk pusat notifikasi in-app, disimpan per ruang. */
@Entity('notification_reads')
@Unique('uq_notification_reads_family_notification', [
  'familyId',
  'notificationId',
])
export class NotificationRead {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'family_id', type: 'uuid' })
  familyId: string;

  @Column({ name: 'notification_id', type: 'varchar', length: 80 })
  notificationId: string;

  @CreateDateColumn({ name: 'read_at', type: 'timestamptz' })
  readAt: Date;
}
