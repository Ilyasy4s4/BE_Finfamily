import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { todayIso } from '../common/utils/date-only.js';
import {
  classifyItemName,
  KATEGORI_LABELS,
  KATEGORI_VALUES,
  type Kategori,
} from '../domain/classification.js';
import { suggestPos } from '../domain/pos.js';
import { ReceiptSave } from './entities/receipt-save.entity.js';
import { SaveReceiptDto } from './dto/save-receipt.dto.js';
import { ScanReceiptDto } from './dto/scan-receipt.dto.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import type { TransactionView } from '../transactions/transaction-view.js';
import { TransactionsService } from '../transactions/transactions.service.js';

export const MAX_RECEIPT_FILE_SIZE = 10 * 1024 * 1024;
export const RECEIPT_SCAN_NOTE = 'Dari scan struk';

export const UNREADABLE_RECEIPT_MESSAGE =
  'Struk tidak terbaca. Coba foto ulang dengan pencahayaan lebih baik.';

export type ReceiptSource = 'demo' | 'manual' | 'ocr';

export interface ReceiptScanItem {
  name: string;
  price: number;
  kategori: Kategori;
  kategoriLabel: string;
}

export interface ReceiptScanResult {
  source: ReceiptSource;
  items: ReceiptScanItem[];
  total: number;
  itemCount: number;
}

export interface ReceiptSaveResult {
  saveId: string;
  idempotencyKey: string;
  /** true jika kunci idempotensi sudah pernah dipakai (tidak membuat transaksi baru). */
  duplicate: boolean;
  itemCount: number;
  total: number;
  transactions: TransactionView[];
  transactionIds: string[];
}

interface RawItemInput {
  name: string;
  price: number;
  kategori?: Kategori;
}

