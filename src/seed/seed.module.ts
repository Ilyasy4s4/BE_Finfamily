import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../auth/entities/user.entity.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { Family } from '../families/entities/family.entity.js';
import { FinanceSetup } from '../finance/entities/finance-setup.entity.js';
import { PlanDeposit } from '../plans/entities/plan-deposit.entity.js';
import { Plan } from '../plans/entities/plan.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Family,
      FamilyMember,
      FinanceSetup,
      Plan,
      PlanDeposit,
      Transaction,
    ]),
  ],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
