import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../auth/entities/user.entity.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Transaction, User, FamilyMember]),
    TransactionsModule,
    NotificationsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
