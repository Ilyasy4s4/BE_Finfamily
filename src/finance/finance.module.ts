import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../auth/entities/user.entity.js';
import { ExtraIncome } from '../incomes/entities/extra-income.entity.js';
import { PlanDeposit } from '../plans/entities/plan-deposit.entity.js';
import { Plan } from '../plans/entities/plan.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { FinanceSetup } from './entities/finance-setup.entity.js';
import { FinanceController } from './finance.controller.js';
import { FinanceService } from './finance.service.js';
import { FinanceStateService } from './finance-state.service.js';

/**
 * Modul keuangan inti (global): menyediakan FinanceStateService sebagai
 * sumber tunggal perhitungan batas belanja untuk modul lain.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      FinanceSetup,
      User,
      ExtraIncome,
      Plan,
      PlanDeposit,
      Transaction,
    ]),
  ],
  controllers: [FinanceController],
  providers: [FinanceService, FinanceStateService],
  exports: [FinanceService, FinanceStateService],
})
export class FinanceModule {}
