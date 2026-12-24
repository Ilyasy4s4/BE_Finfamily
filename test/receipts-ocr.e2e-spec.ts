import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  expectError,
  expectOk,
  fakeReceiptFile,
  loginAs,
  useServer,
  type Session,
} from './api-client.js';
import { createTestApp, resetDatabase, type TestAppContext } from './test-app.js';

const UNREADABLE_MESSAGE =
  'Struk tidak terbaca. Coba foto ulang dengan pencahayaan lebih baik.';
const NETWORK_MESSAGE =
  'Layanan OCR struk tidak dapat dihubungi. Coba lagi atau gunakan mode demo.';
const INVALID_JSON_MESSAGE =
  'Respons layanan OCR struk tidak valid (bukan JSON).';
const TOO_LARGE_MESSAGE = 'Ukuran file terlalu besar (maksimal 10MB)';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
// OCR_TIMEOUT_MS minimal 1000 menurut validasi env aplikasi.
const MOCK_TIMEOUT_MS = 1000;

type MockMode =
  | 'ok'
  | 'price-parsing'
  | 'max-100'
  | 'items'
  | 'data'
  | 'data-items'
  | 'result-items'
  | 'invalid-json'
  | 'error-500'
  | 'error-422'
  | 'empty'
  | 'empty-array'
  | 'non-object'
  | 'network-reset'
  | 'slow';

interface MockRequest {
  method: string | undefined;
  url: string | undefined;
  contentType: string | undefined;
  body: Buffer;
}

const MOCK_ITEMS_OK = [
  { name: 'Beras 5 kg', price: 68_000 },
  { nama_barang: 'Kopi susu', harga_total: '18.000' },
  { title: 'Sabun mandi', harga_satuan: 5_000, qty: 3 },
  { item: 'Parkir', amount: 'Rp 2.500' },
  { name: 'Beras organik', price: 10_000, kategori: 'tersier' },
  // Item tidak valid yang harus dilewati parser.
  { name: 'Barang tanpa harga' },
  { name: 'Harga nol', price: 0 },
  { name: 'Harga negatif', price: -5_000 },
  { name: '   ', price: 1_000 },
  { name: 123, price: 1_000 },
  null,
  'teks bebas',
  42,
];

const SINGLE_ITEM = [{ name: 'Beras 5 kg', price: 68_000 }];

let ctx: TestAppContext;
let mockServer: Server;
let mockUrl: string;
let mode: MockMode = 'ok';
let requestCount = 0;
let lastRequest: MockRequest | null = null;
let ilyas: Session;
let siti: Session;
let andi: Session;

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body);
}

function respond(res: ServerResponse): void {
  switch (mode) {
    case 'ok':
      return sendJson(res, 200, MOCK_ITEMS_OK);
    case 'price-parsing':
      return sendJson(res, 200, {
        items: [
          { nama: 'Gula 1 kg', harga: 'Rp 15.500' },
          { name: 'Susu UHT', price: '12500.00' },
          { name: 'Telur', unit_price: 2_000, quantity: 5 },
          { name: 'Minyak', harga_satuan: '7.500', qty: 2 },
          { name: 'Roti', price: 'abc' },
          { name: 'Kopi', amount: 0 },
          { name: 'Coklat', price: 8_000, kategori: 'primer' },
        ],
      });
    case 'max-100':
      return sendJson(
        res,
        200,
        Array.from({ length: 150 }, (_, index) => ({
          name: `Barang ${index}`,
          price: 1_000 + index,
        })),
      );
    case 'items':
      return sendJson(res, 200, { items: SINGLE_ITEM });
    case 'data':
      return sendJson(res, 200, { data: SINGLE_ITEM });
    case 'data-items':
      return sendJson(res, 200, { data: { items: SINGLE_ITEM } });
    case 'result-items':
      return sendJson(res, 200, { result: { items: SINGLE_ITEM } });
    case 'invalid-json': {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><body>Bukan JSON</body></html>');
      return;
    }
    case 'error-500':
      return sendJson(res, 500, { error: 'OCR engine failure' });
    case 'error-422':
      return sendJson(res, 422, { error: 'Struk buram' });
    case 'empty':
      return sendJson(res, 200, { items: [] });
    case 'empty-array':
      return sendJson(res, 200, []);
    case 'non-object':
      return sendJson(res, 200, {
        items: [null, 'x', 5, {}, { name: 123, price: 100 }, { price: 1_000 }],
      });
    case 'network-reset':
      res.destroy();
      return;
    case 'slow': {
      // Lebih lama dari OCR_TIMEOUT_MS aplikasi -> klien membatalkan (timeout).
      const timer = setTimeout(() => {
        sendJson(res, 200, SINGLE_ITEM);
      }, MOCK_TIMEOUT_MS * 5);
      timer.unref();
      return;
    }
  }
}

