import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  buildNotifications,
  type NotificationItem,
} from '../domain/notifications.js';
import { Plan } from '../plans/entities/plan.entity.js';
import { FinanceStateService } from '../finance/finance-state.service.js';
import { ReadAllNotificationsDto } from './dto/read-all.dto.js';
import { NotificationsQueryDto } from './dto/notifications-query.dto.js';
import { NotificationRead } from './entities/notification-read.entity.js';

export interface NotificationView extends NotificationItem {
  read: boolean;
  readAt: string | null;
}

export interface NotificationListResult {
  month: string;
  items: NotificationView[];
  unreadCount: number;
  total: number;
}

export interface MarkNotificationReadResult {
  id: string;
  read: true;
  readAt: string;
}

export interface ReadAllNotificationsResult {
  month: string;
  /** Jumlah notifikasi yang baru ditandai dibaca pada permintaan ini. */
  marked: number;
  /** Sisa notifikasi belum dibaca pada bulan tersebut. */
  unreadCount: number;
}

const MONTH_PART = '\\d{4}-(?:0[1-9]|1[0-2])';
const KEY_NOTIFICATION_RE = new RegExp(
  `^(?:empty|fixed|debt|bill|income|safe)-${MONTH_PART}$`,
);
const BUDGET_NOTIFICATION_RE = new RegExp(
  `^budget-${MONTH_PART}-(?:70|90|100)$`,
);
const PLAN_NOTIFICATION_RE =
  /^plan-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Pusat notifikasi in-app. Daftar notifikasi tidak disimpan; selalu dihitung
 * ulang dari kondisi keuangan bulan acuan, sedangkan status "sudah dibaca"
 * disimpan per ruang keluarga di tabel `notification_reads`.
 */
@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(NotificationRead)
    private readonly reads: Repository<NotificationRead>,
    @InjectRepository(Plan)
    private readonly plans: Repository<Plan>,
    private readonly state: FinanceStateService,
  ) {}

  private async generate(user: AuthUser, month?: string) {
    const resolved = this.state.resolveMonth(month);
    const context = await this.state.getMonthContext(user.familyId, resolved);
    const items = buildNotifications({
      month: context.phase,
      summary: context.usage,
      setup: context.setup,
      plans: context.plans,
      extraLimit: context.extra,
    });
    return { context, items };
  }

  /** Id notifikasi yang valid untuk ruang keluarga pengguna. */
  private async assertValidId(user: AuthUser, id: string): Promise<void> {
    const planMatch = PLAN_NOTIFICATION_RE.exec(id);
    if (planMatch) {
      const plan = await this.plans.findOneBy({
        id: planMatch[1],
        familyId: user.familyId,
      });
      if (!plan) throw new NotFoundException('Notifikasi tidak ditemukan');
      return;
    }
    if (!KEY_NOTIFICATION_RE.test(id) && !BUDGET_NOTIFICATION_RE.test(id)) {
      throw new NotFoundException('Notifikasi tidak ditemukan');
    }
  }

  /** Daftar notifikasi bulan acuan beserta status sudah dibaca per item. */
  async list(
    user: AuthUser,
    query: NotificationsQueryDto,
  ): Promise<NotificationListResult> {
    const { context, items } = await this.generate(user, query.month);
    const ids = items.map((item) => item.id);
    const reads =
      ids.length > 0
        ? await this.reads.find({
            where: { familyId: user.familyId, notificationId: In(ids) },
          })
        : [];
    const readById = new Map(reads.map((row) => [row.notificationId, row]));
    const views: NotificationView[] = items.map((item) => {
      const row = readById.get(item.id);
      return {
        ...item,
        read: row !== undefined,
        readAt: row ? row.readAt.toISOString() : null,
      };
    });
    return {
      month: context.monthKey,
      items: views,
      unreadCount: views.filter((item) => !item.read).length,
      total: views.length,
    };
  }

  /** Tandai satu notifikasi sudah dibaca (idempoten). */
  async markRead(
    user: AuthUser,
    id: string,
  ): Promise<MarkNotificationReadResult> {
    await this.assertValidId(user, id);
    await this.reads
      .createQueryBuilder()
      .insert()
      .into(NotificationRead)
      .values({ familyId: user.familyId, notificationId: id })
      .orIgnore()
      .execute();
    const row = await this.reads.findOneByOrFail({
      familyId: user.familyId,
      notificationId: id,
    });
    return { id, read: true, readAt: row.readAt.toISOString() };
  }

  /**
   * Tandai semua notifikasi bulan acuan sudah dibaca, atau hanya `ids` yang
   * dikirim (yang termasuk notifikasi aktif pada bulan tersebut).
   */
  async markAllRead(
    user: AuthUser,
    dto: ReadAllNotificationsDto,
  ): Promise<ReadAllNotificationsResult> {
    const { context, items } = await this.generate(user, dto.month);
    const generatedIds = items.map((item) => item.id);
    const wanted =
      dto.ids && dto.ids.length > 0
        ? generatedIds.filter((id) => dto.ids!.includes(id))
        : generatedIds;

    let marked = 0;
    if (wanted.length > 0) {
      const existing = await this.reads.find({
        where: { familyId: user.familyId, notificationId: In(wanted) },
      });
      const existingIds = new Set(existing.map((row) => row.notificationId));
      const missing = wanted.filter((id) => !existingIds.has(id));
      if (missing.length > 0) {
        await this.reads
          .createQueryBuilder()
          .insert()
          .into(NotificationRead)
          .values(
            missing.map((notificationId) => ({
              familyId: user.familyId,
              notificationId,
            })),
          )
          .orIgnore()
          .execute();
        marked = missing.length;
      }
    }

    // Hitung ulang sisa belum dibaca untuk bulan tersebut.
    const readRows =
      generatedIds.length > 0
        ? await this.reads.find({
            where: { familyId: user.familyId, notificationId: In(generatedIds) },
          })
        : [];
    const readIds = new Set(readRows.map((row) => row.notificationId));
    return {
      month: context.monthKey,
      marked,
      unreadCount: generatedIds.filter((id) => !readIds.has(id)).length,
    };
  }
}
