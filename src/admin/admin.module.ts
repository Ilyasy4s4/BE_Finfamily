import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../auth/entities/user.entity.js';
import { AdminJwtGuard } from './admin-jwt.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

// JwtService tersedia dari AuthModule (global).
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [AdminController],
  providers: [AdminService, AdminJwtGuard],
})
export class AdminModule {}