function handleMock(req: IncomingMessage, res: ServerResponse): void {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    requestCount += 1;
    lastRequest = {
      method: req.method,
      url: req.url,
      contentType: req.headers['content-type'],
      body: Buffer.concat(chunks),
    };
    respond(res);
  });
}

async function scanUpload(
  session: Session | null = ilyas,
  bytes: Buffer = fakeReceiptFile(),
) {
  return call('post', '/receipts/scan', {
    token: session?.token,
    attach: { buffer: bytes, filename: 'struk.jpg', contentType: 'image/jpeg' },
  });
}

async function scanOk(session: Session = ilyas): Promise<any> {
  return expectOk(await scanUpload(session), 200);
}

beforeAll(async () => {
  mockServer = createServer(handleMock);
  await new Promise<void>((resolve) => {
    mockServer.listen(0, '127.0.0.1', resolve);
  });
  const address = mockServer.address() as AddressInfo;
  mockUrl = `http://127.0.0.1:${address.port}/ocr`;
  ctx = await createTestApp({
    ocrServiceUrl: mockUrl,
    ocrTimeoutMs: MOCK_TIMEOUT_MS,
  });
  useServer(ctx.app.getHttpServer());
});

afterAll(async () => {
  await ctx?.app.close();
  if (mockServer) {
    mockServer.closeAllConnections?.();
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});

beforeEach(async () => {
  await resetDatabase(ctx);
  ilyas = await loginAs('ilyas@gmail.com');
  siti = await loginAs('siti.santoso@example.com');
  andi = await loginAs('gusti@gmail.com');
  mode = 'ok';
  requestCount = 0;
  lastRequest = null;
});

describe('Scan Struk - OCR melalui layanan eksternal (mock)', () => {
  it('foto struk diteruskan ke layanan OCR sebagai multipart field receipt lalu hasilnya dinormalisasi', async () => {
    const receipt = fakeReceiptFile();
    const data = expectOk(await scanUpload(ilyas, receipt), 200);

    expect(data).toEqual({
      source: 'ocr',
      items: [
        {
          name: 'Beras 5 kg',
          price: 68_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Kopi susu',
          price: 18_000,
          kategori: 'sekunder',
          kategoriLabel: 'Sekunder',
        },
        {
          name: 'Sabun mandi',
          price: 15_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Parkir',
          price: 2_500,
          kategori: 'sekunder',
          kategoriLabel: 'Sekunder',
        },
        {
          name: 'Beras organik',
          price: 10_000,
          kategori: 'tersier',
          kategoriLabel: 'Tersier',
        },
      ],
      total: 113_500,
      itemCount: 5,
    });

    expect(requestCount).toBe(1);
    expect(lastRequest).not.toBeNull();
    expect(lastRequest!.method).toBe('POST');
    expect(lastRequest!.url).toBe('/ocr');
    expect(lastRequest!.contentType).toContain('multipart/form-data');
    expect(lastRequest!.contentType).toContain('boundary=');
    const bodyText = lastRequest!.body.toString('latin1');
    expect(bodyText).toContain('name="receipt"');
    expect(bodyText).toContain('filename="struk.jpg"');
    expect(bodyText).toContain('Content-Type: image/jpeg');
    // Isi file diteruskan apa adanya.
    expect(lastRequest!.body.includes(receipt)).toBe(true);

    // Pasangan & Anak juga boleh memindai struk; tidak ada data yang berubah.
    expect((await scanOk(siti)).source).toBe('ocr');
    expect((await scanOk(andi)).source).toBe('ocr');
    expect(requestCount).toBe(3);
    const txCount = expectOk(
      await call('get', '/transactions', { token: ilyas.token }),
      200,
    );
    expect(txCount.total).toBe(10);
  });

  it('mode demo & daftar manual tidak memanggil layanan OCR meskipun OCR dikonfigurasi', async () => {
    const demo = expectOk(
      await call('post', '/receipts/scan', {
        token: ilyas.token,
        body: { demo: true },
      }),
      200,
    );
    expect(demo.source).toBe('demo');
    expect(demo.total).toBe(125_000);

    const manual = expectOk(
      await call('post', '/receipts/scan', {
        token: ilyas.token,
        body: { items: [{ name: 'Beras', price: 5_000 }] },
      }),
      200,
    );
    expect(manual.source).toBe('manual');
    expect(requestCount).toBe(0);
    expect(lastRequest).toBeNull();

    // Baru unggahan file yang memanggil layanan OCR.
    await scanOk();
    expect(requestCount).toBe(1);
  });

  it('menerima berbagai bentuk respons OCR: array, items, data, data.items, result.items', async () => {
    const expected = {
      source: 'ocr',
      items: [
        {
          name: 'Beras 5 kg',
          price: 68_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
      ],
      total: 68_000,
      itemCount: 1,
    };
    const variants: MockMode[] = [
      'items',
      'data',
      'data-items',
      'result-items',
    ];
    for (const variant of variants) {
      mode = variant;
      const data = await scanOk();
      expect(data, variant).toEqual(expected);
    }
    expect(requestCount).toBe(variants.length);
  });

  it('parsing harga teks/unit*qty, melewati item tidak valid, dan menghormati kategori eksplisit', async () => {
    mode = 'price-parsing';
    const data = await scanOk();
    expect(data).toEqual({
      source: 'ocr',
      items: [
        {
          name: 'Gula 1 kg',
          price: 15_500,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Susu UHT',
          price: 12_500,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Telur',
          price: 10_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Minyak',
          price: 15_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Coklat',
          price: 8_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
      ],
      total: 61_000,
      itemCount: 5,
    });
  });

  it('membatasi hasil OCR maksimal 100 barang', async () => {
    mode = 'max-100';
    const data = await scanOk();
    expect(data.source).toBe('ocr');
    expect(data.items).toHaveLength(100);
    expect(data.itemCount).toBe(100);
    expect(data.items[0]).toMatchObject({
      name: 'Barang 0',
      price: 1_000,
      kategori: 'sekunder',
      kategoriLabel: 'Sekunder',
    });
    expect(data.items[99]).toMatchObject({
      name: 'Barang 99',
      price: 1_099,
    });
    // 1.000 + 1.001 + ... + 1.099 = 100.000 + 4.950.
    expect(data.total).toBe(104_950);
  });

  it('layanan OCR membalas non-2xx -> 422 struk tidak terbaca', async () => {
    for (const variant of ['error-500', 'error-422'] as MockMode[]) {
      mode = variant;
      const res = await scanUpload();
      expectError(res, 422, UNREADABLE_MESSAGE, variant);
      expect(res.body.message).toBe(UNREADABLE_MESSAGE);
    }
    expect(requestCount).toBe(2);
  });

  it('respons OCR kosong atau tanpa barang valid -> 422 struk tidak terbaca', async () => {
    for (const variant of ['empty', 'empty-array', 'non-object'] as MockMode[]) {
      mode = variant;
      const res = await scanUpload();
      expectError(res, 422, UNREADABLE_MESSAGE, variant);
      expect(res.body.message).toBe(UNREADABLE_MESSAGE);
    }
    expect(requestCount).toBe(3);
  });

  it('respons OCR bukan JSON -> 502 respons tidak valid', async () => {
    mode = 'invalid-json';
    const res = await scanUpload();
    expectError(res, 502, INVALID_JSON_MESSAGE);
    expect(res.body.message).toBe(INVALID_JSON_MESSAGE);
    expect(requestCount).toBe(1);
  });

  it('gangguan jaringan dan timeout layanan OCR -> 502 layanan tidak dapat dihubungi', async () => {
    mode = 'network-reset';
    const reset = await scanUpload();
    expectError(reset, 502, NETWORK_MESSAGE, 'network-reset');
    expect(reset.body.message).toBe(NETWORK_MESSAGE);

    mode = 'slow';
    const startedAt = Date.now();
    const slow = await scanUpload();
    const elapsed = Date.now() - startedAt;
    expectError(slow, 502, NETWORK_MESSAGE, 'slow');
    expect(slow.body.message).toBe(NETWORK_MESSAGE);
    // Timeout dihormati: tidak menunggu respons mock (5 x 1000 ms).
    expect(elapsed).toBeLessThan(3_000);
    expect(elapsed).toBeGreaterThanOrEqual(900);
    expect(requestCount).toBe(2);

    // Setelah gangguan, permintaan berikutnya yang sehat kembali berhasil.
    mode = 'ok';
    const recovered = await scanOk();
    expect(recovered.itemCount).toBe(5);
  });

  it('file melebihi 10MB -> 413 dari multer tanpa memanggil layanan OCR', async () => {
    const big = Buffer.alloc(MAX_FILE_SIZE + 1, 0xff);
    const res = await scanUpload(ilyas, big);
    expectError(res, 413, TOO_LARGE_MESSAGE);
    expect(res.body.message).toBe(TOO_LARGE_MESSAGE);
    expect(requestCount).toBe(0);
  });

  it('unggah tanpa token -> 401 dan layanan OCR tidak dipanggil', async () => {
    const res = await scanUpload(null);
    expectError(res, 401, 'Token autentikasi wajib dikirim');
    expect(requestCount).toBe(0);
  });
});
