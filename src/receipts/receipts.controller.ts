import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { SaveReceiptDto } from './dto/save-receipt.dto.js';
import { ScanReceiptDto } from './dto/scan-receipt.dto.js';
import {
  MAX_RECEIPT_FILE_SIZE,
  ReceiptsService,
  type ReceiptSaveResult,
  type ReceiptScanResult,
} from './receipts.service.js';

@ApiTags('Scan Struk')
@ApiBearerAuth()
@Controller('receipts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  /**
   * Baca struk belanja. Pilih salah satu:
   * - multipart/form-data dengan file `receipt` (foto struk) -> layanan OCR;
   * - JSON `{ "demo": true }` -> contoh struk (total Rp 125.000);
   * - JSON `{ "items": [{ "name", "price", "kategori"? }] }` -> daftar manual.
   * Kategori yang tidak dikirim diusulkan otomatis dari nama barang.
   */
  @HttpCode(HttpStatus.OK)
  @Post('scan')
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        receipt: { type: 'string', format: 'binary' },
        demo: { type: 'boolean' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('receipt', {
      limits: { fileSize: MAX_RECEIPT_FILE_SIZE },
    }),
  )
  scan(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: ScanReceiptDto,
  ): Promise<ReceiptScanResult> {
    return this.receiptsService.scan(file, dto);
  }

  /**
   * Simpan hasil scan sebagai transaksi (satu transaksi per barang, catatan
   * "Dari scan struk"). Idempoten berkat `idempotencyKey`; untuk Anak otomatis
   * menjadi transaksi pribadi yang mengurangi jatah.
   */
  @Post('save')
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveReceiptDto,
  ): Promise<ReceiptSaveResult> {
    return this.receiptsService.save(user, dto);
  }
}
