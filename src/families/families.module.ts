import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../auth/entities/user.entity.js';
import { FamilyMember } from './entities/family-member.entity.js';
import { Family } from './entities/family.entity.js';
import { Invite } from './entities/invite.entity.js';
import { FamiliesController } from './families.controller.js';
import { FamiliesService } from './families.service.js';
import { InvitesController } from './invites.controller.js';
import { InvitesService } from './invites.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Family, FamilyMember, Invite, User])],
  controllers: [FamiliesController, InvitesController],
  providers: [FamiliesService, InvitesService],
  exports: [FamiliesService, InvitesService],
})
export class FamiliesModule {}
