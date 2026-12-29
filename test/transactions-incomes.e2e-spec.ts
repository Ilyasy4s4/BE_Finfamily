import { describe, expect, it } from 'vitest';
import { call, expectError, expectOk, registerUser } from './api-client.js';
import { useSeededSuite } from './suite.js';

const s = useSeededSuite();

const ILYAS_EMAIL = 'ilyas@gmail.com';
const SITI_EMAIL = 'siti.santoso@example.com';
const ANDI_EMAIL = 'gusti@gmail.com';
const MISSING_UUID = '00000000-0000-4000-8000-000000000000';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface TransactionView {
  id: string;
  familyId: string;
  name: string;
  amount: number;
  kategori: 'primer' | 'sekunder' | 'tersier';
  kategoriLabel: string;
  date: string;
  note: string;
  authorId: string;
  authorEmail: string;
  authorName: string;
  isPersonal: boolean;
  createdAt: string;
  updatedAt: string;
}

async function listTransactions(
  token: string,
  query = '',
): Promise<{
  items: TransactionView[];
  total: number;
  limit: number;
  offset: number;
}> {
  return expectOk(
    await call('get', `/transactions${query}`, { token }),
    200,
  );
}

async function findTransaction(
  token: string,
  name: string,
  query = '',
): Promise<TransactionView> {
  const list = await listTransactions(token, query);
  const found = list.items.find((tx) => tx.name === name);
  if (!found) throw new Error(`Transaksi "${name}" tidak ditemukan`);
  return found;
}

async function dashboardOf(token: string): Promise<Record<string, any>> {
  return expectOk(await call('get', '/dashboard', { token }), 200);
}

