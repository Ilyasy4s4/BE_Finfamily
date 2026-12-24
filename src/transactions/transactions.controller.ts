import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import type { TransactionView } from './transaction-view.js';
import {
  TransactionsService,
  type TransactionListResult,
} from './transactions.service.js';

@ApiTags('Transaksi')
@ApiBearerAuth()
@Controller('transactions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  /**
   * Riwayat transaksi ruang aktif (terbaru di atas).
   * Filter: month (YYYY-MM), kategori, memberEmail, limit, offset.
   */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListTransactionsQueryDto,
  ): Promise<TransactionListResult> {
    return this.transactionsService.list(user, query);
  }

  /** Detail satu transaksi. */
  @Get(':id')
  getOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<TransactionView> {
    return this.transactionsService.getOne(user, id);
  }

  /**
   * Catat transaksi baru. Untuk Anak otomatis menjadi transaksi pribadi;
   * kategori yang tidak dikirim diusulkan otomatis dari nama barang.
   */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTransactionDto,
  ): Promise<TransactionView> {
    return this.transactionsService.create(user, dto);
  }

  /** Ubah transaksi (transaksi keluarga: Kepala/Pasangan; pribadi: pencatatnya). */
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateTransactionDto,
  ): Promise<TransactionView> {
    return this.transactionsService.update(user, id, dto);
  }

  /** Hapus transaksi. */
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<null> {
    return this.transactionsService.remove(user, id);
  }
}
