import { describe, expect, it } from 'vitest';
import {
  call,
  expectError,
  expectOk,
  registerUser,
} from './api-client.js';
import { useSeededSuite } from './suite.js';

const s = useSeededSuite();

const MISSING_UUID = '00000000-0000-4000-8000-000000000000';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEPALA_PASANGAN_MESSAGE =
  'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.';

interface PlanView {
  id: string;
  goal: string;
  goalLabel: string;
  name: string;
  targetAmount: number;
  years: number;
  startDate: string;
  deadline: string;
  deposits: { id: string; amount: number; date: string; note: string }[];
  monthlySaving: number;
  saved: number;
  remaining: number;
  progress: number;
  monthsLeft: number;
  monthlyNeed: number;
  status: string;
  statusLabel: string;
  depositsCount: number;
  assessment: {
    available: number;
    needed: number;
    sufficient: boolean;
    shortfall: number;
    yearsNeeded: number | null;
  };
  advice: string | null;
}

async function listPlans(
  token: string,
  query = '',
): Promise<{
  month: string;
  budget: Record<string, any>;
  usage: Record<string, any>;
  savingAdvice: Record<string, any> | null;
  items: PlanView[];
}> {
  return expectOk(await call('get', `/plans${query}`, { token }), 200);
}

async function dashboardOf(token: string): Promise<Record<string, any>> {
  return expectOk(await call('get', '/dashboard', { token }), 200);
}

async function planByName(token: string, name: string): Promise<PlanView> {
  const list = await listPlans(token);
  const found = list.items.find((plan) => plan.name === name);
  if (!found) throw new Error(`Rencana "${name}" tidak ditemukan`);
  return found;
}