describe('Transaksi', () => {
  it('daftar transaksi keluarga default: 10 transaksi seed, terbaru di atas', async () => {
    const list = await listTransactions(s.ilyas.token);
    expect(list.total).toBe(10);
    expect(list.limit).toBe(100);
    expect(list.offset).toBe(0);
    expect(list.items).toHaveLength(10);
    expect(list.items.every((tx) => !tx.isPersonal)).toBe(true);
    expect(list.items[0]).toMatchObject({
      familyId: s.ilyas.user.familyId,
      name: 'Beras dan minyak',
      amount: 185_000,
      kategori: 'primer',
      kategoriLabel: 'Primer',
      date: s.today,
      note: '',
      authorEmail: SITI_EMAIL,
      authorName: 'Siti Santoso',
      isPersonal: false,
    });
    expect(list.items[0].id).toMatch(UUID_RE);
    expect(typeof list.items[0].createdAt).toBe('string');
    expect(list.items[1]).toMatchObject({
      name: 'Kopi kafe',
      amount: 48_000,
      kategori: 'sekunder',
      authorEmail: ILYAS_EMAIL,
    });
    expect(list.items[9]).toMatchObject({
      name: 'Bensin',
      amount: 400_000,
      kategori: 'primer',
    });

    const sitiList = await listTransactions(s.siti.token);
    expect(sitiList.total).toBe(10);
    expect(sitiList.items[0].id).toBe(list.items[0].id);
  });

  it('filter bulan: bulan berjalan berisi 10 transaksi, bulan lain kosong', async () => {
    expect((await listTransactions(s.ilyas.token, `?month=${s.month}`)).total).toBe(
      10,
    );
    const other = await listTransactions(s.ilyas.token, '?month=2025-01');
    expect(other).toEqual({ items: [], total: 0, limit: 100, offset: 0 });
  });

  it('validasi query daftar transaksi -> 400', async () => {
    const cases: Array<[string, string]> = [
      ['?month=2026-13', 'Bulan harus berformat YYYY-MM'],
      ['?month=desember', 'Bulan harus berformat YYYY-MM'],
      ['?kategori=kuarter', 'Kategori harus primer, sekunder, atau tersier'],
      ['?limit=201', 'limit maksimal 200'],
      ['?limit=0', 'limit minimal 1'],
      ['?limit=abc', 'limit harus berupa bilangan bulat'],
      ['?offset=-1', 'offset tidak boleh negatif'],
      ['?offset=1.5', 'offset harus berupa bilangan bulat'],
      ['?memberEmail=bukan-email', 'Email anggota tidak valid'],
      ['?bulan=2026-12', 'bulan'],
    ];
    for (const [query, expected] of cases) {
      const res = await call('get', `/transactions${query}`, {
        token: s.ilyas.token,
      });
      expectError(res, 400, expected, query);
    }
  });

  it('filter kategori & paging limit/offset', async () => {
    const primer = await listTransactions(s.ilyas.token, '?kategori=primer');
    expect(primer.total).toBe(5);
    expect(primer.items.every((tx) => tx.kategori === 'primer')).toBe(true);
    expect(primer.items.map((tx) => tx.name)).toEqual([
      'Beras dan minyak',
      'Token listrik',
      'Belanja bulanan',
      'Transportasi',
      'Bensin',
    ]);

    const sekunder = await listTransactions(s.ilyas.token, '?kategori=sekunder');
    expect(sekunder.total).toBe(4);
    expect(sekunder.items.every((tx) => tx.kategori === 'sekunder')).toBe(true);

    const tersier = await listTransactions(s.ilyas.token, '?kategori=tersier');
    expect(tersier.total).toBe(1);
    expect(tersier.items[0]).toMatchObject({ name: 'Parfum', amount: 400_000 });

    const full = await listTransactions(s.ilyas.token);
    const page = await listTransactions(s.ilyas.token, '?limit=3&offset=2');
    expect(page.limit).toBe(3);
    expect(page.offset).toBe(2);
    expect(page.total).toBe(10);
    expect(page.items.map((tx) => tx.id)).toEqual(
      full.items.slice(2, 5).map((tx) => tx.id),
    );

    const lastPage = await listTransactions(s.ilyas.token, '?limit=5&offset=8');
    expect(lastPage.items).toHaveLength(2);
    expect(lastPage.total).toBe(10);
  });

  it('filter memberEmail menampilkan transaksi pribadi Anak anggota keluarga', async () => {
    const andiTx = await listTransactions(
      s.ilyas.token,
      `?memberEmail=${ANDI_EMAIL}`,
    );
    expect(andiTx.total).toBe(4);
    expect(andiTx.items).toHaveLength(4);
    expect(andiTx.items.every((tx) => tx.isPersonal)).toBe(true);
    expect(andiTx.items.every((tx) => tx.authorEmail === ANDI_EMAIL)).toBe(true);
    expect(andiTx.items.map((tx) => tx.name)).toEqual([
      'Makan siang',
      'Boba',
      'Buku kuliah',
      'Transport kampus',
    ]);

    // Email tidak peka huruf besar/kecil.
    const upper = await listTransactions(
      s.siti.token,
      '?memberEmail=GUSTI@Gmail.com',
    );
    expect(upper.total).toBe(4);

    // Anggota yang bukan Anak (tidak punya transaksi pribadi) -> daftar kosong 200.
    const nonChild = await listTransactions(
      s.ilyas.token,
      `?memberEmail=${ILYAS_EMAIL}`,
    );
    expect(nonChild.total).toBe(0);
    expect(nonChild.items).toEqual([]);

    expectError(
      await call('get', '/transactions?memberEmail=tidakada@example.com', {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
  });

  it('Anak hanya melihat transaksi pribadinya sendiri', async () => {
    const list = await listTransactions(s.andi.token, `?month=${s.month}`);
    expect(list.total).toBe(4);
    expect(list.items).toHaveLength(4);
    expect(list.items.every((tx) => tx.isPersonal)).toBe(true);
    expect(list.items.every((tx) => tx.authorEmail === ANDI_EMAIL)).toBe(true);
    expect(list.items.every((tx) => tx.authorId === s.andi.user.id)).toBe(true);

    // Filter email sendiri diperbolehkan.
    const own = await listTransactions(
      s.andi.token,
      `?memberEmail=${ANDI_EMAIL}`,
    );
    expect(own.total).toBe(4);

    // Filter email anggota lain ditolak.
    expectError(
      await call('get', `/transactions?memberEmail=${ILYAS_EMAIL}`, {
        token: s.andi.token,
      }),
      403,
      'Anak hanya dapat melihat transaksi pribadinya sendiri',
    );

    const primer = await listTransactions(s.andi.token, '?kategori=primer');
    expect(primer.total).toBe(3);
    expect(primer.items.map((tx) => tx.name)).toEqual([
      'Makan siang',
      'Buku kuliah',
      'Transport kampus',
    ]);

    // Transaksi keluarga (non-pribadi) tidak pernah terlihat oleh Anak.
    const otherMonth = await listTransactions(s.andi.token, '?month=2025-01');
    expect(otherMonth.total).toBe(0);
  });

  it('Kepala Keluarga mencatat transaksi keluarga dengan field lengkap', async () => {
    const res = await call('post', '/transactions', {
      token: s.ilyas.token,
      body: {
        name: '  Parkir motor  ',
        amount: 5000,
        kategori: 'primer',
        date: '2025-01-15',
        note: '  catatan parkir  ',
      },
    });
    const tx = expectOk(res, 201);
    expect(tx).toMatchObject({
      familyId: s.ilyas.user.familyId,
      name: 'Parkir motor',
      amount: 5000,
      kategori: 'primer',
      kategoriLabel: 'Primer',
      date: '2025-01-15',
      note: 'catatan parkir',
      authorId: s.ilyas.user.id,
      authorEmail: ILYAS_EMAIL,
      authorName: 'Ilyas',
      isPersonal: false,
    });
    expect(tx.id).toMatch(UUID_RE);
    expect(typeof tx.createdAt).toBe('string');
    expect(typeof tx.updatedAt).toBe('string');

    const jan = await listTransactions(s.ilyas.token, '?month=2025-01');
    expect(jan.total).toBe(1);
    expect(jan.items[0].id).toBe(tx.id);

    // Tidak memengaruhi angka bulan berjalan.
    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.usage.used).toBe(1_050_000);
    expect(dashboard.totals.total).toBe(3_450_000);
  });

  it('Pasangan mencatat transaksi keluarga; kategori kosong diusulkan otomatis dari nama barang', async () => {
    const kopi = expectOk(
      await call('post', '/transactions', {
        token: s.siti.token,
        body: { name: 'Kopi susu', amount: 20_000 },
      }),
      201,
    );
    expect(kopi).toMatchObject({
      name: 'Kopi susu',
      amount: 20_000,
      kategori: 'sekunder',
      kategoriLabel: 'Sekunder',
      date: s.today,
      note: '',
      authorEmail: SITI_EMAIL,
      authorName: 'Siti Santoso',
      isPersonal: false,
    });

    const beras = expectOk(
      await call('post', '/transactions', {
        token: s.ilyas.token,
        body: { name: 'Beras 5 kg', amount: 70_000 },
      }),
      201,
    );
    expect(beras).toMatchObject({ kategori: 'primer', kategoriLabel: 'Primer' });

    const parfum = expectOk(
      await call('post', '/transactions', {
        token: s.siti.token,
        body: { name: 'Parfum mewah', amount: 300_000 },
      }),
      201,
    );
    expect(parfum).toMatchObject({ kategori: 'tersier', kategoriLabel: 'Tersier' });

    // Batas belanja hanya terpakai oleh Sekunder + Tersier.
    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.totals).toEqual({
      primer: 2_470_000,
      sekunder: 670_000,
      tersier: 700_000,
      total: 3_840_000,
      used: 1_370_000,
    });
    expect(dashboard.usage).toMatchObject({
      used: 1_370_000,
      limit: 1_500_000,
      percent: 91,
      remaining: 130_000,
      status: 'merah',
      statusLabel: 'Merah 90%',
    });
    expect(dashboard.remaining).toBe(130_000);
  });

  it('Anak mencatat transaksi -> otomatis pribadi, mengurangi jatah, tidak mengubah keuangan keluarga', async () => {
    const tx = expectOk(
      await call('post', '/transactions', {
        token: s.andi.token,
        body: { name: 'Jajan es krim', amount: 15_000, kategori: 'sekunder' },
      }),
      201,
    );
    expect(tx).toMatchObject({
      name: 'Jajan es krim',
      amount: 15_000,
      kategori: 'sekunder',
      kategoriLabel: 'Sekunder',
      date: s.today,
      authorId: s.andi.user.id,
      authorEmail: ANDI_EMAIL,
      authorName: 'Andi Santoso',
      isPersonal: true,
    });

    const child1 = expectOk(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      200,
    );
    expect(child1).toMatchObject({
      used: 465_000,
      remaining: 535_000,
      needs: 422_000,
      wants: 43_000,
    });
    expect(child1.totals).toEqual({
      primer: 422_000,
      sekunder: 43_000,
      tersier: 0,
      total: 465_000,
      used: 43_000,
    });
    expect(child1.usage).toMatchObject({ percent: 47, status: 'aman' });
    expect(child1.insight).toMatchObject({ level: 'aman', percent: 9 });

    // Tanpa kategori: diusulkan otomatis (Beras -> primer) dan tetap pribadi.
    const beras = expectOk(
      await call('post', '/transactions', {
        token: s.andi.token,
        body: { name: 'Beras', amount: 10_000 },
      }),
      201,
    );
    expect(beras).toMatchObject({
      kategori: 'primer',
      isPersonal: true,
      authorEmail: ANDI_EMAIL,
    });

    const child2 = expectOk(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      200,
    );
    expect(child2).toMatchObject({
      used: 475_000,
      remaining: 525_000,
      needs: 432_000,
      wants: 43_000,
    });

    const andiList = await listTransactions(s.andi.token);
    expect(andiList.total).toBe(6);

    // Keuangan keluarga tidak terpengaruh transaksi pribadi Anak.
    const family = await dashboardOf(s.ilyas.token);
    expect(family.usage.used).toBe(1_050_000);
    expect(family.totals.total).toBe(3_450_000);
    const familyList = await listTransactions(s.ilyas.token);
    expect(familyList.total).toBe(10);
    const summary = expectOk(
      await call('get', '/analysis/summary', { token: s.ilyas.token }),
      200,
    );
    expect(summary.totals.total).toBe(3_450_000);
  });

  it('validasi transaksi baru -> 400', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['harga 0', { name: 'X', amount: 0 }, 'Harga harus lebih dari 0'],
      ['harga negatif', { name: 'X', amount: -5 }, 'Harga harus lebih dari 0'],
      ['harga desimal', { name: 'X', amount: 1.5 }, 'bilangan bulat'],
      [
        'harga berupa teks',
        { name: 'X', amount: '5000' },
        'Harga wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'harga tidak dikirim',
        { name: 'X' },
        'Harga wajib diisi dan harus berupa bilangan bulat',
      ],
      ['nama tidak dikirim', { amount: 5000 }, 'Nama barang wajib diisi'],
      ['nama hanya spasi', { name: '   ', amount: 5000 }, 'Nama barang wajib diisi'],
      [
        'kategori tidak dikenal',
        { name: 'X', amount: 5000, kategori: 'kuarter' },
        'Kategori harus primer, sekunder, atau tersier',
      ],
      [
        'tanggal masa depan',
        { name: 'X', amount: 5000, date: '2099-01-01' },
        'Tanggal transaksi tidak boleh melebihi hari ini',
      ],
      [
        'tanggal tidak ada di kalender',
        { name: 'X', amount: 5000, date: '2026-02-30' },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      [
        'format tanggal salah',
        { name: 'X', amount: 5000, date: '23-12-2026' },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      [
        'harga terlalu besar',
        { name: 'X', amount: 1_000_000_000_001 },
        'Harga terlalu besar',
      ],
      [
        'catatan terlalu panjang',
        { name: 'X', amount: 5000, note: 'a'.repeat(501) },
        'Catatan maksimal 500 karakter',
      ],
      [
        'nama terlalu panjang',
        { name: 'a'.repeat(151), amount: 5000 },
        'Nama barang maksimal 150 karakter',
      ],
      [
        'field asing',
        { name: 'X', amount: 5000, extra: 1 },
        'extra',
      ],
      [
        'isPersonal tidak boleh diisi klien',
        { name: 'X', amount: 5000, isPersonal: true },
        'isPersonal',
      ],
    ];

    for (const [label, body, expected] of cases) {
      const res = await call('post', '/transactions', {
        token: s.siti.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    // Tidak ada transaksi yang tersimpan dari permintaan tidak valid.
    const list = await listTransactions(s.ilyas.token);
    expect(list.total).toBe(10);
  });

  it('detail transaksi: aturan akses per peran & keluarga', async () => {
    const familyTx = await findTransaction(s.ilyas.token, 'Bensin');
    const andiTx = await findTransaction(
      s.ilyas.token,
      'Boba',
      `?memberEmail=${ANDI_EMAIL}`,
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');

    // Kepala Keluarga & Pasangan boleh melihat transaksi keluarga maupun pribadi Anak.
    for (const session of [s.ilyas, s.siti]) {
      const viewedFamily = expectOk(
        await call('get', `/transactions/${familyTx.id}`, { token: session.token }),
        200,
      );
      expect(viewedFamily.id).toBe(familyTx.id);
      const viewedPersonal = expectOk(
        await call('get', `/transactions/${andiTx.id}`, { token: session.token }),
        200,
      );
      expect(viewedPersonal).toMatchObject({
        id: andiTx.id,
        name: 'Boba',
        amount: 28_000,
        isPersonal: true,
        authorEmail: ANDI_EMAIL,
      });
    }

    // Anak boleh melihat transaksi pribadinya, tetapi bukan transaksi keluarga.
    const own = expectOk(
      await call('get', `/transactions/${andiTx.id}`, { token: s.andi.token }),
      200,
    );
    expect(own.id).toBe(andiTx.id);
    expectError(
      await call('get', `/transactions/${familyTx.id}`, { token: s.andi.token }),
      403,
      'Anak hanya dapat melihat transaksi pribadinya sendiri',
    );

    // Pengguna dari keluarga lain tidak menemukan transaksi keluarga Ilyas.
    expectError(
      await call('get', `/transactions/${familyTx.id}`, {
        token: outsider.token,
      }),
      404,
      'Transaksi tidak ditemukan',
    );

    // id bukan UUID & UUID yang tidak ada -> 404.
    expectError(
      await call('get', '/transactions/bukan-uuid', { token: s.ilyas.token }),
      404,
      'id tidak ditemukan',
    );
    expectError(
      await call('get', `/transactions/${MISSING_UUID}`, { token: s.ilyas.token }),
      404,
      'Transaksi tidak ditemukan',
    );
  });

  it('Kepala Keluarga & Pasangan dapat mengubah transaksi keluarga', async () => {
    const kopi = await findTransaction(s.ilyas.token, 'Kopi kafe');
    expect(kopi).toMatchObject({
      amount: 48_000,
      kategori: 'sekunder',
      authorEmail: ILYAS_EMAIL,
    });
    expect(kopi.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Kepala Keluarga mengubah nominal.
    const byIlyas = expectOk(
      await call('patch', `/transactions/${kopi.id}`, {
        token: s.ilyas.token,
        body: { amount: 52_000 },
      }),
      200,
    );
    expect(byIlyas).toMatchObject({
      id: kopi.id,
      name: 'Kopi kafe',
      amount: 52_000,
      kategori: 'sekunder',
      date: kopi.date,
      note: '',
      authorEmail: ILYAS_EMAIL,
    });
    expect(new Date(byIlyas.updatedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(byIlyas.createdAt).getTime(),
    );

    // Pasangan mengubah nama, kategori, tanggal (ke bulan lain), dan catatan.
    const bySiti = expectOk(
      await call('patch', `/transactions/${kopi.id}`, {
        token: s.siti.token,
        body: {
          name: '  Kopi kafe susu  ',
          kategori: 'tersier',
          date: '2025-02-01',
          note: '  catatan  ',
        },
      }),
      200,
    );
    expect(bySiti).toMatchObject({
      id: kopi.id,
      name: 'Kopi kafe susu',
      amount: 52_000,
      kategori: 'tersier',
      kategoriLabel: 'Tersier',
      date: '2025-02-01',
      note: 'catatan',
    });

    // Transaksi pindah ke Februari 2025: angka bulan berjalan berkurang.
    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.totals).toEqual({
      primer: 2_400_000,
      sekunder: 602_000,
      tersier: 400_000,
      total: 3_402_000,
      used: 1_002_000,
    });
    expect(dashboard.usage).toMatchObject({
      used: 1_002_000,
      percent: 67,
      remaining: 498_000,
      status: 'aman',
    });
    const feb = await listTransactions(s.ilyas.token, '?month=2025-02');
    expect(feb.total).toBe(1);
    expect(feb.items[0]).toMatchObject({
      id: kopi.id,
      date: '2025-02-01',
      kategori: 'tersier',
    });

    // Body kosong valid: tidak ada perubahan.
    const unchanged = expectOk(
      await call('patch', `/transactions/${kopi.id}`, {
        token: s.ilyas.token,
        body: {},
      }),
      200,
    );
    expect(unchanged).toMatchObject({
      name: 'Kopi kafe susu',
      amount: 52_000,
      kategori: 'tersier',
      date: '2025-02-01',
      note: 'catatan',
    });
  });

  it('validasi ubah transaksi -> 400', async () => {
    const kopi = await findTransaction(s.ilyas.token, 'Kopi kafe');
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['nominal 0', { amount: 0 }, 'Harga harus lebih dari 0'],
      ['nominal negatif', { amount: -1 }, 'Harga harus lebih dari 0'],
      ['nominal desimal', { amount: 2.5 }, 'bilangan bulat'],
      ['nama kosong', { name: '   ' }, 'Nama barang wajib diisi'],
      [
        'kategori salah',
        { kategori: 'lain' },
        'Kategori harus primer, sekunder, atau tersier',
      ],
      [
        'tanggal masa depan',
        { date: '2099-01-01' },
        'Tanggal transaksi tidak boleh melebihi hari ini',
      ],
      [
        'tanggal tidak valid',
        { date: '2026-02-30' },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      ['catatan panjang', { note: 'a'.repeat(501) }, 'Catatan maksimal 500 karakter'],
      ['field asing', { extra: true }, 'extra'],
      ['isPersonal', { isPersonal: false }, 'isPersonal'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('patch', `/transactions/${kopi.id}`, {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    // Data tidak berubah setelah semua permintaan tidak valid.
    const current = expectOk(
      await call('get', `/transactions/${kopi.id}`, { token: s.ilyas.token }),
      200,
    );
    expect(current).toMatchObject({
      name: 'Kopi kafe',
      amount: 48_000,
      kategori: 'sekunder',
      date: kopi.date,
    });
  });

  it('Anak hanya dapat mengubah & menghapus transaksi pribadinya sendiri', async () => {
    const boba = await findTransaction(s.andi.token, 'Boba');
    const bensin = await findTransaction(s.ilyas.token, 'Bensin');

    // Mengubah transaksi keluarga -> 403.
    expectError(
      await call('patch', `/transactions/${bensin.id}`, {
        token: s.andi.token,
        body: { amount: 1_000 },
      }),
      403,
      'Anak hanya dapat mengubah transaksi pribadinya sendiri',
    );
    expectError(
      await call('delete', `/transactions/${bensin.id}`, { token: s.andi.token }),
      403,
      'Anak hanya dapat mengubah transaksi pribadinya sendiri',
    );

    // Mengubah transaksi pribadi sendiri -> boleh.
    const updated = expectOk(
      await call('patch', `/transactions/${boba.id}`, {
        token: s.andi.token,
        body: { amount: 30_000, note: '  Boba taro  ' },
      }),
      200,
    );
    expect(updated).toMatchObject({
      id: boba.id,
      name: 'Boba',
      amount: 30_000,
      kategori: 'sekunder',
      note: 'Boba taro',
      isPersonal: true,
    });

    // Tanggal masa depan tetap ditolak.
    expectError(
      await call('patch', `/transactions/${boba.id}`, {
        token: s.andi.token,
        body: { date: '2099-01-01' },
      }),
      400,
      'Tanggal transaksi tidak boleh melebihi hari ini',
    );

    // Menghapus transaksi pribadi sendiri -> boleh, jatah kembali.
    expect(
      expectOk(
        await call('delete', `/transactions/${boba.id}`, { token: s.andi.token }),
        200,
      ),
    ).toBeNull();
    expectError(
      await call('get', `/transactions/${boba.id}`, { token: s.andi.token }),
      404,
      'Transaksi tidak ditemukan',
    );

    const child = expectOk(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      200,
    );
    expect(child).toMatchObject({
      used: 422_000,
      remaining: 578_000,
      needs: 422_000,
      wants: 0,
    });
    expect(child.totals).toEqual({
      primer: 422_000,
      sekunder: 0,
      tersier: 0,
      total: 422_000,
      used: 0,
    });
    expect(child.insight).toMatchObject({ level: 'aman', percent: 0 });
    expect((await listTransactions(s.ilyas.token)).total).toBe(10);
  });

  it('transaksi pribadi Anak tidak dapat diubah/dihapus oleh anggota lain', async () => {
    const boba = await findTransaction(
      s.ilyas.token,
      'Boba',
      `?memberEmail=${ANDI_EMAIL}`,
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');

    for (const session of [s.ilyas, s.siti]) {
      expectError(
        await call('patch', `/transactions/${boba.id}`, {
          token: session.token,
          body: { amount: 1_000 },
        }),
        403,
        'Transaksi pribadi hanya dapat diubah oleh pencatatnya',
      );
      expectError(
        await call('delete', `/transactions/${boba.id}`, {
          token: session.token,
        }),
        403,
        'Transaksi pribadi hanya dapat diubah oleh pencatatnya',
      );
    }

    expectError(
      await call('patch', `/transactions/${boba.id}`, {
        token: outsider.token,
        body: { amount: 1_000 },
      }),
      404,
      'Transaksi tidak ditemukan',
    );
    expectError(
      await call('delete', `/transactions/${boba.id}`, { token: outsider.token }),
      404,
      'Transaksi tidak ditemukan',
    );
    expectError(
      await call('patch', `/transactions/${MISSING_UUID}`, {
        token: s.ilyas.token,
        body: { amount: 1_000 },
      }),
      404,
      'Transaksi tidak ditemukan',
    );
    expectError(
      await call('patch', '/transactions/bukan-uuid', {
        token: s.ilyas.token,
        body: { amount: 1_000 },
      }),
      404,
      'id tidak ditemukan',
    );

    // Transaksi pribadi tetap utuh.
    const still = expectOk(
      await call('get', `/transactions/${boba.id}`, { token: s.andi.token }),
      200,
    );
    expect(still).toMatchObject({ name: 'Boba', amount: 28_000, isPersonal: true });
  });

  it('Kepala Keluarga & Pasangan dapat menghapus transaksi keluarga', async () => {
    const bensin = await findTransaction(s.ilyas.token, 'Bensin');
    const parfum = await findTransaction(s.ilyas.token, 'Parfum');

    // Hapus transaksi Primer: total turun, pemakaian batas belanja tetap.
    expect(
      expectOk(
        await call('delete', `/transactions/${bensin.id}`, {
          token: s.ilyas.token,
        }),
        200,
      ),
    ).toBeNull();
    expectError(
      await call('get', `/transactions/${bensin.id}`, { token: s.ilyas.token }),
      404,
      'Transaksi tidak ditemukan',
    );
    const afterPrimer = await dashboardOf(s.ilyas.token);
    expect(afterPrimer.totals).toEqual({
      primer: 2_000_000,
      sekunder: 650_000,
      tersier: 400_000,
      total: 3_050_000,
      used: 1_050_000,
    });
    expect(afterPrimer.usage.used).toBe(1_050_000);

    // Pasangan menghapus transaksi Tersier: pemakaian batas belanja turun.
    expect(
      expectOk(
        await call('delete', `/transactions/${parfum.id}`, {
          token: s.siti.token,
        }),
        200,
      ),
    ).toBeNull();
    const afterTersier = await dashboardOf(s.ilyas.token);
    expect(afterTersier.totals).toEqual({
      primer: 2_000_000,
      sekunder: 650_000,
      tersier: 0,
      total: 2_650_000,
      used: 650_000,
    });
    expect(afterTersier.usage).toMatchObject({
      used: 650_000,
      limit: 1_500_000,
      percent: 43,
      remaining: 850_000,
      status: 'aman',
    });
    expect(afterTersier.remaining).toBe(850_000);
    expect((await listTransactions(s.ilyas.token)).total).toBe(8);

    expectError(
      await call('delete', `/transactions/${parfum.id}`, {
        token: s.siti.token,
      }),
      404,
      'Transaksi tidak ditemukan',
    );
    expectError(
      await call('delete', '/transactions/bukan-uuid', { token: s.ilyas.token }),
      404,
      'id tidak ditemukan',
    );
  });
});

interface IncomeView {
  id: string;
  familyId: string;
  amount: number;
  source: string;
  sourceLabel: string;
  date: string;
  note: string;
  spendingAllocation: number;
  surplus: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

async function listIncomes(
  token: string,
  query = '',
): Promise<{
  month: string | null;
  items: IncomeView[];
  total: number;
  totalAmount: number;
  totalSpendingAllocation: number;
}> {
  return expectOk(await call('get', `/incomes${query}`, { token }), 200);
}

describe('Pemasukan Tambahan', () => {
  it('daftar pemasukan awal kosong', async () => {
    expect(await listIncomes(s.ilyas.token)).toEqual({
      month: null,
      items: [],
      total: 0,
      totalAmount: 0,
      totalSpendingAllocation: 0,
    });
    expect(await listIncomes(s.siti.token)).toEqual({
      month: null,
      items: [],
      total: 0,
      totalAmount: 0,
      totalSpendingAllocation: 0,
    });
  });

  it('Anak tidak boleh mengakses pemasukan tambahan -> 403', async () => {
    expectError(
      await call('get', '/incomes', { token: s.andi.token }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.',
    );
    expectError(
      await call('post', '/incomes', {
        token: s.andi.token,
        body: { amount: 100_000, source: 'bonus' },
      }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.',
    );
    expectError(
      await call('get', `/incomes/${MISSING_UUID}`, { token: s.andi.token }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.',
    );
  });

  it('Pasangan mencatat pemasukan; porsi belanja menambah batas belanja di Beranda', async () => {
    const income = expectOk(
      await call('post', '/incomes', {
        token: s.siti.token,
        body: {
          amount: 500_000,
          source: 'freelance',
          spendingAllocation: 200_000,
          note: '  Proyek desain  ',
        },
      }),
      201,
    );
    expect(income).toMatchObject({
      familyId: s.ilyas.user.familyId,
      amount: 500_000,
      source: 'freelance',
      sourceLabel: 'Freelance',
      date: s.today,
      note: 'Proyek desain',
      spendingAllocation: 200_000,
      surplus: 300_000,
      createdById: s.siti.user.id,
    });
    expect(income.id).toMatch(UUID_RE);
    expect(typeof income.createdAt).toBe('string');
    expect(typeof income.updatedAt).toBe('string');

    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.budget).toEqual({
      baseSisa: 2_500_000,
      extra: 200_000,
      planAllocation: 1_000_000,
      beforePlan: 2_700_000,
      unallocated: 1_700_000,
      overAllocated: false,
      limit: 1_700_000,
    });
    expect(dashboard.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_700_000,
      percent: 62,
      remaining: 650_000,
      status: 'aman',
      statusLabel: 'Aman',
    });
    expect(dashboard.remaining).toBe(650_000);

    // Analisis keluarga membaca sumber perhitungan yang sama.
    const summary = expectOk(
      await call('get', '/analysis/summary', { token: s.siti.token }),
      200,
    );
    expect(summary.budget.limit).toBe(1_700_000);
    expect(summary.usage.remaining).toBe(650_000);

    const sitiView = expectOk(
      await call('get', '/dashboard', { token: s.siti.token }),
      200,
    );
    expect(sitiView.budget.extra).toBe(200_000);
    expect(sitiView.budget.limit).toBe(1_700_000);
  });

  it('tanpa porsi belanja, seluruh pemasukan menambah batas belanja; porsi 0 berarti surplus', async () => {
    const income = expectOk(
      await call('post', '/incomes', {
        token: s.ilyas.token,
        body: { amount: 100_000, source: 'bonus' },
      }),
      201,
    );
    expect(income).toMatchObject({
      amount: 100_000,
      source: 'bonus',
      sourceLabel: 'Bonus',
      date: s.today,
      note: '',
      spendingAllocation: 100_000,
      surplus: 0,
      createdById: s.ilyas.user.id,
    });

    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.budget.extra).toBe(100_000);
    expect(dashboard.budget.limit).toBe(1_600_000);
    expect(dashboard.usage.remaining).toBe(550_000);

    // Porsi 0 eksplisit: seluruhnya dianggap surplus, tidak menambah batas.
    const saved = expectOk(
      await call('post', '/incomes', {
        token: s.ilyas.token,
        body: {
          amount: 100_000,
          source: 'beasiswa',
          spendingAllocation: 0,
        },
      }),
      201,
    );
    expect(saved).toMatchObject({
      sourceLabel: 'Beasiswa',
      spendingAllocation: 0,
      surplus: 100_000,
    });
    const after = await dashboardOf(s.ilyas.token);
    expect(after.budget.extra).toBe(100_000);
    expect(after.budget.limit).toBe(1_600_000);
  });

  it('beberapa pemasukan dijumlahkan; menghapus satu mengurangi batas belanja', async () => {
    const first = expectOk(
      await call('post', '/incomes', {
        token: s.siti.token,
        body: { amount: 300_000, source: 'freelance', spendingAllocation: 200_000 },
      }),
      201,
    );
    const second = expectOk(
      await call('post', '/incomes', {
        token: s.ilyas.token,
        body: { amount: 400_000, source: 'lainnya', spendingAllocation: 300_000 },
      }),
      201,
    );
    expect(second.sourceLabel).toBe('Lainnya');

    const both = await dashboardOf(s.ilyas.token);
    expect(both.budget).toMatchObject({
      extra: 500_000,
      beforePlan: 3_000_000,
      planAllocation: 1_000_000,
      unallocated: 2_000_000,
      limit: 2_000_000,
    });
    expect(both.usage).toMatchObject({
      used: 1_050_000,
      limit: 2_000_000,
      percent: 53,
      remaining: 950_000,
      status: 'aman',
    });

    const list = await listIncomes(s.ilyas.token);
    expect(list.month).toBeNull();
    expect(list.total).toBe(2);
    expect(list.totalAmount).toBe(700_000);
    expect(list.totalSpendingAllocation).toBe(500_000);

    // Hapus pemasukan pertama (porsi 200.000).
    expect(
      expectOk(
        await call('delete', `/incomes/${first.id}`, { token: s.siti.token }),
        200,
      ),
    ).toBeNull();
    const afterDelete = await dashboardOf(s.ilyas.token);
    expect(afterDelete.budget.extra).toBe(300_000);
    expect(afterDelete.budget.limit).toBe(1_800_000);
    expect(afterDelete.budget.beforePlan).toBe(2_800_000);

    expect(
      expectOk(
        await call('delete', `/incomes/${second.id}`, { token: s.ilyas.token }),
        200,
      ),
    ).toBeNull();
    const restored = await dashboardOf(s.ilyas.token);
    expect(restored.budget.extra).toBe(0);
    expect(restored.budget.limit).toBe(1_500_000);
    expect(restored.usage.used).toBe(1_050_000);
  });

  it('filter bulan & pemasukan bertanggal bulan lain tidak menambah batas belanja bulan berjalan', async () => {
    const past = expectOk(
      await call('post', '/incomes', {
        token: s.ilyas.token,
        body: {
          amount: 750_000,
          source: 'gaji',
          date: '2025-02-10',
          spendingAllocation: 500_000,
        },
      }),
      201,
    );
    expect(past).toMatchObject({
      date: '2025-02-10',
      sourceLabel: 'Gaji',
      spendingAllocation: 500_000,
      surplus: 250_000,
    });

    // Tidak menambah batas belanja bulan berjalan.
    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.budget.extra).toBe(0);
    expect(dashboard.budget.limit).toBe(1_500_000);

    const feb = await listIncomes(s.ilyas.token, '?month=2025-02');
    expect(feb.month).toBe('2025-02');
    expect(feb.total).toBe(1);
    expect(feb.totalAmount).toBe(750_000);
    expect(feb.totalSpendingAllocation).toBe(500_000);
    expect(feb.items[0].id).toBe(past.id);

    const current = await listIncomes(s.ilyas.token, `?month=${s.month}`);
    expect(current.month).toBe(s.month);
    expect(current.total).toBe(0);
    expect(current.items).toEqual([]);

    expectError(
      await call('get', '/incomes?month=2026-13', { token: s.ilyas.token }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
    expectError(
      await call('get', '/incomes?tahun=2026', { token: s.ilyas.token }),
      400,
      'tahun',
    );
  });

  it('detail pemasukan: ditemukan, tidak ada, dan id tidak valid', async () => {
    const created = expectOk(
      await call('post', '/incomes', {
        token: s.siti.token,
        body: { amount: 250_000, source: 'freelance', note: 'Sampingan' },
      }),
      201,
    );
    for (const session of [s.ilyas, s.siti]) {
      const detail = expectOk(
        await call('get', `/incomes/${created.id}`, { token: session.token }),
        200,
      );
      expect(detail).toMatchObject({
        id: created.id,
        amount: 250_000,
        source: 'freelance',
        note: 'Sampingan',
        spendingAllocation: 250_000,
        surplus: 0,
      });
    }
    expectError(
      await call('get', `/incomes/${MISSING_UUID}`, { token: s.ilyas.token }),
      404,
      'Pemasukan tidak ditemukan',
    );
    expectError(
      await call('get', '/incomes/bukan-uuid', { token: s.ilyas.token }),
      404,
      'id tidak ditemukan',
    );
    expectError(
      await call('get', `/incomes/${created.id}`, {
        token: (await registerUser('Orang Luar', 'orang.luar@example.com')).token,
      }),
      404,
      'Pemasukan tidak ditemukan',
    );
  });

  it('validasi pemasukan baru -> 400', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['nominal 0', { amount: 0, source: 'bonus' }, 'Nominal harus lebih dari 0'],
      [
        'nominal negatif',
        { amount: -100, source: 'bonus' },
        'Nominal harus lebih dari 0',
      ],
      [
        'nominal desimal',
        { amount: 1.5, source: 'bonus' },
        'Nominal wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'nominal berupa teks',
        { amount: '500000', source: 'bonus' },
        'Nominal wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'nominal tidak dikirim',
        { source: 'bonus' },
        'Nominal wajib diisi dan harus berupa bilangan bulat',
      ],
      [
        'sumber tidak dikirim',
        { amount: 100_000 },
        'Sumber pemasukan harus gaji, freelance, bonus, beasiswa, atau lainnya',
      ],
      [
        'sumber tidak dikenal',
        { amount: 100_000, source: 'undian' },
        'Sumber pemasukan harus gaji, freelance, bonus, beasiswa, atau lainnya',
      ],
      [
        'tanggal masa depan',
        { amount: 100_000, source: 'bonus', date: '2099-01-01' },
        'Tanggal pemasukan tidak boleh melebihi hari ini',
      ],
      [
        'tanggal tidak valid',
        { amount: 100_000, source: 'bonus', date: '2026-02-30' },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      [
        'alokasi negatif',
        { amount: 100_000, source: 'bonus', spendingAllocation: -1 },
        'Alokasi belanja tidak boleh negatif',
      ],
      [
        'alokasi melebihi nominal',
        { amount: 100_000, source: 'bonus', spendingAllocation: 150_000 },
        'Alokasi belanja tidak boleh melebihi nominal pemasukan',
      ],
      [
        'alokasi desimal',
        { amount: 100_000, source: 'bonus', spendingAllocation: 100_000.5 },
        'Alokasi belanja harus berupa bilangan bulat',
      ],
      [
        'catatan terlalu panjang',
        { amount: 100_000, source: 'bonus', note: 'a'.repeat(301) },
        'Catatan maksimal 300 karakter',
      ],
      [
        'nominal terlalu besar',
        { amount: 1_000_000_000_001, source: 'bonus' },
        'Nominal terlalu besar',
      ],
      ['field asing', { amount: 100_000, source: 'bonus', extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/incomes', {
        token: s.siti.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    expect((await listIncomes(s.ilyas.token)).total).toBe(0);
  });

  it('mengubah pemasukan: porsi belanja, nominal, sumber, catatan, tanggal', async () => {
    const income = expectOk(
      await call('post', '/incomes', {
        token: s.siti.token,
        body: {
          amount: 500_000,
          source: 'freelance',
          spendingAllocation: 200_000,
          note: 'Awal',
        },
      }),
      201,
    );

    const alloc = expectOk(
      await call('patch', `/incomes/${income.id}`, {
        token: s.ilyas.token,
        body: { spendingAllocation: 300_000 },
      }),
      200,
    );
    expect(alloc).toMatchObject({
      amount: 500_000,
      spendingAllocation: 300_000,
      surplus: 200_000,
      note: 'Awal',
    });
    expect((await dashboardOf(s.ilyas.token)).budget.extra).toBe(300_000);

    const updated = expectOk(
      await call('patch', `/incomes/${income.id}`, {
        token: s.siti.token,
        body: {
          amount: 600_000,
          source: 'bonus',
          note: '  Diperbarui  ',
          date: '2025-03-05',
        },
      }),
      200,
    );
    expect(updated).toMatchObject({
      id: income.id,
      amount: 600_000,
      source: 'bonus',
      sourceLabel: 'Bonus',
      note: 'Diperbarui',
      date: '2025-03-05',
      spendingAllocation: 300_000,
      surplus: 300_000,
      createdById: s.siti.user.id,
    });

    const full = expectOk(
      await call('patch', `/incomes/${income.id}`, {
        token: s.ilyas.token,
        body: { spendingAllocation: 600_000 },
      }),
      200,
    );
    expect(full).toMatchObject({ spendingAllocation: 600_000, surplus: 0 });

    // Setelah pindah ke Maret 2025, pemasukan tidak lagi menambah batas bulan berjalan.
    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.budget.extra).toBe(0);
    expect(dashboard.budget.limit).toBe(1_500_000);
    const mar = await listIncomes(s.ilyas.token, '?month=2025-03');
    expect(mar.total).toBe(1);
    expect(mar.totalAmount).toBe(600_000);
    expect(mar.totalSpendingAllocation).toBe(600_000);
    expect(mar.items[0].sourceLabel).toBe('Bonus');
  });

  it('validasi ubah pemasukan & aturan alokasi -> 400', async () => {
    const income = expectOk(
      await call('post', '/incomes', {
        token: s.ilyas.token,
        body: { amount: 500_000, source: 'freelance', spendingAllocation: 300_000 },
      }),
      201,
    );
    const cases: Array<[string, Record<string, unknown>, string]> = [
      [
        'nominal diturunkan di bawah alokasi',
        { amount: 200_000 },
        'Alokasi belanja tidak boleh melebihi nominal pemasukan',
      ],
      [
        'alokasi dinaikkan melebihi nominal',
        { spendingAllocation: 500_001 },
        'Alokasi belanja tidak boleh melebihi nominal pemasukan',
      ],
      [
        'tanggal masa depan',
        { date: '2099-01-01' },
        'Tanggal pemasukan tidak boleh melebihi hari ini',
      ],
      [
        'tanggal tidak valid',
        { date: '2026-02-30' },
        'Tanggal harus berformat YYYY-MM-DD',
      ],
      [
        'sumber tidak dikenal',
        { source: 'undian' },
        'Sumber pemasukan harus gaji, freelance, bonus, beasiswa, atau lainnya',
      ],
      ['nominal 0', { amount: 0 }, 'Nominal harus lebih dari 0'],
      ['alokasi negatif', { spendingAllocation: -5 }, 'Alokasi belanja tidak boleh negatif'],
      ['catatan panjang', { note: 'a'.repeat(301) }, 'Catatan maksimal 300 karakter'],
      ['field asing', { extra: true }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('patch', `/incomes/${income.id}`, {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    // Body kosong valid: data tidak berubah.
    const unchanged = expectOk(
      await call('patch', `/incomes/${income.id}`, {
        token: s.siti.token,
        body: {},
      }),
      200,
    );
    expect(unchanged).toMatchObject({
      amount: 500_000,
      source: 'freelance',
      spendingAllocation: 300_000,
      date: s.today,
      note: '',
    });

    expectError(
      await call('patch', `/incomes/${MISSING_UUID}`, {
        token: s.ilyas.token,
        body: { amount: 100_000 },
      }),
      404,
      'Pemasukan tidak ditemukan',
    );
    expectError(
      await call('patch', '/incomes/bukan-uuid', {
        token: s.ilyas.token,
        body: { amount: 100_000 },
      }),
      404,
      'id tidak ditemukan',
    );
  });

  it('menghapus pemasukan: berhasil sekali, berikutnya 404', async () => {
    const income = expectOk(
      await call('post', '/incomes', {
        token: s.ilyas.token,
        body: { amount: 500_000, source: 'freelance', spendingAllocation: 100_000 },
      }),
      201,
    );
    expect(
      expectOk(
        await call('delete', `/incomes/${income.id}`, { token: s.ilyas.token }),
        200,
      ),
    ).toBeNull();
    expect((await listIncomes(s.ilyas.token)).total).toBe(0);

    expectError(
      await call('get', `/incomes/${income.id}`, { token: s.ilyas.token }),
      404,
      'Pemasukan tidak ditemukan',
    );
    expectError(
      await call('delete', `/incomes/${income.id}`, { token: s.ilyas.token }),
      404,
      'Pemasukan tidak ditemukan',
    );
    expectError(
      await call('delete', `/incomes/${MISSING_UUID}`, { token: s.ilyas.token }),
      404,
      'Pemasukan tidak ditemukan',
    );
    expectError(
      await call('delete', '/incomes/bukan-uuid', { token: s.ilyas.token }),
      404,
      'id tidak ditemukan',
    );
  });
});
