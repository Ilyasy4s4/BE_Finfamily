import { describe, expect, it } from 'vitest';
import {
  call,
  expectError,
  expectOk,
  fakeReceiptFile,
  registerUser,
  type Session,
} from './api-client.js';
import { useSeededSuite } from './suite.js';

const s = useSeededSuite();

const ILYAS_EMAIL = 'ilyas@gmail.com';
const SITI_EMAIL = 'siti.santoso@example.com';
const ANDI_EMAIL = 'gusti@gmail.com';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ADMIN_KEY = 'finfamily-test-admin-key';
const SCAN_EMPTY_MESSAGE =
  'Kirim foto struk (field receipt), mode demo, atau daftar item';
const OCR_NOT_CONFIGURED_MESSAGE =
  'Layanan OCR struk belum dikonfigurasi. Gunakan mode demo atau isi OCR_SERVICE_URL.';

interface ScanItem {
  name: string;
  price: number;
  kategori: 'primer' | 'sekunder' | 'tersier';
  kategoriLabel: string;
}

interface ScanResult {
  source: 'demo' | 'manual' | 'ocr';
  items: ScanItem[];
  total: number;
  itemCount: number;
}

async function scan(
  body: unknown,
  session: Session = s.ilyas,
): Promise<ScanResult> {
  return expectOk(
    await call('post', '/receipts/scan', { token: session.token, body }),
    200,
  );
}

async function listTransactions(token: string, query = '') {
  return expectOk(
    await call('get', `/transactions${query}`, { token }),
    200,
  );
}

async function familyTxCount(): Promise<number> {
  return (await listTransactions(s.ilyas.token)).total;
}

function expectDemoResult(data: ScanResult): void {
  expect(data).toEqual({
    source: 'demo',
    items: [
      {
        name: 'Beras 5 kg',
        price: 68_000,
        kategori: 'primer',
        kategoriLabel: 'Primer',
      },
      {
        name: 'Telur 1 kg',
        price: 30_000,
        kategori: 'primer',
        kategoriLabel: 'Primer',
      },
      {
        name: 'Keripik kentang',
        price: 15_000,
        kategori: 'sekunder',
        kategoriLabel: 'Sekunder',
      },
      {
        name: 'Es krim',
        price: 12_000,
        kategori: 'sekunder',
        kategoriLabel: 'Sekunder',
      },
    ],
    total: 125_000,
    itemCount: 4,
  });
}

