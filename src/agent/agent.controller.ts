import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AgentService } from './agent.service.js';
import { AgentChatDto } from './dto/agent-chat.dto.js';
import { AgentDecisionDto } from './dto/agent-decision.dto.js';

@ApiTags('Asisten AI')
@ApiBearerAuth()
@Controller('agent')
@UseGuards(JwtAuthGuard)
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  /** Kirim satu pesan ke asisten. Penulisan data hanya berupa draf. */
  @HttpCode(HttpStatus.OK)
  @Post('chat')
  chat(
    @Headers('authorization') authorization: string,
    @Body() dto: AgentChatDto,
  ): Promise<unknown> {
    return this.agentService.forward('/api/agent/chat', authorization, dto);
  }

  /** Simpan atau batalkan draf transaksi. */
  @HttpCode(HttpStatus.OK)
  @Post('approvals/:id/decision')
  decide(
    @Headers('authorization') authorization: string,
    @Param('id') id: string,
    @Body() dto: AgentDecisionDto,
  ): Promise<unknown> {
    // ID disisipkan ke URL agen, jadi hanya format draf yang diterima.
    if (!/^APR-[0-9A-F]{8}$/.test(id)) {
      throw new NotFoundException('Draf transaksi tidak ditemukan.');
    }
    return this.agentService.forward(
      `/api/approvals/${id}/decision`,
      authorization,
      dto,
    );
  }
}
