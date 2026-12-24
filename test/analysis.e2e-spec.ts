import { describe, expect, it } from 'vitest';
import { call, expectError, expectOk, registerUser } from './api-client.js';
import { useSeededSuite } from './suite.js';

const s = useSeededSuite();

const ILYAS_EMAIL = 'ilyas@gmail.com';
const SITI_EMAIL = 'siti.santoso@example.com';
const ANDI_EMAIL = 'gusti@gmail.com';
const KEPALA_PASANGAN_MESSAGE =
  'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.';
const ANAK_ONLY_MESSAGE = 'Akses ditolak. Fitur ini hanya untuk Anak.';
const KEPALA_ONLY_MESSAGE =
  'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga.';

function expectChildSummaryShape(data: Record<string, any>): void {
  expect(data.month).toBe(s.month);
  expect(data.member).toMatchObject({
    name: 'Andi Santoso',
    email: ANDI_EMAIL,
    role: 'anak',
    roleLabel: 'Anak',
    allowance: 1_000_000,
  });
  expect(data).toMatchObject({
    allowance: 1_000_000,
    hasJatah: true,
    totals: {
      primer: 422_000,
      sekunder: 28_000,
      tersier: 0,
      total: 450_000,
      needs: 422_000,
      wants: 28_000,
    },
    usage: {
      used: 450_000,
      limit: 1_000_000,
      percent: 45,
      remaining: 550_000,
      status: 'aman',
      statusLabel: 'Aman',
    },
    insight: { level: 'aman', percent: 6 },
    transactionCount: 4,
  });
  expect(data.topTransactions).toHaveLength(3);
  expect(
    data.topTransactions.map((tx: { name: string; amount: number }) => [
      tx.name,
      tx.amount,
    ]),
  ).toEqual([
    ['Transport kampus', 312_000],
    ['Buku kuliah', 85_000],
    ['Boba', 28_000],
  ]);
  expect(
    data.topTransactions.every(
      (tx: { isPersonal: boolean; authorEmail: string }) =>
        tx.isPersonal && tx.authorEmail === ANDI_EMAIL,
    ),
  ).toBe(true);
}