const DEMO_ITEMS: readonly RawItemInput[] = [
  { name: 'Beras 5 kg', price: 68000 },
  { name: 'Telur 1 kg', price: 30000 },
  { name: 'Keripik kentang', price: 15000 },
  { name: 'Es krim', price: 12000 },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKategori(value: unknown): value is Kategori {
  return (
    typeof value === 'string' &&
    (KATEGORI_VALUES as readonly string[]).includes(value)
  );
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const normalized = value.replace(/[^\d.,-]/g, '').trim();
    if (!normalized) return null;
    // "12.500" / "12,500" -> 12500; "12500.00" -> 12500
    const cleaned = /[.,]\d{2}$/.test(normalized)
      ? normalized.replace(/[.,](?=\d{3})/g, '').replace(',', '.')
      : normalized.replace(/[.,]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Ambil daftar barang dari berbagai bentuk respons layanan OCR. */
function extractOcrItems(payload: unknown): ReceiptScanItem[] {
  let rawList: unknown[] = [];
  if (Array.isArray(payload)) {
    rawList = payload;
  } else if (isRecord(payload)) {
    if (Array.isArray(payload.items)) rawList = payload.items;
    else if (Array.isArray(payload.data)) rawList = payload.data;
    else if (isRecord(payload.data) && Array.isArray(payload.data.items)) {
      rawList = payload.data.items;
    } else if (isRecord(payload.result) && Array.isArray(payload.result.items)) {
      rawList = payload.result.items;
    }
  }

  const items: ReceiptScanItem[] = [];
  for (const raw of rawList) {
    if (!isRecord(raw)) continue;
    const rawName =
      raw.name ?? raw.nama_barang ?? raw.nama ?? raw.item ?? raw.title;
    if (typeof rawName !== 'string') continue;
    const name = rawName.trim().slice(0, 150);
    if (!name) continue;

    let price = toNumber(
      raw.price ?? raw.harga_total ?? raw.total ?? raw.amount ?? raw.harga,
    );
    if (price === null) {
      const unit = toNumber(raw.harga_satuan ?? raw.unit_price);
      const qty = toNumber(raw.qty ?? raw.quantity ?? 1) ?? 1;
      if (unit !== null) price = unit * qty;
    }
    if (price === null) continue;
    const rounded = Math.round(price);
    if (rounded <= 0) continue;

    const kategori = isKategori(raw.kategori)
      ? raw.kategori
      : classifyItemName(name);
    items.push({
      name,
      price: rounded,
      kategori,
      kategoriLabel: KATEGORI_LABELS[kategori],
    });
    if (items.length >= 100) break;
  }
  return items;
}

function isUniqueViolation(error: unknown): boolean {
  const shape = error as {
    code?: string;
    driverError?: { code?: string };
  } | null;
  return shape?.code === '23505' || shape?.driverError?.code === '23505';
}

@Injectable()
export class ReceiptsService {
  constructor(
    @InjectRepository(ReceiptSave)
    private readonly receiptSaves: Repository<ReceiptSave>,
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly transactionsService: TransactionsService,
  ) {}

  private normalizeItems(rawItems: RawItemInput[]): ReceiptScanItem[] {
    return rawItems.map((item) => {
      const name = item.name.trim();
      const kategori = item.kategori ?? classifyItemName(name);
      return {
        name,
        price: item.price,
        kategori,
        kategoriLabel: KATEGORI_LABELS[kategori],
      };
    });
  }

  private toScanResult(
    source: ReceiptSource,
    items: ReceiptScanItem[],
  ): ReceiptScanResult {
    return {
      source,
      items,
      total: items.reduce((sum, item) => sum + item.price, 0),
      itemCount: items.length,
    };
  }

  /**
   * Baca struk: dari foto (layanan OCR), mode demo, atau daftar item manual.
   * Kategori tiap barang diusulkan otomatis bila tidak dikirim.
   */
  async scan(
    file: Express.Multer.File | undefined,
    dto: ScanReceiptDto,
  ): Promise<ReceiptScanResult> {
    if (file) {
      return this.scanWithOcr(file);
    }
    if (dto.demo === true) {
      return this.toScanResult('demo', this.normalizeItems([...DEMO_ITEMS]));
    }
    if (dto.items && dto.items.length > 0) {
      return this.toScanResult('manual', this.normalizeItems(dto.items));
    }
    throw new BadRequestException(
      'Kirim foto struk (field receipt), mode demo, atau daftar item',
    );
  }

  /** Teruskan foto struk ke layanan OCR (OCR_SERVICE_URL) sebagai multipart field `receipt`. */
  private async scanWithOcr(
    file: Express.Multer.File,
  ): Promise<ReceiptScanResult> {
    const url = (this.configService.get<string>('OCR_SERVICE_URL') ?? '').trim();
    if (!url) {
      throw new ServiceUnavailableException(
        'Layanan OCR struk belum dikonfigurasi. Gunakan mode demo atau isi OCR_SERVICE_URL.',
      );
    }
    const timeoutMs = this.configService.get<number>('OCR_TIMEOUT_MS') ?? 30000;
    const bytes = new Uint8Array(file.buffer.byteLength);
    bytes.set(file.buffer);
    const form = new FormData();
    form.append(
      'receipt',
      new Blob([bytes], { type: file.mimetype || 'application/octet-stream' }),
      file.originalname || 'struk.jpg',
    );

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new BadGatewayException(
        'Layanan OCR struk tidak dapat dihubungi. Coba lagi atau gunakan mode demo.',
      );
    }

    if (!response.ok) {
      throw new UnprocessableEntityException(UNREADABLE_RECEIPT_MESSAGE);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new BadGatewayException(
        'Respons layanan OCR struk tidak valid (bukan JSON).',
      );
    }

    const items = extractOcrItems(payload);
    if (items.length === 0) {
      throw new UnprocessableEntityException(UNREADABLE_RECEIPT_MESSAGE);
    }
    return this.toScanResult('ocr', items);
  }

  /**
   * Simpan barang hasil scan sebagai transaksi (satu transaksi per barang).
   * Idempoten per (keluarga, pengguna, idempotencyKey): permintaan ulang
   * mengembalikan transaksi yang sama tanpa membuat data ganda.
   */
  async save(
    user: AuthUser,
    dto: SaveReceiptDto,
  ): Promise<ReceiptSaveResult> {
    const date = dto.date ?? todayIso();
    if (date > todayIso()) {
      throw new BadRequestException(
        'Tanggal transaksi tidak boleh melebihi hari ini',
      );
    }
    const idempotencyKey = dto.idempotencyKey.trim();
    const items = dto.items.map((item) => ({
      name: item.name.trim(),
      price: item.price,
      kategori: item.kategori ?? classifyItemName(item.name.trim()),
      pos: item.pos,
    }));
    const total = items.reduce((sum, item) => sum + item.price, 0);
    const isPersonal = user.role === 'anak';

    try {
      return await this.dataSource.transaction(async (manager) => {
        const saves = manager.getRepository(ReceiptSave);
        const txs = manager.getRepository(Transaction);

        const existing = await saves.findOneBy({
          familyId: user.familyId,
          userId: user.id,
          idempotencyKey,
        });
        if (existing) {
          return this.resultFromExisting(existing);
        }

        const base = Date.now();
        const rows = txs.create(
          items.map((item, index) => ({
            id: randomUUID(),
            familyId: user.familyId,
            name: item.name,
            amount: item.price,
            kategori: item.kategori,
            pos: item.pos ?? suggestPos(item.name, item.kategori),
            date,
            note: RECEIPT_SCAN_NOTE,
            authorId: user.id,
            isPersonal,
            // Berurutan sesuai urutan barang agar tampil terbaru di atas.
            createdAt: new Date(base + index),
          })),
        );
        await txs.save(rows);

        const saveRow = await saves.save(
          saves.create({
            familyId: user.familyId,
            userId: user.id,
            idempotencyKey,
            transactionIds: rows.map((row) => row.id),
            total,
            itemCount: rows.length,
          }),
        );

        return {
          saveId: saveRow.id,
          idempotencyKey,
          duplicate: false,
          itemCount: rows.length,
          total,
          transactions: await this.transactionsService.toViews(rows),
          transactionIds: rows.map((row) => row.id),
        };
      });
    } catch (error) {
      // Balapan dua permintaan dengan kunci sama: kembalikan data yang sudah tersimpan.
      if (isUniqueViolation(error)) {
        const existing = await this.receiptSaves.findOneBy({
          familyId: user.familyId,
          userId: user.id,
          idempotencyKey,
        });
        if (existing) {
          return this.resultFromExisting(existing);
        }
      }
      throw error;
    }
  }

  private async resultFromExisting(
    save: ReceiptSave,
  ): Promise<ReceiptSaveResult> {
    const rows =
      save.transactionIds.length > 0
        ? await this.transactions.findBy({ id: In(save.transactionIds) })
        : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const ordered = save.transactionIds
      .map((id) => byId.get(id))
      .filter((row): row is Transaction => row !== undefined);
    return {
      saveId: save.id,
      idempotencyKey: save.idempotencyKey,
      duplicate: true,
      itemCount: save.itemCount,
      total: save.total,
      transactions: await this.transactionsService.toViews(ordered),
      transactionIds: save.transactionIds,
    };
  }
}
