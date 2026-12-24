import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { CreateInviteDto } from './dto/create-invite.dto.js';
import { RenameFamilyDto } from './dto/rename-family.dto.js';
import { SetAllowanceDto } from './dto/set-allowance.dto.js';
import { UpdateMemberRoleDto } from './dto/update-role.dto.js';
import {
  FamiliesService,
  type FamilyDetailView,
  type MemberView,
} from './families.service.js';
import { InvitesService, type InviteView } from './invites.service.js';

@ApiTags('Keluarga')
@ApiBearerAuth()
@Controller('families')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FamiliesController {
  constructor(
    private readonly familiesService: FamiliesService,
    private readonly invitesService: InvitesService,
  ) {}

  /** Detail keluarga aktif: nama, Kepala Keluarga, peran & jatah saya, daftar anggota. */
  @Get('me')
  getMyFamily(@CurrentUser() user: AuthUser): Promise<FamilyDetailView> {
    return this.familiesService.getFamilyDetail(user);
  }

  /** Ganti nama keluarga aktif (khusus Kepala Keluarga). */
  @Roles('kepala')
  @Patch('me')
  renameFamily(
    @CurrentUser() user: AuthUser,
    @Body() dto: RenameFamilyDto,
  ): Promise<FamilyDetailView> {
    return this.familiesService.renameFamily(user, dto);
  }

  /** Daftar anggota keluarga aktif (Kepala Keluarga lebih dulu). */
  @Get('me/members')
  listMembers(@CurrentUser() user: AuthUser): Promise<MemberView[]> {
    return this.familiesService.listMembersForUser(user);
  }

  /** Ubah peran anggota antara Pasangan dan Anak. */
  @Roles('kepala')
  @Patch('me/members/:id/role')
  changeMemberRole(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) memberId: string,
    @Body() dto: UpdateMemberRoleDto,
  ): Promise<MemberView> {
    return this.familiesService.changeMemberRole(user, memberId, dto);
  }

  /** Atur jatah bulanan anggota Anak. */
  @Roles('kepala')
  @Patch('me/members/:id/allowance')
  setMemberAllowance(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) memberId: string,
    @Body() dto: SetAllowanceDto,
  ): Promise<MemberView> {
    return this.familiesService.setMemberAllowance(user, memberId, dto);
  }

  /** Keluarkan anggota dari keluarga (anggota kembali ke ruang pribadinya). */
  @Roles('kepala')
  @Delete('me/members/:id')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) memberId: string,
  ): Promise<null> {
    return this.familiesService.removeMember(user, memberId);
  }

  /** Keluar dari keluarga orang lain dan kembali ke ruang pribadi. */
  @HttpCode(HttpStatus.OK)
  @Post('leave')
  leaveFamily(@CurrentUser() user: AuthUser): Promise<AuthUser> {
    return this.familiesService.leaveFamily(user);
  }

  /** Buat kode undangan baru (hanya Kepala Keluarga). */
  @Roles('kepala')
  @Post('invites')
  createInvite(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateInviteDto,
  ): Promise<InviteView> {
    return this.invitesService.createInvite(user, dto);
  }

  /** Daftar kode undangan keluarga aktif. */
  @Roles('kepala')
  @Get('invites')
  listInvites(@CurrentUser() user: AuthUser): Promise<InviteView[]> {
    return this.invitesService.listInvites(user);
  }

  /** Batalkan kode undangan yang belum dipakai. */
  @Roles('kepala')
  @Delete('invites/:id')
  revokeInvite(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) inviteId: string,
  ): Promise<null> {
    return this.invitesService.revokeInvite(user, inviteId);
  }
}
