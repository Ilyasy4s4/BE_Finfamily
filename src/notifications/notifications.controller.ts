import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NotificationsQueryDto } from './dto/notifications-query.dto.js';
import { ReadAllNotificationsDto } from './dto/read-all.dto.js';
import {
  NotificationsService,
  type MarkNotificationReadResult,
  type NotificationListResult,
  type ReadAllNotificationsResult,
} from './notifications.service.js';

@ApiTags('Notifikasi')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('kepala', 'pasangan')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /**
   * Pengingat keuangan bulan acuan (default bulan berjalan) beserta status
   * sudah dibaca. `unreadCount` = jumlah notifikasi yang belum dibaca.
   */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: NotificationsQueryDto,
  ): Promise<NotificationListResult> {
    return this.notificationsService.list(user, query);
  }

  /** Tandai semua notifikasi (atau `ids` tertentu) pada bulan acuan sudah dibaca. */
  @HttpCode(HttpStatus.OK)
  @Post('read-all')
  readAll(
    @CurrentUser() user: AuthUser,
    @Body() dto: ReadAllNotificationsDto,
  ): Promise<ReadAllNotificationsResult> {
    return this.notificationsService.markAllRead(user, dto);
  }

  /** Tandai satu notifikasi sudah dibaca (idempoten). */
  @HttpCode(HttpStatus.OK)
  @Post(':id/read')
  markRead(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<MarkNotificationReadResult> {
    return this.notificationsService.markRead(user, id);
  }
}