describe('Scan Struk - mode demo, manual, dan validasi', () => {
  it('tanpa file, demo, atau items -> 400; tanpa token -> 401', async () => {
    expectError(
      await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        body: {},
      }),
      400,
      SCAN_EMPTY_MESSAGE,
    );
    expectError(
      await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        body: { demo: false },
      }),
      400,
      SCAN_EMPTY_MESSAGE,
    );
    expectError(
      await call('post', '/receipts/scan', { body: { demo: true } }),
      401,
      'Token autentikasi wajib dikirim',
    );
    expectError(
      await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        body: { demo: true, extra: 1 },
      }),
      400,
      'extra',
    );
  });

  it('mode demo (JSON maupun multipart) mengembalikan contoh struk Rp 125.000 & klasifikasi otomatis', async () => {
    expectDemoResult(await scan({ demo: true }));

    // Semua peran boleh memindai struk.
    expectDemoResult(await scan({ demo: true }, s.siti));
    expectDemoResult(await scan({ demo: true }, s.andi));

    // Mode demo lewat multipart/form-data: demo=true / demo=1.
    const multipartTrue = expectOk(
      await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        fields: { demo: 'true' },
      }),
      200,
    );
    expectDemoResult(multipartTrue);
    const multipartOne = expectOk(
      await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        fields: { demo: ' 1 ' },
      }),
      200,
    );
    expectDemoResult(multipartOne);
    const multipartFalse = await call('post', '/receipts/scan', {
      token: s.ilyas.token,
      fields: { demo: 'false' },
    });
    expectError(multipartFalse, 400, SCAN_EMPTY_MESSAGE);
  });

  it('daftar item manual: nama dirapikan, kategori eksplisit dipakai, kategori kosong diklasifikasi otomatis', async () => {
    const data = await scan({
      items: [
        { name: '  Beras 5 kg  ', price: 68_000 },
        { name: 'Cincin emas', price: 500_000, kategori: 'tersier' },
        { name: 'Kopi susu', price: 18_000 },
      ],
    });
    expect(data).toEqual({
      source: 'manual',
      items: [
        {
          name: 'Beras 5 kg',
          price: 68_000,
          kategori: 'primer',
          kategoriLabel: 'Primer',
        },
        {
          name: 'Cincin emas',
          price: 500_000,
          kategori: 'tersier',
          kategoriLabel: 'Tersier',
        },
        {
          name: 'Kopi susu',
          price: 18_000,
          kategori: 'sekunder',
          kategoriLabel: 'Sekunder',
        },
      ],
      total: 586_000,
      itemCount: 3,
    });

    // Satu item saja + kategori eksplisit menimpa hasil klasifikasi nama.
    const single = await scan({
      items: [{ name: 'Beras', price: 5_000, kategori: 'tersier' }],
    });
    expect(single.source).toBe('manual');
    expect(single.items).toEqual([
      {
        name: 'Beras',
        price: 5_000,
        kategori: 'tersier',
        kategoriLabel: 'Tersier',
      },
    ]);
    expect(single.total).toBe(5_000);
    expect(single.itemCount).toBe(1);
  });

  it('validasi body scan -> 400', async () => {
    const tooMany = Array.from({ length: 101 }, (_, i) => ({
      name: `Barang ${i}`,
      price: 1_000,
    }));
    const cases: Array<[string, unknown, string]> = [
      ['demo bukan boolean', { demo: 'ya' }, 'demo harus bernilai true atau false'],
      ['demo angka', { demo: 1 }, 'demo harus bernilai true atau false'],
      ['items bukan array', { items: 'beras' }, 'items harus berupa daftar barang'],
      ['items kosong', { items: [] }, 'items minimal berisi 1 barang'],
      ['items terlalu banyak', { items: tooMany }, 'items maksimal 100 barang'],
      [
        'nama kosong',
        { items: [{ name: '   ', price: 1_000 }] },
        'Nama barang wajib diisi',
      ],
      [
        'nama tidak dikirim',
        { items: [{ price: 1_000 }] },
        'Nama barang wajib diisi',
      ],
      [
        'nama terlalu panjang',
        { items: [{ name: 'a'.repeat(151), price: 1_000 }] },
        'Nama barang maksimal 150 karakter',
      ],
      [
        'harga 0',
        { items: [{ name: 'Beras', price: 0 }] },
        'Harga harus lebih dari 0',
      ],
      [
        'harga negatif',
        { items: [{ name: 'Beras', price: -5 }] },
        'Harga harus lebih dari 0',
      ],
      [
        'harga desimal',
        { items: [{ name: 'Beras', price: 10.5 }] },
        'Harga wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'harga tidak dikirim',
        { items: [{ name: 'Beras' }] },
        'Harga wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'harga terlalu besar',
        { items: [{ name: 'Beras', price: 1_000_000_000_001 }] },
        'Harga terlalu besar',
      ],
      [
        'kategori salah',
        { items: [{ name: 'Beras', price: 1_000, kategori: 'hiburan' }] },
        'Kategori harus primer, sekunder, atau tersier',
      ],
      [
        'field asing di item',
        { items: [{ name: 'Beras', price: 1_000, extra: 1 }] },
        'extra',
      ],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    expectError(
      await call('post', '/receipts/scan', {
        token: s.ilyas.token,
        body: { demo: true, unknown: 1 },
      }),
      400,
      'unknown',
      'field asing',
    );
  });

  it('upload foto tanpa OCR_SERVICE_URL -> 503 dengan pesan konfigurasi', async () => {
    const res = await call('post', '/receipts/scan', {
      token: s.ilyas.token,
      attach: {
        buffer: fakeReceiptFile(),
        filename: 'struk.jpg',
        contentType: 'image/jpeg',
      },
    });
    expectError(res, 503, 'OCR_SERVICE_URL');
    expect(res.body.message).toBe(OCR_NOT_CONFIGURED_MESSAGE);

    // File selalu diproses OCR lebih dulu daripada mode demo.
    const withDemo = await call('post', '/receipts/scan', {
      token: s.ilyas.token,
      fields: { demo: 'true' },
      attach: {
        buffer: fakeReceiptFile(),
        filename: 'struk.jpg',
        contentType: 'image/jpeg',
      },
    });
    expectError(withDemo, 503, OCR_NOT_CONFIGURED_MESSAGE);
    expectError(
      await call('post', '/receipts/scan', {
        attach: {
          buffer: fakeReceiptFile(),
          filename: 'struk.jpg',
          contentType: 'image/jpeg',
        },
      }),
      401,
      'Token autentikasi wajib dikirim',
    );
  });
});

