import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { SignOptions } from 'jsonwebtoken';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { Family } from '../families/entities/family.entity.js';
import { FinanceSetup } from '../finance/entities/finance-setup.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { User } from './entities/user.entity.js';
import { AdminKeyGuard } from './guards/admin-key.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';

/**
 * Modul autentikasi global: menyediakan JwtService, AuthService, dan guard
 * (JwtAuthGuard, RolesGuard, AdminKeyGuard) untuk seluruh modul lain.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([User, Family, FamilyMember, FinanceSetup]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>(
            'JWT_EXPIRES_IN',
            '7d',
          ) as SignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard, AdminKeyGuard],
  exports: [AuthService, JwtModule, JwtAuthGuard, RolesGuard, AdminKeyGuard],
})
export class AuthModule {}
