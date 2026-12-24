import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  InvitesService,
  type InvitePreview,
  type JoinResult,
} from './invites.service.js';

@ApiTags('Undangan')
@ApiBearerAuth()
@Controller('invites')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InvitesController {
  constructor(private readonly invitesService: InvitesService) {}

  /**
   * Pratinjau kode undangan tanpa memakainya. Selalu 200; cek `valid` dan
   * `reason` (invalid | own_family | already_member | used | expired | family_inactive).
   */
  @Get(':code')
  previewInvite(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ): Promise<InvitePreview> {
    return this.invitesService.previewInvite(user, code);
  }

  /** Pakai kode undangan untuk bergabung ke keluarga pemilik kode. */
  @HttpCode(HttpStatus.OK)
  @Post(':code/join')
  joinByCode(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ): Promise<JoinResult> {
    return this.invitesService.joinByCode(user, code);
  }
}