describe('Plan Masa Depan - daftar, metrik, dan saran', () => {
  it('daftar rencana seed urut tenggat terdekat dengan metrik & penilaian lengkap', async () => {
    const data = await listPlans(s.ilyas.token);
    expect(data.month).toBe(s.month);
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
    expect(data.savingAdvice).toEqual({
      kind: 'tujuanLain',
      title: 'Ada uang yang bisa ditabung',
      message:
        'Kamu punya Rp 1.500.000 yang belum dialokasikan. Menyisihkan ' +
        'sekitar Rp 750.000 per bulan bisa untuk tujuan lain seperti ' +
        'pendidikan, rumah, atau liburan.',
      amount: 750_000,
      actionLabel: 'Buat rencana',
      prefill: null,
      depositPlanId: null,
    });

    expect(data.items).toHaveLength(3);
    expect(data.items.map((plan) => plan.name)).toEqual([
      'Liburan Keluarga',
      'Dana Darurat',
      'Kuliah Anak',
    ]);

    const [liburan, darurat, kuliah] = data.items;
    expect(liburan).toMatchObject({
      goal: 'liburan',
      goalLabel: 'Liburan',
      targetAmount: 9_000_000,
      years: 1,
      monthlySaving: 750_000,
      saved: 7_500_000,
      remaining: 1_500_000,
      monthsLeft: 6,
      monthlyNeed: 250_000,
      status: 'onTrack',
      statusLabel: 'On Track',
      depositsCount: 6,
      advice: null,
    });
    expect(liburan.id).toMatch(UUID_RE);
    expect(liburan.progress).toBeCloseTo(7_500_000 / 9_000_000, 5);
    expect(liburan.deposits).toHaveLength(6);
    expect(liburan.deposits[0]).toMatchObject({
      amount: 1_250_000,
      note: 'Setoran bulanan',
    });
    expect(liburan.deposits[0].id).toMatch(UUID_RE);
    expect(liburan.assessment).toEqual({
      available: 1_750_000,
      needed: 250_000,
      sufficient: true,
      shortfall: 0,
      yearsNeeded: 1,
    });
    expect(typeof liburan.createdAt).toBe('string');
    expect(typeof liburan.updatedAt).toBe('string');

    expect(darurat).toMatchObject({
      goal: 'darurat',
      goalLabel: 'Dana darurat',
      targetAmount: 18_000_000,
      years: 2,
      monthlySaving: 750_000,
      saved: 10_800_000,
      remaining: 7_200_000,
      monthsLeft: 18,
      monthlyNeed: 400_000,
      depositsCount: 6,
      advice: null,
      assessment: {
        available: 1_900_000,
        needed: 400_000,
        sufficient: true,
        shortfall: 0,
        yearsNeeded: 1,
      },
    });

    expect(kuliah).toMatchObject({
      goal: 'pendidikan',
      goalLabel: 'Dana pendidikan',
      targetAmount: 38_000_000,
      years: 10,
      monthlySaving: 316_667,
      saved: 10_000_000,
      remaining: 28_000_000,
      monthsLeft: 80,
      monthlyNeed: 350_000,
      status: 'butuhAkselerasi',
      statusLabel: 'Butuh Akselerasi',
      depositsCount: 40,
      advice: null,
      assessment: {
        available: 1_850_000,
        needed: 350_000,
        sufficient: true,
        shortfall: 0,
        yearsNeeded: 2,
      },
    });
  });

  it('Pasangan melihat data yang sama; bulan lain memakai alokasi bulan acuan', async () => {
    const forSiti = await listPlans(s.siti.token);
    expect(forSiti.items.map((plan) => plan.name)).toEqual([
      'Liburan Keluarga',
      'Dana Darurat',
      'Kuliah Anak',
    ]);
    expect(forSiti.savingAdvice?.amount).toBe(750_000);
    expect(forSiti.budget.limit).toBe(1_500_000);

    const other = await listPlans(s.ilyas.token, '?month=2025-01');
    expect(other.month).toBe('2025-01');
    expect(other.budget).toEqual({
      baseSisa: 2_500_000,
      extra: 0,
      planAllocation: 499_179,
      beforePlan: 2_500_000,
      unallocated: 2_000_821,
      overAllocated: false,
      limit: 2_000_821,
    });
    expect(other.usage).toMatchObject({
      used: 0,
      limit: 2_000_821,
      remaining: 2_000_821,
      status: 'aman',
    });
    expect(other.savingAdvice).toMatchObject({
      kind: 'tujuanLain',
      amount: 1_000_000,
    });
    expect(other.items.map((plan) => plan.monthsLeft)).toEqual([29, 41, 103]);
    expect(other.items.map((plan) => plan.monthlyNeed)).toEqual([
      51_724, 175_610, 271_845,
    ]);
    expect(other.items.map((plan) => plan.assessment.available)).toEqual([
      2_052_545, 2_176_431, 2_272_666,
    ]);

    expectError(
      await call('get', '/plans?month=2026-13', { token: s.ilyas.token }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
    expectError(
      await call('get', '/plans?month=desember', { token: s.ilyas.token }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
    expectError(
      await call('get', '/plans?bulan=2026-12', { token: s.ilyas.token }),
      400,
      'bulan',
    );
  });

  it('GET /plans/saving-advice mengembalikan saran + batas belanja tanpa daftar rencana', async () => {
    const data = expectOk(
      await call('get', '/plans/saving-advice', { token: s.ilyas.token }),
      200,
    );
    expect(Object.keys(data).sort()).toEqual([
      'budget',
      'month',
      'savingAdvice',
      'usage',
    ]);
    expect(data.month).toBe(s.month);
    expect(data.budget.limit).toBe(1_500_000);
    expect(data.usage.percent).toBe(70);
    expect(data.savingAdvice).toMatchObject({
      kind: 'tujuanLain',
      amount: 750_000,
      title: 'Ada uang yang bisa ditabung',
    });

    const other = expectOk(
      await call('get', '/plans/saving-advice?month=2025-01', {
        token: s.siti.token,
      }),
      200,
    );
    expect(other.month).toBe('2025-01');
    expect(other.savingAdvice.amount).toBe(1_000_000);

    expectError(
      await call('get', '/plans/saving-advice?month=2025-13', {
        token: s.ilyas.token,
      }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
  });

  it('detail satu rencana beserta bulan acuan; tidak ada -> 404', async () => {
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const detail = expectOk(
      await call('get', `/plans/${liburan.id}`, { token: s.ilyas.token }),
      200,
    );
    expect(detail).toEqual(liburan);

    const jan = expectOk(
      await call('get', `/plans/${liburan.id}?month=2025-01`, {
        token: s.siti.token,
      }),
      200,
    );
    expect(jan).toMatchObject({
      id: liburan.id,
      monthsLeft: 29,
      monthlyNeed: 51_724,
      saved: 7_500_000,
      remaining: 1_500_000,
    });
    expect(jan.assessment.available).toBe(2_052_545);

    expectError(
      await call('get', `/plans/${MISSING_UUID}`, { token: s.ilyas.token }),
      404,
      'Rencana tidak ditemukan',
    );
    expectError(
      await call('get', '/plans/bukan-uuid', { token: s.ilyas.token }),
      404,
      'id tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    expectError(
      await call('get', `/plans/${liburan.id}`, { token: outsider.token }),
      404,
      'Rencana tidak ditemukan',
    );
  });

  it('Anak ditolak 403 di semua endpoint Plan; tanpa token 401', async () => {
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const requests = [
      call('get', '/plans', { token: s.andi.token }),
      call('get', '/plans/saving-advice', { token: s.andi.token }),
      call('get', `/plans/${liburan.id}`, { token: s.andi.token }),
      call('post', '/plans', {
        token: s.andi.token,
        body: { goal: 'lainnya', name: 'X', targetAmount: 1, years: 1 },
      }),
      call('patch', `/plans/${liburan.id}`, {
        token: s.andi.token,
        body: { targetAmount: 1 },
      }),
      call('delete', `/plans/${liburan.id}`, { token: s.andi.token }),
      call('post', `/plans/${liburan.id}/deposits`, {
        token: s.andi.token,
        body: { amount: 1_000 },
      }),
      call('delete', `/plans/${liburan.id}/deposits/${MISSING_UUID}`, {
        token: s.andi.token,
      }),
    ];
    const results = await Promise.all(requests);
    results.forEach((res, index) => {
      expectError(res, 403, KEPALA_PASANGAN_MESSAGE, `req#${index}`);
    });
    expectError(
      await call('get', '/plans', { token: undefined }),
      401,
      'Token autentikasi wajib dikirim',
    );
    expectError(
      await call('get', '/plans/saving-advice'),
      401,
      'Token autentikasi wajib dikirim',
    );
  });

  it('pengguna baru tanpa pengaturan keuangan: rencana kosong, saran null, batas 0', async () => {
    const baru = await registerUser('Budi Baru', 'budi.baru@example.com');
    const data = await listPlans(baru.token);
    expect(data.month).toBe(s.month);
    expect(data.savingAdvice).toBeNull();
    expect(data.items).toEqual([]);
    expect(data.budget).toEqual({
      baseSisa: 0,
      extra: 0,
      planAllocation: 0,
      beforePlan: 0,
      unallocated: 0,
      overAllocated: false,
      limit: 0,
    });
    expect(data.usage).toMatchObject({ used: 0, limit: 0, status: 'aman' });
  });
});

describe('Plan Masa Depan - tambah, ubah, setor, hapus', () => {
  it('Kepala Keluarga menambah rencana: alokasi naik, batas belanja turun, status melebihi', async () => {
    const created = expectOk(
      await call('post', '/plans', {
        token: s.ilyas.token,
        body: {
          goal: 'lainnya',
          name: '  Renovasi Dapur  ',
          targetAmount: 6_000_000,
          years: 1,
        },
      }),
      201,
    );
    const year = Number(s.today.slice(0, 4));
    const monthPart = s.today.slice(5, 7);
    expect(created).toMatchObject({
      goal: 'lainnya',
      goalLabel: 'Lainnya',
      name: 'Renovasi Dapur',
      targetAmount: 6_000_000,
      years: 1,
      startDate: s.today,
      deadline: `${year + 1}-${monthPart}-01`,
      deposits: [],
      depositsCount: 0,
      monthlySaving: 500_000,
      saved: 0,
      remaining: 6_000_000,
      progress: 0,
      monthsLeft: 12,
      monthlyNeed: 500_000,
      status: 'onTrack',
      statusLabel: 'On Track',
      advice: null,
    });
    expect(created.id).toMatch(UUID_RE);
    expect(created.assessment).toEqual({
      available: 1_500_000,
      needed: 500_000,
      sufficient: true,
      shortfall: 0,
      yearsNeeded: 1,
    });

    const list = await listPlans(s.ilyas.token);
    expect(list.items.map((plan) => plan.name)).toEqual([
      'Liburan Keluarga',
      'Renovasi Dapur',
      'Dana Darurat',
      'Kuliah Anak',
    ]);
    expect(list.budget).toMatchObject({
      planAllocation: 1_500_000,
      beforePlan: 2_500_000,
      unallocated: 1_000_000,
      overAllocated: false,
      limit: 1_000_000,
    });

    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.budget).toEqual(list.budget);
    expect(dashboard.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_000_000,
      percent: 105,
      remaining: -50_000,
      status: 'melebihi',
      statusLabel: 'Melebihi 100%',
    });
    expect(dashboard.remaining).toBe(-50_000);
    // Dengan batas yang terlampaui, saran menabung tetap tersedia dari sisa belum teralokasi.
    expect(list.savingAdvice).toMatchObject({ kind: 'tujuanLain', amount: 500_000 });
  });

  it('Pasangan dapat menambah rencana dengan tanggal mulai & tujuan tertentu', async () => {
    const created = expectOk(
      await call('post', '/plans', {
        token: s.siti.token,
        body: {
          goal: 'pendidikan',
          name: 'Biaya Sekolah',
          targetAmount: 12_000_000,
          years: 2,
          startDate: '2027-01-15',
        },
      }),
      201,
    );
    expect(created).toMatchObject({
      goal: 'pendidikan',
      goalLabel: 'Dana pendidikan',
      name: 'Biaya Sekolah',
      targetAmount: 12_000_000,
      years: 2,
      startDate: '2027-01-15',
      deadline: '2029-01-01',
      monthlySaving: 500_000,
      saved: 0,
      remaining: 12_000_000,
      depositsCount: 0,
    });
    const [cy, cm] = s.today.split('-').map(Number);
    expect(created.monthsLeft).toBe(Math.max(0, (2029 - cy) * 12 + (1 - cm)));
    expect(created.monthlyNeed).toBeGreaterThan(0);
  });

  it('validasi rencana baru -> 400', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['tujuan tidak dikenal', { goal: 'beli-beli', name: 'X', targetAmount: 1_000, years: 1 }, 'Tujuan rencana tidak valid'],
      ['tujuan tidak dikirim', { name: 'X', targetAmount: 1_000, years: 1 }, 'Tujuan rencana tidak valid'],
      ['nama kosong', { goal: 'lainnya', name: '   ', targetAmount: 1_000, years: 1 }, 'Nama rencana wajib diisi'],
      ['nama tidak dikirim', { goal: 'lainnya', targetAmount: 1_000, years: 1 }, 'Nama rencana wajib diisi'],
      ['nama terlalu panjang', { goal: 'lainnya', name: 'a'.repeat(121), targetAmount: 1_000, years: 1 }, 'Nama rencana maksimal 120 karakter'],
      ['target 0', { goal: 'lainnya', name: 'X', targetAmount: 0, years: 1 }, 'Target dana harus lebih dari 0'],
      ['target negatif', { goal: 'lainnya', name: 'X', targetAmount: -5, years: 1 }, 'Target dana harus lebih dari 0'],
      ['target desimal', { goal: 'lainnya', name: 'X', targetAmount: 10.5, years: 1 }, 'Target dana wajib diisi dan harus berupa bilangan bulat'],
      ['target teks', { goal: 'lainnya', name: 'X', targetAmount: '1000', years: 1 }, 'Target dana wajib diisi dan harus berupa bilangan bulat'],
      ['target tidak dikirim', { goal: 'lainnya', name: 'X', years: 1 }, 'Target dana wajib diisi dan harus berupa bilangan bulat'],
      ['target terlalu besar', { goal: 'lainnya', name: 'X', targetAmount: 1_000_000_000_001, years: 1 }, 'Target dana terlalu besar'],
      ['tahun 0', { goal: 'lainnya', name: 'X', targetAmount: 1_000, years: 0 }, 'Target waktu minimal 1 tahun'],
      ['tahun 51', { goal: 'lainnya', name: 'X', targetAmount: 1_000, years: 51 }, 'Target waktu maksimal 50 tahun'],
      ['tahun desimal', { goal: 'lainnya', name: 'X', targetAmount: 1_000, years: 1.5 }, 'Target waktu wajib diisi dan harus berupa bilangan bulat'],
      ['tahun tidak dikirim', { goal: 'lainnya', name: 'X', targetAmount: 1_000 }, 'Target waktu wajib diisi dan harus berupa bilangan bulat'],
      ['tanggal mulai tidak valid', { goal: 'lainnya', name: 'X', targetAmount: 1_000, years: 1, startDate: '2026-02-30' }, 'Tanggal harus berformat YYYY-MM-DD'],
      ['tanggal mulai format salah', { goal: 'lainnya', name: 'X', targetAmount: 1_000, years: 1, startDate: '01-01-2026' }, 'Tanggal harus berformat YYYY-MM-DD'],
      ['field asing', { goal: 'lainnya', name: 'X', targetAmount: 1_000, years: 1, extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/plans', { token: s.ilyas.token, body });
      expectError(res, 400, expected, label);
    }
    expect((await listPlans(s.ilyas.token)).items).toHaveLength(3);
  });

  it('mengubah rencana menghitung ulang metrik, tenggat, dan alokasi', async () => {
    const [cy, cm] = s.today.split('-').map(Number);
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const changed = expectOk(
      await call('patch', `/plans/${liburan.id}`, {
        token: s.ilyas.token,
        body: { targetAmount: 12_000_000 },
      }),
      200,
    );
    expect(changed).toMatchObject({
      id: liburan.id,
      name: 'Liburan Keluarga',
      targetAmount: 12_000_000,
      years: 1,
      deadline: liburan.deadline,
      monthlySaving: 1_000_000,
      saved: 7_500_000,
      remaining: 4_500_000,
      monthsLeft: 6,
      monthlyNeed: 750_000,
      status: 'onTrack',
      depositsCount: 6,
      advice: null,
    });
    expect(changed.progress).toBeCloseTo(0.625, 5);
    expect(changed.assessment).toEqual({
      available: 1_750_000,
      needed: 750_000,
      sufficient: true,
      shortfall: 0,
      yearsNeeded: 1,
    });

    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.budget).toMatchObject({
      planAllocation: 1_500_000,
      limit: 1_000_000,
    });
    expect(dashboard.usage).toMatchObject({ percent: 105, status: 'melebihi' });

    // Pasangan mengubah banyak field sekaligus; body kosong tidak mengubah apa pun.
    const other = await planByName(s.ilyas.token, 'Dana Darurat');
    const multi = expectOk(
      await call('patch', `/plans/${other.id}`, {
        token: s.siti.token,
        body: {
          goal: 'rumah',
          name: '  DP Rumah  ',
          targetAmount: 24_000_000,
          years: 3,
          startDate: '2027-01-15',
        },
      }),
      200,
    );
    expect(multi).toMatchObject({
      id: other.id,
      goal: 'rumah',
      goalLabel: 'Pembelian rumah',
      name: 'DP Rumah',
      targetAmount: 24_000_000,
      years: 3,
      startDate: '2027-01-15',
      deadline: '2030-01-01',
      monthlySaving: 666_667,
      saved: 10_800_000,
      remaining: 13_200_000,
      depositsCount: 6,
    });
    expect(multi.monthsLeft).toBe(Math.max(0, (2030 - cy) * 12 + (1 - cm)));

    const unchanged = expectOk(
      await call('patch', `/plans/${other.id}`, {
        token: s.ilyas.token,
        body: {},
      }),
      200,
    );
    expect(unchanged).toMatchObject({
      id: multi.id,
      goal: 'rumah',
      goalLabel: 'Pembelian rumah',
      name: 'DP Rumah',
      targetAmount: 24_000_000,
      years: 3,
      startDate: '2027-01-15',
      deadline: '2030-01-01',
      monthlySaving: 666_667,
      saved: 10_800_000,
      remaining: 13_200_000,
      depositsCount: 6,
    });
    expect((await listPlans(s.ilyas.token)).items).toHaveLength(3);
  });

  it('validasi ubah rencana -> 400; rencana tidak ada -> 404', async () => {
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['tujuan salah', { goal: 'liburan2' }, 'Tujuan rencana tidak valid'],
      ['nama kosong', { name: '  ' }, 'Nama rencana wajib diisi'],
      ['nama panjang', { name: 'a'.repeat(121) }, 'Nama rencana maksimal 120 karakter'],
      ['target 0', { targetAmount: 0 }, 'Target dana harus lebih dari 0'],
      ['target desimal', { targetAmount: 1.5 }, 'Target dana harus berupa bilangan bulat'],
      ['target besar', { targetAmount: 1_000_000_000_001 }, 'Target dana terlalu besar'],
      ['tahun 0', { years: 0 }, 'Target waktu minimal 1 tahun'],
      ['tahun 51', { years: 51 }, 'Target waktu maksimal 50 tahun'],
      ['tahun desimal', { years: 2.5 }, 'Target waktu harus berupa bilangan bulat'],
      ['tanggal tidak valid', { startDate: '2026-02-30' }, 'Tanggal harus berformat YYYY-MM-DD'],
      ['field asing', { extra: true }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('patch', `/plans/${liburan.id}`, {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    const still = await planByName(s.ilyas.token, 'Liburan Keluarga');
    expect(still).toEqual(liburan);

    expectError(
      await call('patch', `/plans/${MISSING_UUID}`, {
        token: s.ilyas.token,
        body: { targetAmount: 1_000 },
      }),
      404,
      'Rencana tidak ditemukan',
    );
    expectError(
      await call('patch', '/plans/bukan-uuid', {
        token: s.ilyas.token,
        body: { targetAmount: 1_000 },
      }),
      404,
      'id tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    expectError(
      await call('patch', `/plans/${liburan.id}`, {
        token: outsider.token,
        body: { targetAmount: 1_000 },
      }),
      404,
      'Rencana tidak ditemukan',
    );
  });

  it('setoran: menambah, mencapai target (tercapai), dan menghapus setoran', async () => {
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');

    // Setoran sebagian oleh Pasangan, dengan tanggal lampau & catatan.
    const first = expectOk(
      await call('post', `/plans/${liburan.id}/deposits`, {
        token: s.siti.token,
        body: {
          amount: 250_000,
          date: '2025-01-15',
          note: '  Bonus proyek  ',
        },
      }),
      201,
    );
    expect(first).toMatchObject({
      id: liburan.id,
      monthlySaving: 750_000,
      saved: 7_750_000,
      remaining: 1_250_000,
      monthsLeft: 6,
      monthlyNeed: 208_333,
      depositsCount: 7,
      status: 'onTrack',
      advice: null,
    });
    expect(first.progress).toBeCloseTo(7_750_000 / 9_000_000, 5);
    // Setoran diurutkan tanggal naik: tanggal lampau berada di awal daftar.
    expect(first.deposits).toHaveLength(7);
    const added = first.deposits[0];
    expect(added).toMatchObject({
      amount: 250_000,
      date: '2025-01-15',
      note: 'Bonus proyek',
    });
    expect(added.id).toMatch(UUID_RE);
    // Setoran bulan lampau tidak mengubah pemakaian batas belanja bulan berjalan.
    const midDashboard = await dashboardOf(s.ilyas.token);
    expect(midDashboard.usage.used).toBe(1_050_000);
    expect(midDashboard.budget.planAllocation).toBe(958_333);
    expect(midDashboard.budget.limit).toBe(1_541_667);

    // Setoran pelunasan oleh Kepala Keluarga (default tanggal hari ini).
    const cleared = expectOk(
      await call('post', `/plans/${liburan.id}/deposits`, {
        token: s.ilyas.token,
        body: { amount: 1_500_000 },
      }),
      201,
    );
    expect(cleared).toMatchObject({
      saved: 9_250_000,
      remaining: 0,
      progress: 1,
      monthlyNeed: 0,
      status: 'tercapai',
      statusLabel: 'Tercapai',
      depositsCount: 8,
      advice: null,
    });
    const clearingDeposit = cleared.deposits.find(
      (deposit) => deposit.amount === 1_500_000,
    );
    expect(clearingDeposit).toBeDefined();
    expect(clearingDeposit).toMatchObject({
      amount: 1_500_000,
      date: s.today,
      note: '',
    });
    expect(cleared.assessment).toEqual({
      available: 1_750_000,
      needed: 0,
      sufficient: true,
      shortfall: 0,
      yearsNeeded: 0,
    });
    // Rencana tercapai tidak lagi mengurangi batas belanja.
    const clearedDashboard = await dashboardOf(s.ilyas.token);
    expect(clearedDashboard.budget).toMatchObject({
      planAllocation: 750_000,
      unallocated: 1_750_000,
      limit: 1_750_000,
    });
    expect(clearedDashboard.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_750_000,
      percent: 60,
      status: 'aman',
    });

    // Hapus setoran pelunasan -> kembali onTrack.
    const afterRemoveClearing = expectOk(
      await call(
        'delete',
        `/plans/${liburan.id}/deposits/${clearingDeposit!.id}`,
        { token: s.ilyas.token },
      ),
      200,
    );
    expect(afterRemoveClearing).toMatchObject({
      saved: 7_750_000,
      remaining: 1_250_000,
      monthlyNeed: 208_333,
      status: 'onTrack',
      depositsCount: 7,
    });
    expect(afterRemoveClearing.progress).toBeCloseTo(7_750_000 / 9_000_000, 5);

    // Hapus setoran pertama -> kembali ke angka seed.
    const restored = expectOk(
      await call('delete', `/plans/${liburan.id}/deposits/${added.id}`, {
        token: s.siti.token,
      }),
      200,
    );
    expect(restored).toMatchObject({
      saved: 7_500_000,
      remaining: 1_500_000,
      monthlyNeed: 250_000,
      status: 'onTrack',
      depositsCount: 6,
      deposits: liburan.deposits,
    });
    expect((await dashboardOf(s.ilyas.token)).budget.limit).toBe(1_500_000);

    // Setoran/rencana tidak ada & id tidak valid.
    expectError(
      await call('delete', `/plans/${liburan.id}/deposits/${added.id}`, {
        token: s.ilyas.token,
      }),
      404,
      'Setoran tidak ditemukan',
    );
    expectError(
      await call('delete', `/plans/${liburan.id}/deposits/${MISSING_UUID}`, {
        token: s.ilyas.token,
      }),
      404,
      'Setoran tidak ditemukan',
    );
    expectError(
      await call('delete', `/plans/${liburan.id}/deposits/bukan-uuid`, {
        token: s.ilyas.token,
      }),
      404,
      'depositId tidak ditemukan',
    );
    expectError(
      await call('delete', `/plans/bukan-uuid/deposits/${added.id}`, {
        token: s.ilyas.token,
      }),
      404,
      'id tidak ditemukan',
    );
    expectError(
      await call('post', `/plans/${MISSING_UUID}/deposits`, {
        token: s.ilyas.token,
        body: { amount: 10_000 },
      }),
      404,
      'Rencana tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    expectError(
      await call('post', `/plans/${liburan.id}/deposits`, {
        token: outsider.token,
        body: { amount: 10_000 },
      }),
      404,
      'Rencana tidak ditemukan',
    );
    expectError(
      await call('delete', `/plans/${liburan.id}/deposits/${added.id}`, {
        token: outsider.token,
      }),
      404,
      'Rencana tidak ditemukan',
    );
  });

  it('setoran ke rencana lain tidak dapat dihapus lewat rencana yang salah', async () => {
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const darurat = await planByName(s.ilyas.token, 'Dana Darurat');
    expectError(
      await call(
        'delete',
        `/plans/${darurat.id}/deposits/${liburan.deposits[0].id}`,
        { token: s.ilyas.token },
      ),
      404,
      'Setoran tidak ditemukan',
    );
    expect((await planByName(s.ilyas.token, 'Liburan Keluarga')).saved).toBe(
      7_500_000,
    );
  });

  it('validasi setoran -> 400', async () => {
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['nominal 0', { amount: 0 }, 'Nominal harus lebih dari 0'],
      ['nominal negatif', { amount: -1 }, 'Nominal harus lebih dari 0'],
      ['nominal desimal', { amount: 10.5 }, 'Nominal wajib diisi dan harus berupa bilangan bulat'],
      ['nominal teks', { amount: '10000' }, 'Nominal wajib diisi dan harus berupa bilangan bulat'],
      ['nominal tidak dikirim', {}, 'Nominal wajib diisi dan harus berupa bilangan bulat'],
      ['nominal terlalu besar', { amount: 1_000_000_000_001 }, 'Nominal terlalu besar'],
      ['tanggal masa depan', { amount: 10_000, date: '2099-01-01' }, 'Tanggal setoran tidak boleh melebihi hari ini'],
      ['tanggal tidak valid', { amount: 10_000, date: '2026-02-30' }, 'Tanggal harus berformat YYYY-MM-DD'],
      ['tanggal format salah', { amount: 10_000, date: '15-01-2025' }, 'Tanggal harus berformat YYYY-MM-DD'],
      ['catatan panjang', { amount: 10_000, note: 'a'.repeat(501) }, 'Catatan maksimal 500 karakter'],
      ['field asing', { amount: 10_000, extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', `/plans/${liburan.id}/deposits`, {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    const still = await planByName(s.ilyas.token, 'Liburan Keluarga');
    expect(still.saved).toBe(7_500_000);
    expect(still.depositsCount).toBe(6);
  });

  it('menghapus rencana beserta setorannya mengembalikan batas belanja', async () => {
    const created = expectOk(
      await call('post', '/plans', {
        token: s.ilyas.token,
        body: { goal: 'lainnya', name: 'Renovasi Dapur', targetAmount: 6_000_000, years: 1 },
      }),
      201,
    );
    expect((await listPlans(s.ilyas.token)).items).toHaveLength(4);

    // Pasangan menghapus rencana baru tersebut.
    expect(
      expectOk(
        await call('delete', `/plans/${created.id}`, { token: s.siti.token }),
        200,
      ),
    ).toBeNull();
    expectError(
      await call('get', `/plans/${created.id}`, { token: s.ilyas.token }),
      404,
      'Rencana tidak ditemukan',
    );
    expectError(
      await call('delete', `/plans/${created.id}`, { token: s.ilyas.token }),
      404,
      'Rencana tidak ditemukan',
    );
    const after = await listPlans(s.ilyas.token);
    expect(after.items).toHaveLength(3);
    expect(after.budget).toMatchObject({
      planAllocation: 1_000_000,
      limit: 1_500_000,
    });
    const dashboard = await dashboardOf(s.ilyas.token);
    expect(dashboard.usage).toMatchObject({ percent: 70, status: 'waspada' });

    expectError(
      await call('delete', `/plans/${MISSING_UUID}`, { token: s.ilyas.token }),
      404,
      'Rencana tidak ditemukan',
    );
    expectError(
      await call('delete', '/plans/bukan-uuid', { token: s.ilyas.token }),
      404,
      'id tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    expectError(
      await call('delete', `/plans/${after.items[0].id}`, {
        token: outsider.token,
      }),
      404,
      'Rencana tidak ditemukan',
    );
    expect((await listPlans(s.ilyas.token)).items).toHaveLength(3);
  });

  it('rencana belum tercapai yang uang tersedianya kurang mendapat saran (advice)', async () => {
    // Sisa uang bebas negatif -> tidak ada uang untuk rencana.
    expectOk(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 1_000_000, kebutuhan: 1_500_000 },
      }),
      200,
    );
    const data = await listPlans(s.ilyas.token);
    expect(data.savingAdvice).toBeNull();
    expect(data.budget).toMatchObject({
      baseSisa: -500_000,
      planAllocation: 1_000_000,
      overAllocated: true,
      limit: 0,
    });
    for (const plan of data.items) {
      expect(plan.assessment.sufficient).toBe(false);
      expect(plan.assessment.available).toBeLessThan(0);
      expect(plan.advice).toBe(
        'Saran: kurangi pengeluaran Sekunder dan Tersier agar ada sisa uang bulanan, lalu atur ulang rencana.',
      );
    }
  });
});

async function notificationsOf(
  token: string,
  query = '',
): Promise<{
  month: string;
  items: Record<string, any>[];
  unreadCount: number;
  total: number;
}> {
  return expectOk(await call('get', `/notifications${query}`, { token }), 200);
}

describe('Notifikasi', () => {
  it('bulan berjalan seed: satu pengingat batas belanja 70% belum dibaca', async () => {
    const data = await notificationsOf(s.ilyas.token);
    expect(data.month).toBe(s.month);
    expect(data.total).toBe(1);
    expect(data.unreadCount).toBe(1);
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({
      id: `budget-${s.month}-70`,
      title: 'Pemakaian batas sudah 70%',
      message:
        'Sisa Rp 450.000. Mulai kurangi belanja Sekunder dan Tersier.',
      level: 'warning',
      actionTab: 2,
      read: false,
      readAt: null,
    });
    expect(Object.keys(data.items[0]).sort()).toEqual([
      'actionTab',
      'id',
      'level',
      'message',
      'read',
      'readAt',
      'title',
    ]);

    const forSiti = await notificationsOf(s.siti.token);
    expect(forSiti).toEqual(data);
  });

  it('bulan lain tanpa transaksi: pengingat "masih aman" dan batas mengikuti bulan acuan', async () => {
    const data = await notificationsOf(s.ilyas.token, '?month=2025-01');
    expect(data.month).toBe('2025-01');
    expect(data.total).toBe(1);
    expect(data.unreadCount).toBe(1);
    expect(data.items[0]).toMatchObject({
      id: 'safe-2025-01',
      title: 'Keuangan bulan ini masih aman',
      message:
        'Belum ada pengeluaran Sekunder atau Tersier. Batas Rp 2.000.821 masih utuh.',
      level: 'info',
      actionTab: 2,
      read: false,
      readAt: null,
    });

    expectError(
      await call('get', '/notifications?month=2026-13', { token: s.ilyas.token }),
      400,
      'Bulan harus berformat YYYY-MM',
    );
    expectError(
      await call('get', '/notifications?bulan=2026-12', { token: s.ilyas.token }),
      400,
      'bulan',
    );
  });

  it('tandai satu notifikasi dibaca bersifat idempoten & berlaku untuk satu keluarga', async () => {
    const id = `budget-${s.month}-70`;
    const first = expectOk(
      await call('post', `/notifications/${id}/read`, { token: s.ilyas.token }),
      200,
    );
    expect(first).toMatchObject({ id, read: true });
    expect(typeof first.readAt).toBe('string');
    expect(new Date(first.readAt).toString()).not.toBe('Invalid Date');

    // Panggilan ulang tidak mengubah waktu baca.
    const second = expectOk(
      await call('post', `/notifications/${id}/read`, { token: s.ilyas.token }),
      200,
    );
    expect(second).toEqual(first);

    const ilyasList = await notificationsOf(s.ilyas.token);
    expect(ilyasList.unreadCount).toBe(0);
    expect(ilyasList.items[0]).toMatchObject({
      id,
      read: true,
      readAt: first.readAt,
    });

    // Pasangan dalam keluarga yang sama melihat status sudah dibaca yang sama.
    const sitiList = await notificationsOf(s.siti.token);
    expect(sitiList.unreadCount).toBe(0);
    expect(sitiList.items[0].read).toBe(true);
    expect(sitiList.items[0].readAt).toBe(first.readAt);

    // Id yang memiliki format valid tetapi rencananya bukan milik keluarga -> 404.
    expectError(
      await call('post', `/notifications/plan-${MISSING_UUID}/read`, {
        token: s.ilyas.token,
      }),
      404,
      'Notifikasi tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const markedPlan = expectOk(
      await call('post', `/notifications/plan-${liburan.id}/read`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(markedPlan.id).toBe(`plan-${liburan.id}`);
    // Tidak mengganggu notifikasi bulan berjalan (tetap 1 item, sudah dibaca).
    expect(await notificationsOf(s.ilyas.token)).toEqual(ilyasList);

    for (const badId of ['ngawur', 'budget-2026-13-70', `plan-${liburan.id}x`]) {
      expectError(
        await call('post', `/notifications/${badId}/read`, {
          token: s.ilyas.token,
        }),
        404,
        'Notifikasi tidak ditemukan',
        badId,
      );
    }
    // Keluarga lain tidak bisa menandai id plan milik keluarga Ilyas.
    expectError(
      await call('post', `/notifications/plan-${liburan.id}/read`, {
        token: outsider.token,
      }),
      404,
      'Notifikasi tidak ditemukan',
    );
  });

  it('read-all: semua, sebagian lewat ids, idempoten, dan per bulan', async () => {
    // Buat kondisi overleveraged agar ada 4 notifikasi aktif (fixed + 3 plan).
    expectOk(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 1_000_000, kebutuhan: 1_500_000 },
      }),
      200,
    );
    const liburan = await planByName(s.ilyas.token, 'Liburan Keluarga');
    const darurat = await planByName(s.ilyas.token, 'Dana Darurat');
    const kuliah = await planByName(s.ilyas.token, 'Kuliah Anak');
    const list = await notificationsOf(s.ilyas.token);
    expect(list.total).toBe(4);
    expect(list.unreadCount).toBe(4);
    expect(list.items.map((item) => item.id)).toEqual([
      `fixed-${s.month}`,
      `plan-${liburan.id}`,
      `plan-${darurat.id}`,
      `plan-${kuliah.id}`,
    ]);
    expect(list.items[0]).toMatchObject({
      id: `fixed-${s.month}`,
      title: 'Pengeluaran tetap melebihi pemasukan',
      message:
        'Total pengeluaran tetap Rp 1.500.000 lebih besar Rp 500.000 dari pemasukan. Kurangi atau negosiasi tagihan tetap dulu.',
      level: 'danger',
      actionTab: null,
      read: false,
      readAt: null,
    });
    const planItems = list.items.slice(1);
    const expectedPlanItems = [
      { plan: liburan, needed: 250_000 },
      { plan: darurat, needed: 400_000 },
      { plan: kuliah, needed: 350_000 },
    ];
    planItems.forEach((item, index) => {
      const expected = expectedPlanItems[index];
      expect(item).toMatchObject({
        id: `plan-${expected.plan.id}`,
        title: `Plan ${expected.plan.name} belum tercapai`,
        message: `Perlu Rp ${expected.needed.toLocaleString('id-ID')} per bulan, kurang Rp 1.500.000.`,
        level: 'warning',
        actionTab: 3,
        read: false,
        readAt: null,
      });
    });

    const fixedId = `fixed-${s.month}`;
    const wanted = [fixedId, list.items[1].id];
    const partial = expectOk(
      await call('post', '/notifications/read-all', {
        token: s.ilyas.token,
        body: { ids: wanted },
      }),
      200,
    );
    expect(partial).toEqual({ month: s.month, marked: 2, unreadCount: 2 });

    const again = expectOk(
      await call('post', '/notifications/read-all', {
        token: s.ilyas.token,
        body: { ids: wanted },
      }),
      200,
    );
    expect(again).toEqual({ month: s.month, marked: 0, unreadCount: 2 });

    const afterPartial = await notificationsOf(s.ilyas.token);
    expect(afterPartial.unreadCount).toBe(2);
    expect(afterPartial.items.map((item) => item.read)).toEqual([
      true, true, false, false,
    ]);
    expect(afterPartial.items[0].readAt).toEqual(expect.any(String));

    // Id asing diabaikan (hanya notifikasi aktif yang ditandai).
    const withUnknown = expectOk(
      await call('post', '/notifications/read-all', {
        token: s.siti.token,
        body: { ids: ['tidak-ada', fixedId] },
      }),
      200,
    );
    expect(withUnknown).toEqual({ month: s.month, marked: 0, unreadCount: 2 });

    // Tanpa ids: semua notifikasi aktif bulan ini ditandai.
    const all = expectOk(
      await call('post', '/notifications/read-all', {
        token: s.siti.token,
        body: {},
      }),
      200,
    );
    expect(all).toEqual({ month: s.month, marked: 2, unreadCount: 0 });
    expect(
      expectOk(
        await call('post', '/notifications/read-all', {
          token: s.ilyas.token,
          body: {},
        }),
        200,
      ),
    ).toEqual({ month: s.month, marked: 0, unreadCount: 0 });
    const finalList = await notificationsOf(s.ilyas.token);
    expect(finalList.unreadCount).toBe(0);
    expect(finalList.items.every((item) => item.read)).toBe(true);

    // Bulan lain: status baca terpisah per bulan.
    // Pada pengaturan overleveraged, bulan 2025-01 punya fixed + 3 plan.
    // Id plan tidak memuat bulan, jadi 3 notifikasi plan sudah dibaca sebelumnya;
    // hanya fixed-2025-01 yang baru ditandai.
    const other = expectOk(
      await call('post', '/notifications/read-all', {
        token: s.ilyas.token,
        body: { month: '2025-01' },
      }),
      200,
    );
    expect(other).toEqual({ month: '2025-01', marked: 1, unreadCount: 0 });
    const otherList = await notificationsOf(s.ilyas.token, '?month=2025-01');
    expect(otherList.month).toBe('2025-01');
    expect(otherList.total).toBe(4);
    expect(otherList.items[0].id).toBe('fixed-2025-01');
    expect(otherList.unreadCount).toBe(0);
    expect(otherList.items.every((item) => item.read)).toBe(true);
  });

  it('validasi read-all -> 400; Anak 403; tanpa token 401', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['ids bukan array', { ids: 'budget' }, 'ids harus berupa daftar'],
      ['ids terlalu banyak', { ids: Array.from({ length: 101 }, (_, i) => `id-${i}`) }, 'ids maksimal 100 item'],
      ['id bukan teks', { ids: [123] }, 'Setiap id harus berupa teks'],
      ['id terlalu panjang', { ids: ['a'.repeat(81)] }, 'Id notifikasi maksimal 80 karakter'],
      ['bulan tidak valid', { month: '2026-13' }, 'Bulan harus berformat YYYY-MM'],
      ['field asing', { extra: true }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/notifications/read-all', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    expect((await notificationsOf(s.ilyas.token)).unreadCount).toBe(1);

    const id = `budget-${s.month}-70`;
    expectError(
      await call('get', '/notifications', { token: s.andi.token }),
      403,
      KEPALA_PASANGAN_MESSAGE,
    );
    expectError(
      await call('post', '/notifications/read-all', {
        token: s.andi.token,
        body: {},
      }),
      403,
      KEPALA_PASANGAN_MESSAGE,
    );
    expectError(
      await call('post', `/notifications/${id}/read`, { token: s.andi.token }),
      403,
      KEPALA_PASANGAN_MESSAGE,
    );
    expectError(
      await call('get', '/notifications'),
      401,
      'Token autentikasi wajib dikirim',
    );
  });
});

describe('AI Helper (berbasis aturan)', () => {
  it('POST /ai/category mengusulkan kategori dari nama barang', async () => {
    const cases: Array<[string, string, string, string]> = [
      ['Beras', 'Beras', 'primer', 'Primer'],
      ['  Kopi susu  ', 'Kopi susu', 'sekunder', 'Sekunder'],
      ['Parfum mewah', 'Parfum mewah', 'tersier', 'Tersier'],
      ['Token listrik', 'Token listrik', 'primer', 'Primer'],
      ['Es krim', 'Es krim', 'sekunder', 'Sekunder'],
      ['Cincin emas', 'Cincin emas', 'tersier', 'Tersier'],
      ['Barang antah berantah', 'Barang antah berantah', 'sekunder', 'Sekunder'],
    ];
    for (const [input, name, kategori, kategoriLabel] of cases) {
      const res = await call('post', '/ai/category', {
        token: s.ilyas.token,
        body: { name: input },
      });
      expect(expectOk(res, 200, input)).toEqual({
        name,
        kategori,
        kategoriLabel,
      });
    }
    // Bukan fitur khusus peran: Anak & Pasangan juga boleh memakai helper AI.
    for (const session of [s.siti, s.andi]) {
      const data = expectOk(
        await call('post', '/ai/category', {
          token: session.token,
          body: { name: 'Susu UHT' },
        }),
        200,
      );
      expect(data).toEqual({
        name: 'Susu UHT',
        kategori: 'primer',
        kategoriLabel: 'Primer',
      });
    }
  });

  it('validasi /ai/category -> 400; tanpa token 401', async () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['nama kosong', { name: '   ' }, 'Nama barang wajib diisi'],
      ['nama tidak dikirim', {}, 'Nama barang wajib diisi'],
      ['nama bukan teks', { name: 123 }, 'Nama barang wajib diisi'],
      ['nama terlalu panjang', { name: 'a'.repeat(151) }, 'Nama barang maksimal 150 karakter'],
      ['field asing', { name: 'Beras', kategori: 'primer' }, 'kategori'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/ai/category', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    expectError(
      await call('post', '/ai/category', { body: { name: 'Beras' } }),
      401,
      'Token autentikasi wajib dikirim',
    );
  });

  it('POST /ai/category/batch mengusulkan kategori untuk banyak nama sekaligus', async () => {
    const data = expectOk(
      await call('post', '/ai/category/batch', {
        token: s.siti.token,
        body: { names: ['  Beras  ', 'Kopi susu', 'Parfum mewah', 'Telur'] },
      }),
      200,
    );
    expect(data.total).toBe(4);
    expect(data.items).toEqual([
      { name: 'Beras', kategori: 'primer', kategoriLabel: 'Primer' },
      { name: 'Kopi susu', kategori: 'sekunder', kategoriLabel: 'Sekunder' },
      { name: 'Parfum mewah', kategori: 'tersier', kategoriLabel: 'Tersier' },
      { name: 'Telur', kategori: 'primer', kategoriLabel: 'Primer' },
    ]);

    const single = expectOk(
      await call('post', '/ai/category/batch', {
        token: s.ilyas.token,
        body: { names: ['Beras'] },
      }),
      200,
    );
    expect(single).toEqual({
      total: 1,
      items: [{ name: 'Beras', kategori: 'primer', kategoriLabel: 'Primer' }],
    });

    const tooMany = Array.from({ length: 101 }, (_, i) => `Barang ${i}`);
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['daftar kosong', { names: [] }, 'names minimal berisi 1 nama barang'],
      ['bukan daftar', { names: 'Beras' }, 'names harus berupa daftar nama barang'],
      ['tidak dikirim', {}, 'names harus berupa daftar nama barang'],
      ['terlalu banyak', { names: tooMany }, 'names maksimal 100 nama barang'],
      ['elemen kosong', { names: ['Beras', '  '] }, 'Nama barang tidak boleh kosong'],
      ['elemen bukan teks', { names: ['Beras', 5] }, 'Setiap nama barang harus berupa teks'],
      ['elemen terlalu panjang', { names: ['a'.repeat(151)] }, 'Setiap nama barang maksimal 150 karakter'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('post', '/ai/category/batch', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
  });

  it('POST /ai/recommendation memberi porsi Sekunder/Tersier sesuai kondisi keuangan', async () => {
    const aman = expectOk(
      await call('post', '/ai/recommendation', {
        token: s.ilyas.token,
        body: { gaji: 5_000_000 },
      }),
      200,
    );
    expect(aman).toMatchObject({
      condition: 'aman',
      sekunderPercent: 70,
      tersierPercent: 30,
      source: 'default-rule',
    });
    expect(aman.insight).toMatchObject({
      condition: 'aman',
      hasData: true,
      income: 5_000_000,
      fixedCost: 0,
      remaining: 5_000_000,
    });
    expect(typeof aman.insight.headline).toBe('string');
    expect(typeof aman.insight.summary).toBe('string');
    expect(Array.isArray(aman.insight.actions)).toBe(true);

    const cases: Array<
      [string, Record<string, unknown>, string, number, number]
    > = [
      ['cukup (rasio tetap 70%)', { gaji: 5_000_000, kebutuhan: 3_000_000, cicilan: 500_000 }, 'cukup', 75, 25],
      ['kritis (rasio tetap 90%)', { gaji: 5_000_000, kebutuhan: 4_500_000 }, 'kritis', 85, 15],
      ['overleveraged (sisa negatif)', { gaji: 4_000_000, kebutuhan: 4_500_000 }, 'overleveraged', 90, 10],
      ['overleveraged (cicilan > 40%)', { gaji: 5_000_000, cicilan: 2_100_000 }, 'overleveraged', 90, 10],
    ];
    for (const [label, body, condition, sekunder, tersier] of cases) {
      const data = expectOk(
        await call('post', '/ai/recommendation', {
          token: s.siti.token,
          body,
        }),
        200,
        label,
      );
      expect(data, label).toMatchObject({
        condition,
        sekunderPercent: sekunder,
        tersierPercent: tersier,
        source: 'default-rule',
      });
      expect(data.insight.condition, label).toBe(condition);
    }

    const validation: Array<[string, Record<string, unknown>, string]> = [
      ['gaji tidak dikirim', {}, 'Gaji wajib diisi'],
      ['gaji 0', { gaji: 0 }, 'Gaji harus lebih dari 0'],
      ['gaji desimal', { gaji: 5_000_000.5 }, 'Gaji wajib diisi dan harus berupa bilangan bulat'],
      ['kebutuhan negatif', { gaji: 5_000_000, kebutuhan: -1 }, 'Nominal tidak boleh negatif'],
      ['cicilan teks', { gaji: 5_000_000, cicilan: '1000' }, 'Cicilan harus berupa bilangan bulat'],
      ['tempat tinggal salah', { gaji: 5_000_000, housing: 'apartemen' }, 'Status tempat tinggal harus milikSendiri, sewa, atau menumpang'],
      ['anggota 9', { gaji: 5_000_000, anggota: 9 }, 'Jumlah anggota maksimal 8'],
      ['anggota 0', { gaji: 5_000_000, anggota: 0 }, 'Jumlah anggota minimal 1'],
      ['field asing', { gaji: 5_000_000, sekunderPercent: 60 }, 'sekunderPercent'],
    ];
    for (const [label, body, expected] of validation) {
      const res = await call('post', '/ai/recommendation', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
  });

  it('POST /ai/sentiment melabeli teks positif / netral / negatif beserta skor', async () => {
    const cases: Array<[string, string, string, number]> = [
      ['Aplikasi ini bagus, mudah, dan membantu sekali.', 'positif', 'Positif', 0.9],
      ['Aplikasi ini jelek banget, sering error dan membingungkan.', 'negatif', 'Negatif', 0.9],
      ['Aplikasi keuangan keluarga.', 'netral', 'Netral', 0.5],
      ['Sangat membantu.', 'positif', 'Positif', 0.7],
      ['Sering error.', 'negatif', 'Negatif', 0.7],
      ['Bagus tapi sering error.', 'netral', 'Netral', 0.5],
      ['  Mantap, keren, cepat, dan praktis!  ', 'positif', 'Positif', 0.95],
    ];
    for (const [text, label, labelText, score] of cases) {
      const data = expectOk(
        await call('post', '/ai/sentiment', {
          token: s.ilyas.token,
          body: { text },
        }),
        200,
        text,
      );
      expect(data, text).toEqual({ label, labelText, score });
    }
    // Anak juga boleh memakai analisis sentimen.
    expectOk(
      await call('post', '/ai/sentiment', {
        token: s.andi.token,
        body: { text: 'Mudah dan membantu.' },
      }),
      200,
    );

    const validation: Array<[string, Record<string, unknown>, string]> = [
      ['teks kosong', { text: '   ' }, 'Teks tidak boleh kosong'],
      ['teks tidak dikirim', {}, 'Teks wajib diisi'],
      ['teks bukan string', { text: 123 }, 'Teks wajib diisi'],
      ['teks terlalu panjang', { text: 'a'.repeat(1001) }, 'Teks maksimal 1000 karakter'],
      ['field asing', { text: 'Bagus', rating: 5 }, 'rating'],
    ];
    for (const [label, body, expected] of validation) {
      const res = await call('post', '/ai/sentiment', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    expectError(
      await call('post', '/ai/sentiment', { body: { text: 'Bagus' } }),
      401,
      'Token autentikasi wajib dikirim',
    );
  });
});