describe('Analisis keuangan keluarga (ringkasan)', () => {
  it('Kepala Keluarga mendapat ringkasan bulan berjalan sesuai data seed', async () => {
    const data = expectOk(
      await call('get', '/analysis/summary', { token: s.ilyas.token }),
      200,
    );
    expect(data.month).toBe(s.month);
    expect(data.totals).toEqual({
      primer: 2_400_000,
      sekunder: 650_000,
      tersier: 400_000,
      total: 3_450_000,
      used: 1_050_000,
    });
    expect(data.shares).toEqual({
      primer: { tenths: 696, percentLabel: '69,6%' },
      sekunder: { tenths: 188, percentLabel: '18,8%' },
      tersier: { tenths: 116, percentLabel: '11,6%' },
    });
    expect(data.budget).toEqual({
      baseSisa: 2_500_000,
      extra: 0,
      planAllocation: 1_000_000,
      beforePlan: 2_500_000,
      unallocated: 1_500_000,
      overAllocated: false,
      limit: 1_500_000,
    });
    expect(data.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_500_000,
      percent: 70,
      remaining: 450_000,
      status: 'waspada',
      statusLabel: 'Waspada 70%',
    });
    expect(data.setup).toMatchObject({
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
      tabungan: 0,
      tagihanLain: 0,
      housing: 'milikSendiri',
      anggota: 1,
      anakSekolah: 0,
    });
    expect(data.kebutuhan).toBe(4_000_000);

    expect(data.byAuthor).toHaveLength(2);
    expect(data.byAuthor[0]).toMatchObject({
      authorName: 'Siti Santoso',
      authorEmail: SITI_EMAIL,
      total: 2_137_000,
      primer: 1_485_000,
      sekunder: 252_000,
      tersier: 400_000,
      tenths: 619,
      percentLabel: '61,9%',
      transactionCount: 6,
    });
    expect(data.byAuthor[1]).toMatchObject({
      authorName: 'Ilyas',
      authorEmail: ILYAS_EMAIL,
      total: 1_313_000,
      primer: 915_000,
      sekunder: 398_000,
      tersier: 0,
      tenths: 381,
      percentLabel: '38,1%',
      transactionCount: 4,
    });
  });

  it('Pasangan mendapat ringkasan yang sama', async () => {
    const data = expectOk(
      await call('get', '/analysis/summary', { token: s.siti.token }),
      200,
    );
    expect(data.totals.total).toBe(3_450_000);
    expect(data.usage.percent).toBe(70);
    expect(data.byAuthor).toHaveLength(2);
    expect(data.kebutuhan).toBe(4_000_000);
  });

  it('Anak tidak boleh membuka analisis keluarga -> 403', async () => {
    expectError(
      await call('get', '/analysis/summary', { token: s.andi.token }),
      403,
      KEPALA_PASANGAN_MESSAGE,
    );
  });

  it('bulan lain tanpa transaksi: total 0 dan rincian pencatat kosong', async () => {
    const data = expectOk(
      await call('get', '/analysis/summary?month=2025-01', {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(data.month).toBe('2025-01');
    expect(data.totals).toEqual({
      primer: 0,
      sekunder: 0,
      tersier: 0,
      total: 0,
      used: 0,
    });
    expect(data.shares).toEqual({
      primer: { tenths: 0, percentLabel: '0,0%' },
      sekunder: { tenths: 0, percentLabel: '0,0%' },
      tersier: { tenths: 0, percentLabel: '0,0%' },
    });
    expect(data.usage.used).toBe(0);
    // Batas belanja bulan lain mengikuti sisa bulan tenggat Plan pada bulan acuan.
    expect(data.usage.limit).toBe(data.budget.limit);
    expect(typeof data.budget.planAllocation).toBe('number');
    expect(data.usage.status).toBe('aman');
    expect(data.byAuthor).toEqual([]);
    // Pengaturan keuangan tetap terbaca untuk bulan mana pun.
    expect(data.kebutuhan).toBe(4_000_000);
    expect(data.setup.gaji).toBe(8_000_000);
  });

  it('format bulan tidak valid -> 400', async () => {
    expectError(
      await call('get', '/analysis/summary?month=2026-13', {
        token: s.ilyas.token,
      }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
    expectError(
      await call('get', '/analysis/summary?month=desember', {
        token: s.siti.token,
      }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
    expectError(
      await call('get', '/analysis/summary?bulan=2026-12', {
        token: s.siti.token,
      }),
      400,
      'bulan',
    );
  });
});

describe('Analisis jatah Anak', () => {
  it('Anak melihat analisis jatah pribadinya bulan berjalan', async () => {
    const data = expectOk(
      await call('get', '/analysis/child', { token: s.andi.token }),
      200,
    );
    expectChildSummaryShape(data);

    // Pemakaian mingguan: minimal 4 minggu, totalnya sama dengan pengeluaran pribadi.
    expect(Array.isArray(data.weekly)).toBe(true);
    expect(data.weekly.length).toBeGreaterThanOrEqual(4);
    data.weekly.forEach((week: { week: number; total: number }, index: number) => {
      expect(week.week).toBe(index + 1);
      expect(typeof week.total).toBe('number');
    });
    const weeklyTotal = data.weekly.reduce(
      (sum: number, week: { total: number }) => sum + week.total,
      0,
    );
    expect(weeklyTotal).toBe(450_000);
    expect(data.currentWeek).toBeGreaterThanOrEqual(1);
    expect(data.currentWeek).toBeLessThanOrEqual(data.weekly.length);
    expect(data.insight.share).toBeCloseTo(28_000 / 450_000, 5);
    expect(typeof data.insight.message).toBe('string');
  });

  it('bulan lain tanpa pengeluaran: semua angka 0, bukan minggu berjalan, tetap 5 kolom minggu', async () => {
    const data = expectOk(
      await call('get', '/analysis/child?month=2025-01', {
        token: s.andi.token,
      }),
      200,
    );
    expect(data.month).toBe('2025-01');
    expect(data.allowance).toBe(1_000_000);
    expect(data.hasJatah).toBe(true);
    expect(data.totals).toEqual({
      primer: 0,
      sekunder: 0,
      tersier: 0,
      total: 0,
      needs: 0,
      wants: 0,
    });
    expect(data.usage).toMatchObject({
      used: 0,
      limit: 1_000_000,
      percent: 0,
      remaining: 1_000_000,
      status: 'aman',
    });
    expect(data.insight).toMatchObject({ level: 'aman', percent: 0 });
    expect(data.topTransactions).toEqual([]);
    expect(data.transactionCount).toBe(0);
    expect(data.currentWeek).toBeNull();
    expect(data.weekly.length).toBeGreaterThanOrEqual(4);
    expect(data.weekly.every((week: { total: number }) => week.total === 0)).toBe(
      true,
    );
  });

  it('format bulan tidak valid -> 400', async () => {
    expectError(
      await call('get', '/analysis/child?month=2025-1', { token: s.andi.token }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
  });

  it('Kepala Keluarga & Pasangan tidak memakai endpoint analisis Anak untuk diri sendiri -> 403', async () => {
    expectError(
      await call('get', '/analysis/child', { token: s.ilyas.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );
    expectError(
      await call('get', '/analysis/child', { token: s.siti.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );
  });

  it('Kepala Keluarga & Pasangan dapat melihat laporan analisis Anak anggota keluarga', async () => {
    for (const session of [s.ilyas, s.siti]) {
      const data = expectOk(
        await call('get', `/analysis/child/${ANDI_EMAIL}`, {
          token: session.token,
        }),
        200,
      );
      expectChildSummaryShape(data);
    }
  });

  it('laporan Anak: laporan bulan lain mengikuti parameter month', async () => {
    const data = expectOk(
      await call('get', `/analysis/child/${ANDI_EMAIL}?month=2025-01`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(data.month).toBe('2025-01');
    expect(data.totals.total).toBe(0);
    expect(data.transactionCount).toBe(0);
    expect(data.currentWeek).toBeNull();
  });

  it('laporan Anak: email bukan Anak -> 400', async () => {
    expectError(
      await call('get', `/analysis/child/${SITI_EMAIL}`, {
        token: s.ilyas.token,
      }),
      400,
      'Anggota tersebut bukan Anak',
    );
    expectError(
      await call('get', `/analysis/child/${ILYAS_EMAIL}`, {
        token: s.siti.token,
      }),
      400,
      'Anggota tersebut bukan Anak',
    );
  });

  it('laporan Anak: email tidak dikenal / bukan anggota keluarga -> 404', async () => {
    expectError(
      await call('get', '/analysis/child/tidakada@example.com', {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    expectError(
      await call('get', '/analysis/child/orang.luar@example.com', {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    void outsider;
  });

  it('Anak tidak boleh membuka laporan analisis Anak lain lewat parameter email -> 403', async () => {
    expectError(
      await call('get', `/analysis/child/${ANDI_EMAIL}`, { token: s.andi.token }),
      403,
      KEPALA_PASANGAN_MESSAGE,
    );
  });
});

describe('Pemantauan Anak (khusus Kepala Keluarga)', () => {
  it('Kepala Keluarga memantau jatah, pemakaian bulan acuan, dan seluruh riwayat transaksi pribadi Anak', async () => {
    const data = expectOk(
      await call('get', `/analysis/children/${ANDI_EMAIL}/monitor`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(data.month).toBe(s.month);
    expect(data.member).toMatchObject({
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'anak',
      allowance: 1_000_000,
    });
    expect(data).toMatchObject({
      allowance: 1_000_000,
      used: 450_000,
      remaining: 550_000,
      totalTransactions: 4,
      totals: {
        primer: 422_000,
        sekunder: 28_000,
        tersier: 0,
        total: 450_000,
        needs: 422_000,
        wants: 28_000,
      },
      usage: {
        used: 450_000,
        limit: 1_000_000,
        percent: 45,
        remaining: 550_000,
        status: 'aman',
      },
    });
    expect(data.transactions).toHaveLength(4);
    expect(data.transactions.map((tx: { name: string }) => tx.name)).toEqual([
      'Makan siang',
      'Boba',
      'Buku kuliah',
      'Transport kampus',
    ]);
    expect(
      data.transactions.every(
        (tx: { isPersonal: boolean; authorEmail: string }) =>
          tx.isPersonal && tx.authorEmail === ANDI_EMAIL,
      ),
    ).toBe(true);
  });

  it('bulan acuan lain: pemakaian 0 tetapi riwayat transaksi tetap lengkap (all-time)', async () => {
    const data = expectOk(
      await call('get', `/analysis/children/${ANDI_EMAIL}/monitor?month=2025-01`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(data.month).toBe('2025-01');
    expect(data.used).toBe(0);
    expect(data.remaining).toBe(1_000_000);
    expect(data.usage).toMatchObject({
      used: 0,
      limit: 1_000_000,
      percent: 0,
      status: 'aman',
    });
    expect(data.totals.total).toBe(0);
    expect(data.transactions).toHaveLength(4);
    expect(data.totalTransactions).toBe(4);
  });

  it('Pasangan & Anak tidak boleh memantau Anak -> 403', async () => {
    expectError(
      await call('get', `/analysis/children/${ANDI_EMAIL}/monitor`, {
        token: s.siti.token,
      }),
      403,
      KEPALA_ONLY_MESSAGE,
    );
    expectError(
      await call('get', `/analysis/children/${ANDI_EMAIL}/monitor`, {
        token: s.andi.token,
      }),
      403,
      KEPALA_ONLY_MESSAGE,
    );
  });

  it('target pemantauan bukan Anak -> 400; tidak dikenal -> 404', async () => {
    expectError(
      await call('get', `/analysis/children/${SITI_EMAIL}/monitor`, {
        token: s.ilyas.token,
      }),
      400,
      'Anggota tersebut bukan Anak',
    );
    expectError(
      await call('get', `/analysis/children/${ILYAS_EMAIL}/monitor`, {
        token: s.ilyas.token,
      }),
      400,
      'Anggota tersebut bukan Anak',
    );
    expectError(
      await call('get', '/analysis/children/tidakada@example.com/monitor', {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
  });
});
