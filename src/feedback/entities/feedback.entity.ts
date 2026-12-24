import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { SentimentLabel } from '../../domain/classification.js';

/** Umpan balik pengguna + hasil analisis sentimennya. */
@Entity('feedbacks')
@Index('idx_feedbacks_created', ['createdAt'])
export class Feedback {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'author_id', type: 'uuid' })
  authorId: string;

  @Column({ name: 'author_email', type: 'varchar', length: 150 })
  authorEmail: string;

  @Column({ type: 'varchar', length: 500 })
  text: string;

  /** 1..5, null jika tidak diisi. */
  @Column({ type: 'smallint', nullable: true })
  rating: number | null;

  /** null jika layanan sentimen gagal (label menyusul). */
  @Column({ name: 'sentiment_label', type: 'varchar', length: 16, nullable: true })
  sentimentLabel: SentimentLabel | null;

  @Column({
    name: 'sentiment_score',
    type: 'double precision',
    nullable: true,
  })
  sentimentScore: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