describe('Scan Struk - simpan menjadi transaksi', () => {
  it('Kepala Keluarga menyimpan hasil scan: satu transaksi per barang, catatan "Dari scan struk", dan total keluarga bertambah', async () => {
    const saved = expectOk(
      await call('post', '/receipts/save', {
        token: s.ilyas.token,
        body: {
          idempotencyKey: '  struk-1  ',
          items: [
            { name: '  Beras 5 kg  ', price: 68_000 },
            { name: 'Kopi susu', price: 18_000, kategori: 'sekunder' },
            { name: 'Cincin emas', price: 500_000 },
          ],
        },
      }),
      201,
    );
    expect(saved.saveId).toMatch(UUID_RE);
    expect(saved).toMatchObject({
      idempotencyKey: 'struk-1',
      duplicate: false,
      itemCount: 3,
      total: 586_000,
    });
    expect(saved.transactionIds).toHaveLength(3);
    saved.transactionIds.forEach((id: string) => expect(id).toMatch(UUID_RE));
    expect(saved.transactions).toHaveLength(3);
    expect(saved.transactions.map((tx: any) => tx.id)).toEqual(
      saved.transactionIds,
    );

    const expectedItems = [
      { name: 'Beras 5 kg', amount: 68_000, kategori: 'primer', label: 'Primer' },
      { name: 'Kopi susu', amount: 18_000, kategori: 'sekunder', label: 'Sekunder' },
      { name: 'Cincin emas', amount: 500_000, kategori: 'tersier', label: 'Tersier' },
    ];
    saved.transactions.forEach((tx: any, index: number) => {
      const expected = expectedItems[index];
      expect(tx).toMatchObject({
        familyId: s.ilyas.user.familyId,
        name: expected.name,
        amount: expected.amount,
        kategori: expected.kategori,
        kategoriLabel: expected.label,
        date: s.today,
        note: 'Dari scan struk',
        authorId: s.ilyas.user.id,
        authorEmail: ILYAS_EMAIL,
        authorName: 'Ilyas',
        isPersonal: false,
      });
      expect(tx.id).toBe(saved.transactionIds[index]);
      expect(typeof tx.createdAt).toBe('string');
      expect(typeof tx.updatedAt).toBe('string');
    });
    // createdAt naik sesuai urutan barang.
    expect(
      new Date(saved.transactions[1].createdAt).getTime(),
    ).toBeGreaterThanOrEqual(
      new Date(saved.transactions[0].createdAt).getTime(),
    );
    expect(
      new Date(saved.transactions[2].createdAt).getTime(),
    ).toBeGreaterThanOrEqual(
      new Date(saved.transactions[1].createdAt).getTime(),
    );

    // Transaksi tersimpan & tampil terbaru di atas pada daftar transaksi.
    const list = await listTransactions(s.ilyas.token);
    expect(list.total).toBe(13);
    expect(
      list.items.slice(0, 3).map((tx: any) => tx.name),
    ).toEqual(['Cincin emas', 'Kopi susu', 'Beras 5 kg']);
    const byId = expectOk(
      await call('get', `/transactions/${saved.transactionIds[0]}`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(byId).toEqual(saved.transactions[0]);
    // Transaksi hasil scan bukan transaksi pribadi: Pasangan juga bisa melihat.
    const sitiView = await listTransactions(s.siti.token);
    expect(sitiView.total).toBe(13);

    // Total keluarga bertambah: primer 68.000, sekunder 18.000, tersier 500.000.
    const dash = expectOk(
      await call('get', '/dashboard', { token: s.ilyas.token }),
      200,
    );
    // used = Sekunder + Tersier = 1.050.000 + 18.000 + 500.000.
    expect(dash.totals).toEqual({
      primer: 2_468_000,
      sekunder: 668_000,
      tersier: 900_000,
      total: 4_036_000,
      used: 1_568_000,
    });
    expect(dash.usage).toMatchObject({
      used: 1_568_000,
      limit: 1_500_000,
      percent: 105,
      status: 'melebihi',
      statusLabel: 'Melebihi 100%',
      remaining: -68_000,
    });
    expect(dash.remaining).toBe(-68_000);
    expect(dash.recentTransactions.slice(0, 3).map((tx: any) => tx.name)).toEqual([
      'Cincin emas',
      'Kopi susu',
      'Beras 5 kg',
    ]);
  });

  it('idempoten per (keluarga, pengguna, kunci): ulang dengan kunci sama mengembalikan data sama; kunci/user lain membuat transaksi baru', async () => {
    const body = {
      idempotencyKey: 'struk-ulang',
      items: [
        { name: 'Beras 5 kg', price: 68_000 },
        { name: 'Kopi susu', price: 18_000 },
      ],
    };
    const first = expectOk(
      await call('post', '/receipts/save', {
        token: s.ilyas.token,
        body,
      }),
      201,
    );
    expect(first.duplicate).toBe(false);
    expect(first.itemCount).toBe(2);
    expect(first.total).toBe(86_000);
    expect(await familyTxCount()).toBe(12);

    // Permintaan ulang (kunci sama, spasi diabaikan) -> data yang sama.
    const again = expectOk(
      await call('post', '/receipts/save', {
        token: s.ilyas.token,
        body: { ...body, idempotencyKey: '  struk-ulang  ' },
      }),
      201,
    );
    expect(again).toEqual({ ...first, duplicate: true });
    expect(again.transactions).toEqual(first.transactions);
    expect(await familyTxCount()).toBe(12);

    // Pasangan memakai kunci sama -> milik pengguna berbeda, membuat transaksi sendiri.
    const forSiti = expectOk(
      await call('post', '/receipts/save', {
        token: s.siti.token,
        body: {
          idempotencyKey: 'struk-ulang',
          items: [{ name: 'Parkir', price: 5_000 }],
        },
      }),
      201,
    );
    expect(forSiti.duplicate).toBe(false);
    expect(forSiti.saveId).not.toBe(first.saveId);
    expect(forSiti.itemCount).toBe(1);
    expect(forSiti.total).toBe(5_000);
    expect(forSiti.transactions[0]).toMatchObject({
      name: 'Parkir',
      amount: 5_000,
      isPersonal: false,
      authorEmail: SITI_EMAIL,
      authorName: 'Siti Santoso',
      note: 'Dari scan struk',
    });
    expect(forSiti.transactions[0].kategori).toBe('sekunder');
    expect(await familyTxCount()).toBe(13);

    // Kunci berbeda untuk pengguna yang sama -> simpan baru, transaksi bertambah.
    const second = expectOk(
      await call('post', '/receipts/save', {
        token: s.ilyas.token,
        body: { ...body, idempotencyKey: 'struk-ulang-2' },
      }),
      201,
    );
    expect(second.duplicate).toBe(false);
    expect(second.saveId).not.toBe(first.saveId);
    expect(second.transactionIds).toHaveLength(2);
    for (const id of second.transactionIds) {
      expect(first.transactionIds).not.toContain(id);
    }
    expect(await familyTxCount()).toBe(15);

    const rows = await s.ctx.dataSource.query(
      'SELECT COUNT(*)::int AS count FROM receipt_saves',
    );
    expect(rows[0].count).toBe(3);
  });

  it('Anak menyimpan hasil scan -> transaksi pribadi yang mengurangi jatah, keuangan keluarga tidak berubah', async () => {
    const saved = expectOk(
      await call('post', '/receipts/save', {
        token: s.andi.token,
        body: {
          idempotencyKey: 'struk-andi',
          items: [
            { name: 'Jajan kantin', price: 10_000 },
            { name: 'Buku tulis', price: 5_000 },
          ],
        },
      }),
      201,
    );
    expect(saved).toMatchObject({
      duplicate: false,
      itemCount: 2,
      total: 15_000,
    });
    expect(saved.transactions).toHaveLength(2);
    // "Jajan kantin" -> Sekunder (otomatis), "Buku tulis" -> Primer (kata "buku").
    const expectedSaved = [
      { name: 'Jajan kantin', amount: 10_000, kategori: 'sekunder', label: 'Sekunder' },
      { name: 'Buku tulis', amount: 5_000, kategori: 'primer', label: 'Primer' },
    ];
    saved.transactions.forEach((tx: any, index: number) => {
      const expected = expectedSaved[index];
      expect(tx).toMatchObject({
        familyId: s.ilyas.user.familyId,
        name: expected.name,
        amount: expected.amount,
        kategori: expected.kategori,
        kategoriLabel: expected.label,
        date: s.today,
        note: 'Dari scan struk',
        authorId: s.andi.user.id,
        authorEmail: ANDI_EMAIL,
        authorName: 'Andi Santoso',
        isPersonal: true,
      });
    });

    // Jatah Andi: 450.000 + 15.000 = 465.000 dari 1.000.000.
    // Kebutuhan (Primer) 422.000 + 5.000; keinginan (Sekunder+Tersier) 28.000 + 10.000.
    const child = expectOk(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      200,
    );
    expect(child).toMatchObject({
      allowance: 1_000_000,
      hasJatah: true,
      used: 465_000,
      remaining: 535_000,
      needs: 427_000,
      wants: 38_000,
      totals: {
        primer: 427_000,
        sekunder: 38_000,
        tersier: 0,
        total: 465_000,
        // totals.used = Sekunder + Tersier; pemakaian jatah memakai totals.total.
        used: 38_000,
      },
      usage: {
        used: 465_000,
        limit: 1_000_000,
        percent: 47,
        remaining: 535_000,
        status: 'aman',
        statusLabel: 'Aman',
      },
    });
    expect(child.recentTransactions.slice(0, 2).map((tx: any) => tx.name)).toEqual([
      'Buku tulis',
      'Jajan kantin',
    ]);

    // Keuangan keluarga & daftar transaksi keluarga tidak berubah.
    const dash = expectOk(
      await call('get', '/dashboard', { token: s.ilyas.token }),
      200,
    );
    expect(dash.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_500_000,
      percent: 70,
      status: 'waspada',
    });
    expect((await listTransactions(s.ilyas.token)).total).toBe(10);
    expect(
      (await listTransactions(s.ilyas.token, `?memberEmail=${ANDI_EMAIL}`))
        .total,
    ).toBe(6);
    // Anak hanya melihat transaksi pribadinya sendiri.
    const andiList = await listTransactions(s.andi.token);
    expect(andiList.total).toBe(6);
    expect(
      andiList.items.every((tx: any) => tx.isPersonal === true),
    ).toBe(true);
  });

  it('menyimpan dengan tanggal lampau memakai tanggal tersebut tanpa mengubah pemakaian bulan berjalan', async () => {
    const saved = expectOk(
      await call('post', '/receipts/save', {
        token: s.ilyas.token,
        body: {
          idempotencyKey: 'struk-lampau',
          date: '2025-01-15',
          items: [{ name: 'Beras 5 kg', price: 20_000 }],
        },
      }),
      201,
    );
    expect(saved.transactions).toHaveLength(1);
    expect(saved.transactions[0]).toMatchObject({
      name: 'Beras 5 kg',
      amount: 20_000,
      date: '2025-01-15',
      note: 'Dari scan struk',
      isPersonal: false,
    });
    // Bulan berjalan tidak berubah; bulan 2025-01 mendapat pemakaian 20.000.
    const current = expectOk(
      await call('get', '/dashboard', { token: s.ilyas.token }),
      200,
    );
    expect(current.usage.used).toBe(1_050_000);
    const jan = expectOk(
      await call('get', '/analysis/summary?month=2025-01', {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(jan.month).toBe('2025-01');
    expect(jan.totals).toEqual({
      primer: 20_000,
      sekunder: 0,
      tersier: 0,
      total: 20_000,
      used: 0,
    });
    expect(jan.usage).toMatchObject({
      used: 0,
      limit: 2_000_821,
      status: 'aman',
    });
    const janList = await listTransactions(s.ilyas.token, '?month=2025-01');
    expect(janList.total).toBe(1);
    expect(janList.items[0]).toMatchObject({
      name: 'Beras 5 kg',
      amount: 20_000,
      date: '2025-01-15',
      note: 'Dari scan struk',
    });
    // Daftar semua bulan memuat transaksi lampau tersebut.
    expect(await familyTxCount()).toBe(11);
  });

  it('validasi simpan struk -> 400 dan tidak membuat transaksi', async () => {
    const validItems = [{ name: 'Beras 5 kg', price: 68_000 }];
    const tooMany = Array.from({ length: 101 }, (_, i) => ({
      name: `Barang ${i}`,
      price: 1_000,
    }));
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['kunci tidak dikirim', { items: validItems }, 'idempotencyKey wajib diisi'],
      ['kunci kosong', { idempotencyKey: '   ', items: validItems }, 'idempotencyKey wajib diisi'],
      ['kunci bukan teks', { idempotencyKey: 123, items: validItems }, 'idempotencyKey wajib diisi'],
      ['kunci terlalu panjang', { idempotencyKey: 'a'.repeat(101), items: validItems }, 'idempotencyKey maksimal 100 karakter'],
      ['items tidak dikirim', { idempotencyKey: 'k' }, 'items harus berupa daftar barang'],
      ['items bukan array', { idempotencyKey: 'k', items: 'beras' }, 'items harus berupa daftar barang'],
      ['items kosong', { idempotencyKey: 'k', items: [] }, 'items minimal berisi 1 barang'],
      ['items terlalu banyak', { idempotencyKey: 'k', items: tooMany }, 'items maksimal 100 barang'],
      [
        'nama kosong',
        { idempotencyKey: 'k', items: [{ name: '  ', price: 1_000 }] },
        'Nama barang wajib diisi',
      ],
      [
        'nama terlalu panjang',
        { idempotencyKey: 'k', items: [{ name: 'a'.repeat(151), price: 1_000 }] },
        'Nama barang maksimal 150 karakter',
      ],
      [
        'harga 0',
        { idempotencyKey: 'k', items: [{ name: 'Beras', price: 0 }] },
        'Harga harus lebih dari 0',
      ],
      [
        'harga desimal',
        { idempotencyKey: 'k', items: [{ name: 'Beras', price: 10.5 }] },
        'Harga wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'harga terlalu besar',
        { idempotencyKey: 'k', items: [{ name: 'Beras', price: 1_000_000_000_001 }] },
        'Harga terlalu besar',
      ],
      [
        'kategori salah',
        { idempotencyKey: 'k', items: [{ name: 'Beras', price: 1_000, kategori: 'hiburan' }] },
        'Kategori harus primer, sekunder, atau tersier',
      ],
      [
        'tanggal masa depan',
        { idempotencyKey: 'k', date: '2099-01-01', items: validItems },
        'Tanggal transaksi tidak boleh melebihi hari ini',
      ],
      [
        'tanggal tidak valid',
        { idempotencyKey: 'k', date: '2026-02-30', items: validItems },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      [
        'tanggal format salah',
        { idempotencyKey: 'k', date: '15-01-2025', items: validItems },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      [
        'field asing di item',
        { idempotencyKey: 'k', items: [{ name: 'Beras', price: 1_000, extra: 1 }] },
        'extra',
      ],
      ['field asing', { idempotencyKey: 'k', items: validItems, extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/receipts/save', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    // Tidak ada transaksi atau catatan simpan yang tercipta dari permintaan gagal.
    expect(await familyTxCount()).toBe(10);
    const saves = await s.ctx.dataSource.query(
      'SELECT COUNT(*)::int AS count FROM receipt_saves',
    );
    expect(saves[0].count).toBe(0);

    expectError(
      await call('post', '/receipts/save', {
        body: { idempotencyKey: 'k', items: validItems },
      }),
      401,
      'Token autentikasi wajib dikirim',
    );
  });
});

async function submitFeedback(
  session: Session,
  body: Record<string, unknown>,
): Promise<Record<string, any>> {
  return expectOk(
    await call('post', '/feedback', { token: session.token, body }),
    201,
  );
}

function expectFeedbackShape(
  data: Record<string, any>,
  expected: {
    session: Session;
    email: string;
    text: string;
    rating: number | null;
    label: 'positif' | 'netral' | 'negatif';
    labelText: string;
    score: number;
  },
): void {
  expect(data.id).toMatch(UUID_RE);
  expect(data).toMatchObject({
    authorId: expected.session.user.id,
    authorEmail: expected.email,
    text: expected.text,
    rating: expected.rating,
    sentiment: {
      label: expected.label,
      labelText: expected.labelText,
      score: expected.score,
    },
  });
  expect(data.createdAt).toBe(new Date(data.createdAt).toISOString());
  expect(Object.keys(data).sort()).toEqual([
    'authorEmail',
    'authorId',
    'createdAt',
    'id',
    'rating',
    'sentiment',
    'text',
  ]);
  expect(Object.keys(data.sentiment).sort()).toEqual([
    'label',
    'labelText',
    'score',
  ]);
}

async function seedThreeFeedbacks(): Promise<{
  positif: Record<string, any>;
  negatif: Record<string, any>;
  netral: Record<string, any>;
}> {
  const positif = await submitFeedback(s.ilyas, {
    text: 'Aplikasinya bagus dan sangat membantu.',
    rating: 5,
  });
  const negatif = await submitFeedback(s.siti, {
    text: 'Sering error dan membingungkan.',
    rating: 2,
  });
  const netral = await submitFeedback(s.andi, {
    text: 'Menurut saya biasa saja.',
  });
  return { positif, negatif, netral };
}

describe('Umpan Balik - pengguna', () => {
  it('semua peran dapat mengirim umpan balik; sentimen & rating tersimpan benar', async () => {
    const { positif, negatif, netral } = await seedThreeFeedbacks();
    expectFeedbackShape(positif, {
      session: s.ilyas,
      email: ILYAS_EMAIL,
      text: 'Aplikasinya bagus dan sangat membantu.',
      rating: 5,
      label: 'positif',
      labelText: 'Positif',
      score: 0.8,
    });
    expectFeedbackShape(negatif, {
      session: s.siti,
      email: SITI_EMAIL,
      text: 'Sering error dan membingungkan.',
      rating: 2,
      label: 'negatif',
      labelText: 'Negatif',
      score: 0.8,
    });
    expectFeedbackShape(netral, {
      session: s.andi,
      email: ANDI_EMAIL,
      text: 'Menurut saya biasa saja.',
      rating: null,
      label: 'netral',
      labelText: 'Netral',
      score: 0.5,
    });

    // Teks di-trim sebelum disimpan & dianalisis.
    const trimmed = await submitFeedback(s.ilyas, {
      text: '  Mantap, keren, cepat, dan praktis!  ',
      rating: 1,
    });
    expect(trimmed.text).toBe('Mantap, keren, cepat, dan praktis!');
    expect(trimmed.rating).toBe(1);
    expect(trimmed.sentiment).toEqual({
      label: 'positif',
      labelText: 'Positif',
      score: 0.95,
    });

    // Tanpa login ditolak.
    expectError(
      await call('post', '/feedback', { body: { text: 'Bagus' } }),
      401,
      'Token autentikasi wajib dikirim',
    );
  });

  it('GET /feedback/me hanya berisi umpan balik milik pengguna, terbaru lebih dulu', async () => {
    const empty = expectOk(
      await call('get', '/feedback/me', { token: s.ilyas.token }),
      200,
    );
    expect(empty).toEqual({ items: [], total: 0 });

    const first = await submitFeedback(s.ilyas, { text: 'Pertama bagus.' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await submitFeedback(s.ilyas, {
      text: 'Kedua sering lambat.',
      rating: 3,
    });
    await submitFeedback(s.siti, { text: 'Punya Siti.' });
    expect(first.sentiment).toEqual({
      label: 'positif',
      labelText: 'Positif',
      score: 0.7,
    });
    expect(second.sentiment).toEqual({
      label: 'negatif',
      labelText: 'Negatif',
      score: 0.7,
    });

    const mine = expectOk(
      await call('get', '/feedback/me', { token: s.ilyas.token }),
      200,
    );
    expect(mine.total).toBe(2);
    expect(mine.items.map((item: any) => item.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect(mine.items[0]).toEqual(second);
    expect(mine.items[1]).toEqual(first);

    const sitiMine = expectOk(
      await call('get', '/feedback/me', { token: s.siti.token }),
      200,
    );
    expect(sitiMine.total).toBe(1);
    expect(sitiMine.items[0].authorEmail).toBe(SITI_EMAIL);

    const andiMine = expectOk(
      await call('get', '/feedback/me', { token: s.andi.token }),
      200,
    );
    expect(andiMine).toEqual({ items: [], total: 0 });

    expectError(
      await call('get', '/feedback/me'),
      401,
      'Token autentikasi wajib dikirim',
    );
  });

  it('validasi umpan balik -> 400', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['teks kosong', { text: '   ' }, 'Umpan balik tidak boleh kosong'],
      ['teks tidak dikirim', {}, 'Umpan balik tidak boleh kosong'],
      ['teks bukan teks', { text: 123 }, 'Umpan balik tidak boleh kosong'],
      ['teks terlalu panjang', { text: 'a'.repeat(501) }, 'Umpan balik maksimal 500 karakter'],
      ['rating 0', { text: 'Bagus', rating: 0 }, 'Rating minimal 1'],
      ['rating 6', { text: 'Bagus', rating: 6 }, 'Rating maksimal 5'],
      ['rating negatif', { text: 'Bagus', rating: -1 }, 'Rating minimal 1'],
      ['rating desimal', { text: 'Bagus', rating: 4.5 }, 'Rating harus berupa bilangan bulat 1 sampai 5'],
      ['rating teks', { text: 'Bagus', rating: '5' }, 'Rating harus berupa bilangan bulat 1 sampai 5'],
      ['field asing', { text: 'Bagus', rating: 5, extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/feedback', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    // Teks tepat 500 karakter masih diterima; rating 1 dan 5 valid.
    const longText = await submitFeedback(s.ilyas, {
      text: 'a'.repeat(500),
      rating: 1,
    });
    expect(longText.text).toHaveLength(500);
    expect(longText.rating).toBe(1);
    const five = await submitFeedback(s.ilyas, { text: 'Bagus', rating: 5 });
    expect(five.rating).toBe(5);
    const mine = expectOk(
      await call('get', '/feedback/me', { token: s.ilyas.token }),
      200,
    );
    expect(mine.total).toBe(2);
  });
});

describe('Admin - umpan balik', () => {
  async function adminGet(path: string, key: string | null = ADMIN_KEY) {
    return call('get', path, {
      headers: key === null ? {} : { 'x-admin-key': key },
    });
  }

  it('guard admin: tanpa / salah x-admin-key -> 401; token JWT pengguna tidak cukup', async () => {
    await seedThreeFeedbacks();
    for (const path of [
      '/admin/feedback',
      '/admin/feedback/summary',
      '/admin/feedback/export.csv',
    ]) {
      expectError(await adminGet(path, null), 401, 'Admin key tidak valid', path);
      expectError(await adminGet(path, 'salah'), 401, 'Admin key tidak valid', path);
      expectError(await adminGet(path, ''), 401, 'Admin key tidak valid', path);
      // Header admin yang mirip tetapi tidak sama.
      expectError(
        await adminGet(path, `${ADMIN_KEY}x`),
        401,
        'Admin key tidak valid',
        path,
      );
      const withJwt = await call('get', path, { token: s.ilyas.token });
      expectError(withJwt, 401, 'Admin key tidak valid', `${path} (JWT)`);
    }
    // Key benar tetap berhasil.
    expectOk(await adminGet('/admin/feedback/summary'), 200);
  });

  it('ringkasan admin: kosong -> nol semua; setelah 3 umpan balik -> total, per sentimen, rata-rata rating', async () => {
    const empty = expectOk(await adminGet('/admin/feedback/summary'), 200);
    expect(empty).toEqual({
      total: 0,
      positif: 0,
      netral: 0,
      negatif: 0,
      unlabeled: 0,
      averageRating: null,
    });

    await seedThreeFeedbacks();
    const summary = expectOk(await adminGet('/admin/feedback/summary'), 200);
    expect(summary).toEqual({
      total: 3,
      positif: 1,
      netral: 1,
      negatif: 1,
      unlabeled: 0,
      averageRating: 3.5,
    });

    // Tanpa rating -> rata-rata tetap dari yang memberi rating (7 / 2).
    await submitFeedback(s.ilyas, { text: 'Tanpa rating.' });
    const after = expectOk(await adminGet('/admin/feedback/summary'), 200);
    expect(after).toEqual({
      total: 4,
      positif: 1,
      netral: 2,
      negatif: 1,
      unlabeled: 0,
      averageRating: 3.5,
    });

    // Umpan balik dengan label sentimen NULL dihitung sebagai unlabeled.
    await s.ctx.dataSource.query(
      `INSERT INTO feedbacks (author_id, author_email, text, rating, sentiment_label, sentiment_score)
       VALUES ($1, $2, 'Label menyusul', NULL, NULL, NULL)`,
      [s.ilyas.user.id, ILYAS_EMAIL],
    );
    const withUnlabeled = expectOk(
      await adminGet('/admin/feedback/summary'),
      200,
    );
    expect(withUnlabeled).toEqual({
      total: 5,
      positif: 1,
      netral: 2,
      negatif: 1,
      unlabeled: 1,
      averageRating: 3.5,
    });
  });

  it('daftar admin: terbaru lebih dulu, limit & offset, validasi query -> 400', async () => {
    const { positif, negatif, netral } = await seedThreeFeedbacks();
    const all = expectOk(await adminGet('/admin/feedback'), 200);
    expect(all.total).toBe(3);
    expect(all.limit).toBe(50);
    expect(all.offset).toBe(0);
    expect(all.items).toHaveLength(3);
    expect(all.items.map((item: any) => item.id)).toEqual([
      netral.id,
      negatif.id,
      positif.id,
    ]);
    expect(all.items[0]).toEqual(netral);
    expect(all.items[1]).toEqual(negatif);
    expect(all.items[2]).toEqual(positif);

    const paged = expectOk(
      await adminGet('/admin/feedback?limit=1&offset=1'),
      200,
    );
    expect(paged).toEqual({
      items: [negatif],
      total: 3,
      limit: 1,
      offset: 1,
    });
    const last = expectOk(
      await adminGet('/admin/feedback?limit=2&offset=1'),
      200,
    );
    expect(last.items).toEqual([negatif, positif]);
    expect(last.total).toBe(3);
    expect(last.limit).toBe(2);
    expect(last.offset).toBe(1);

    const beyond = expectOk(
      await adminGet('/admin/feedback?limit=2&offset=10'),
      200,
    );
    expect(beyond).toEqual({ items: [], total: 3, limit: 2, offset: 10 });

    const maxLimit = expectOk(
      await adminGet('/admin/feedback?limit=200'),
      200,
    );
    expect(maxLimit.limit).toBe(200);
    expect(maxLimit.items).toHaveLength(3);

    const invalid: Array<[string, string]> = [
      ['limit=0', 'limit minimal 1'],
      ['limit=201', 'limit maksimal 200'],
      ['limit=abc', 'limit harus berupa bilangan bulat'],
      ['limit=1.5', 'limit harus berupa bilangan bulat'],
      ['limit=-2', 'limit minimal 1'],
      ['offset=-1', 'offset tidak boleh negatif'],
      ['offset=abc', 'offset harus berupa bilangan bulat'],
      ['offset=1.5', 'offset harus berupa bilangan bulat'],
      ['foo=1', 'foo'],
    ];
    for (const [query, expected] of invalid) {
      const res = await adminGet(`/admin/feedback?${query}`);
      expectError(res, 400, expected, query);
    }
  });

  it('ekspor CSV: header, label bahasa Indonesia, skor 2 desimal, rating kosong, kutip & baris baru di-escape', async () => {
    const { positif, negatif, netral } = await seedThreeFeedbacks();
    // Teks berisi kutip ganda & baris baru; tanpa rating.
    const escaped = await submitFeedback(s.siti, {
      text: 'Aplikasi "keren"\nsering error',
    });
    expect(escaped.sentiment).toEqual({
      label: 'netral',
      labelText: 'Netral',
      score: 0.5,
    });

    const res = await adminGet('/admin/feedback/export.csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-type']).toContain('charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="feedback.csv"',
    );
    const lines = res.text.split('\n');
    expect(lines[0]).toBe('id,rating,label,score,teks');
    expect(lines).toHaveLength(5);

    const expectedLines = [
      `${positif.id},5,Positif,0.80,"Aplikasinya bagus dan sangat membantu."`,
      `${negatif.id},2,Negatif,0.80,"Sering error dan membingungkan."`,
      `${netral.id},,Netral,0.50,"Menurut saya biasa saja."`,
      `${escaped.id},,Netral,0.50,"Aplikasi ""keren"" sering error"`,
    ];
    expect(new Set(lines.slice(1))).toEqual(new Set(expectedLines));
    // Urutan ekspor: terlama lebih dulu (sesuai waktu dibuat).
    expect(lines[1]).toBe(expectedLines[0]);
    expect(lines[2]).toBe(expectedLines[1]);
    expect(lines[3]).toBe(expectedLines[2]);
    expect(lines[4]).toBe(expectedLines[3]);

    // Setelah ada umpan balik berlabel NULL, kolom label & skor kosong.
    await s.ctx.dataSource.query(
      `INSERT INTO feedbacks (author_id, author_email, text, rating, sentiment_label, sentiment_score)
       VALUES ($1, $2, 'Belum berlabel', NULL, NULL, NULL)`,
      [s.ilyas.user.id, ILYAS_EMAIL],
    );
    const second = await adminGet('/admin/feedback/export.csv');
    expect(second.status).toBe(200);
    const secondLines = second.text.split('\n');
    expect(secondLines).toHaveLength(6);
    expect(secondLines[5]).toMatch(
      /^[0-9a-f-]{36},,,,"Belum berlabel"$/,
    );

    // Pengguna terdaftar tanpa umpan balik tidak menambah baris.
    await registerUser('Tanpa Umpan Balik', 'tanpa.umpan@example.com');
    const third = await adminGet('/admin/feedback/export.csv');
    expect(third.text.split('\n')).toHaveLength(6);
  });
});
