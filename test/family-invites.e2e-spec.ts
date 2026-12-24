import { describe, expect, it } from 'vitest';
import {
  authMe,
  call,
  expectError,
  expectOk,
  loginAs,
  memberByEmail,
  membersOf,
  registerUser,
} from './api-client.js';
import { useSeededSuite } from './suite.js';

const s = useSeededSuite();

const ILYAS_EMAIL = 'ilyas@gmail.com';
const SITI_EMAIL = 'siti.santoso@example.com';
const ANDI_EMAIL = 'gusti@gmail.com';
const MISSING_UUID = '00000000-0000-4000-8000-000000000000';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE_RE = /^SMART-[A-Z0-9]{5}$/;
const KEPALA_ONLY_MESSAGE =
  'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga.';
const ANAK_ONLY_MESSAGE = 'Akses ditolak. Fitur ini hanya untuk Anak.';

const KEPALA_PERMISSIONS = {
  manageFamily: true,
  editFinanceSetup: true,
  viewFamilyFinance: true,
  manageIncomes: true,
  managePlans: true,
  recordFamilyTransaction: true,
  recordPersonalTransaction: false,
  monitorChildren: true,
  viewChildReports: true,
  viewNotifications: true,
};
const PASANGAN_PERMISSIONS = {
  manageFamily: false,
  editFinanceSetup: false,
  viewFamilyFinance: true,
  manageIncomes: true,
  managePlans: true,
  recordFamilyTransaction: true,
  recordPersonalTransaction: false,
  monitorChildren: false,
  viewChildReports: true,
  viewNotifications: true,
};
const ANAK_PERMISSIONS = {
  manageFamily: false,
  editFinanceSetup: false,
  viewFamilyFinance: false,
  manageIncomes: false,
  managePlans: false,
  recordFamilyTransaction: false,
  recordPersonalTransaction: true,
  monitorChildren: false,
  viewChildReports: false,
  viewNotifications: false,
};

async function sql(query: string, params: unknown[] = []): Promise<void> {
  await s.ctx.dataSource.query(query, params);
}

async function detailOf(token: string): Promise<Record<string, any>> {
  return expectOk(await call('get', '/families/me', { token }), 200);
}

async function childDashboardOf(token: string): Promise<Record<string, any>> {
  return expectOk(await call('get', '/dashboard/child', { token }), 200);
}

async function dashboardOf(token: string): Promise<Record<string, any>> {
  return expectOk(await call('get', '/dashboard', { token }), 200);
}

interface InviteView {
  id: string;
  code: string;
  role: 'pasangan' | 'anak';
  roleLabel: string;
  familyId: string;
  createdById: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  usedById: string | null;
  status: 'active' | 'used' | 'expired';
}

async function createInvite(
  token: string,
  body: Record<string, unknown> = {},
): Promise<InviteView> {
  return expectOk(
    await call('post', '/families/invites', { token, body }),
    201,
  );
}

async function listInvites(token: string): Promise<InviteView[]> {
  const data = expectOk(
    await call('get', '/families/invites', { token }),
    200,
  );
  expect(Array.isArray(data)).toBe(true);
  return data;
}

function expectPreviewRejected(
  data: Record<string, any>,
  reason: string,
  message: string,
  code: string | null = null,
): void {
  expect(data).toMatchObject({
    valid: false,
    reason,
    message,
    role: null,
    roleLabel: null,
    familyId: null,
    familyName: null,
    ownerName: null,
    ownerEmail: null,
    expiresAt: null,
  });
  if (code !== null) expect(data.code).toBe(code);
  else expect(typeof data.code).toBe('string');
}

function expectEmptyFamilyDashboard(data: Record<string, any>): void {
  expect(data.month).toBe(s.month);
  expect(data.budget).toEqual({
    baseSisa: 0,
    extra: 0,
    planAllocation: 0,
    beforePlan: 0,
    unallocated: 0,
    overAllocated: false,
    limit: 0,
  });
  expect(data.totals).toEqual({ primer: 0, sekunder: 0, tersier: 0, total: 0, used: 0 });
  expect(data.usage).toEqual({
    used: 0,
    limit: 0,
    ratio: 0,
    percent: 0,
    remaining: 0,
    status: 'aman',
    statusLabel: 'Aman',
  });
  expect(data.remaining).toBe(0);
  expect(data.setup).toBeNull();
  expect(data.insight).toBeNull();
  expect(data.targetPlan).toBeNull();
  expect(data.recentTransactions).toEqual([]);
  expect(data.tip).toBe(
    'Batas belanja belum ada. Lengkapi Pengaturan Keuangan dulu.',
  );
  expect(data.notifications).toMatchObject({
    month: s.month,
    unreadCount: 1,
    total: 1,
  });
  expect(data.notifications.items[0]).toMatchObject({
    id: `empty-${s.month}`,
    title: 'Lengkapi pengaturan keuangan',
    level: 'info',
    actionTab: null,
    read: false,
    readAt: null,
  });
}

describe('Keluarga - detail & anggota', () => {
  it('GET /families/me menampilkan detail keluarga dan anggota berurutan untuk tiap peran', async () => {
    const members = await membersOf(s.ilyas.token);
    expect(members.map((m) => m.email)).toEqual([
      ILYAS_EMAIL,
      SITI_EMAIL,
      ANDI_EMAIL,
    ]);
    for (const member of members) {
      expect(member.id).toMatch(UUID_RE);
      expect(member.userId).toMatch(UUID_RE);
      expect(typeof member.joinedAt).toBe('string');
      expect(new Date(member.joinedAt).toString()).not.toBe('Invalid Date');
    }
    expect(members[0]).toMatchObject({
      userId: s.ilyas.user.id,
      name: 'Ilyas',
      email: ILYAS_EMAIL,
      role: 'kepala',
      roleLabel: 'Kepala Keluarga',
      allowance: 0,
      isOwner: true,
      isMe: true,
    });
    expect(members[1]).toMatchObject({
      userId: s.siti.user.id,
      name: 'Siti Santoso',
      email: SITI_EMAIL,
      role: 'pasangan',
      roleLabel: 'Pasangan',
      allowance: 0,
      isOwner: false,
      isMe: false,
    });
    expect(members[2]).toMatchObject({
      userId: s.andi.user.id,
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'anak',
      roleLabel: 'Anak',
      allowance: 1_000_000,
      isOwner: false,
      isMe: false,
    });

    const forIlyas = await detailOf(s.ilyas.token);
    expect(forIlyas).toMatchObject({
      id: s.ilyas.user.familyId,
      spaceId: ILYAS_EMAIL,
      name: 'Keluarga Ilyas',
      owner: { id: s.ilyas.user.id, name: 'Ilyas', email: ILYAS_EMAIL },
      myRole: 'kepala',
      myRoleLabel: 'Kepala Keluarga',
      myAllowance: 0,
      memberCount: 3,
      members,
    });
    expect(typeof forIlyas.createdAt).toBe('string');

    const forSiti = await detailOf(s.siti.token);
    expect(forSiti).toMatchObject({
      id: s.ilyas.user.familyId,
      spaceId: ILYAS_EMAIL,
      name: 'Keluarga Ilyas',
      owner: { id: s.ilyas.user.id, name: 'Ilyas', email: ILYAS_EMAIL },
      myRole: 'pasangan',
      myRoleLabel: 'Pasangan',
      myAllowance: 0,
      memberCount: 3,
    });
    expect(forSiti.members.map((m: { email: string; isMe: boolean }) => [m.email, m.isMe])).toEqual([
      [ILYAS_EMAIL, false],
      [SITI_EMAIL, true],
      [ANDI_EMAIL, false],
    ]);
    expect(await membersOf(s.siti.token)).toEqual(forSiti.members);

    const forAndi = await detailOf(s.andi.token);
    expect(forAndi).toMatchObject({
      myRole: 'anak',
      myRoleLabel: 'Anak',
      myAllowance: 1_000_000,
      memberCount: 3,
    });
    expect(await membersOf(s.andi.token)).toEqual(forAndi.members);

    expectError(
      await call('get', '/families/me'),
      401,
      'Token autentikasi wajib dikirim',
    );
  });

  it('rename keluarga: Kepala Keluarga berhasil, Pasangan/Anak ditolak, validasi 400', async () => {
    for (const session of [s.siti, s.andi]) {
      expectError(
        await call('patch', '/families/me', {
          token: session.token,
          body: { name: 'Keluarga Lain' },
        }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
    }
    expectError(
      await call('get', '/families/invites', { token: s.andi.token }),
      403,
      KEPALA_ONLY_MESSAGE,
    );

    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['kosong', { name: '   ' }, 'Nama keluarga wajib diisi'],
      ['tidak dikirim', {}, 'Nama keluarga wajib diisi'],
      ['bukan teks', { name: 123 }, 'Nama keluarga wajib diisi'],
      ['terlalu panjang', { name: 'a'.repeat(121) }, 'Nama keluarga maksimal 120 karakter'],
      ['field asing', { name: 'Keluarga Ilyas', extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of cases) {
      const res = await call('patch', '/families/me', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    const renamed = expectOk(
      await call('patch', '/families/me', {
        token: s.ilyas.token,
        body: { name: '  Keluarga Besar Ilyas  ' },
      }),
      200,
    );
    expect(renamed).toMatchObject({
      id: s.ilyas.user.familyId,
      name: 'Keluarga Besar Ilyas',
      spaceId: ILYAS_EMAIL,
      memberCount: 3,
      myRole: 'kepala',
    });
    expect(renamed.members).toEqual(await membersOf(s.ilyas.token));

    expect((await authMe(s.ilyas.token)).familyName).toBe('Keluarga Besar Ilyas');
    expect((await authMe(s.siti.token)).familyName).toBe('Keluarga Besar Ilyas');
    expect((await authMe(s.andi.token)).familyName).toBe('Keluarga Besar Ilyas');
    const dash = await dashboardOf(s.siti.token);
    expect(dash.targetPlan.name).toBe('Liburan Keluarga');
  });

  it('mengatur jatah Anak langsung memperbarui Beranda Anak (punya jatah / 0 / hampir habis)', async () => {
    const andiMember = await memberByEmail(s.ilyas.token, ANDI_EMAIL);
    const sitiMember = await memberByEmail(s.ilyas.token, SITI_EMAIL);

    const raised = expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/allowance`, {
        token: s.ilyas.token,
        body: { allowance: 1_500_000 },
      }),
      200,
    );
    expect(raised).toEqual({
      ...andiMember,
      allowance: 1_500_000,
    });
    expect(raised).toMatchObject({
      id: andiMember.id,
      userId: s.andi.user.id,
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'anak',
      roleLabel: 'Anak',
      allowance: 1_500_000,
      isOwner: false,
      isMe: false,
    });
    expect((await authMe(s.andi.token)).allowance).toBe(1_500_000);

    const withRaised = await childDashboardOf(s.andi.token);
    expect(withRaised).toMatchObject({
      allowance: 1_500_000,
      hasJatah: true,
      used: 450_000,
      remaining: 1_050_000,
      alert: null,
      usage: {
        used: 450_000,
        limit: 1_500_000,
        percent: 30,
        remaining: 1_050_000,
        status: 'aman',
            statusLabel: 'Aman',
      },
    });
    expect(typeof withRaised.tip).toBe('string');
    expect(withRaised.member.allowance).toBe(1_500_000);

    // Jatah 0 = belum ditetapkan: hasJatah false, alert info, sisa 0.
    const zeroed = expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/allowance`, {
        token: s.ilyas.token,
        body: { allowance: 0 },
      }),
      200,
    );
    expect(zeroed.allowance).toBe(0);
    expect((await authMe(s.andi.token)).allowance).toBe(0);
    const withoutJatah = await childDashboardOf(s.andi.token);
    expect(withoutJatah).toMatchObject({
      allowance: 0,
      hasJatah: false,
      used: 450_000,
      remaining: 0,
      needs: 422_000,
      wants: 28_000,
      alert: {
        level: 'info',
        status: null,
        label: null,
        message: 'Jatah belum ditetapkan oleh Kepala Keluarga.',
      },
      tip: null,
      usage: {
        used: 450_000,
        limit: 0,
        percent: 100,
        remaining: -450_000,
        status: 'melebihi',
        statusLabel: 'Melebihi 100%',
      },
    });
    expect(withoutJatah.member).toMatchObject({
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'anak',
      allowance: 0,
    });

    // Jatah 500.000 -> pemakaian 90% (merah) dengan kotak peringatan danger.
    expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/allowance`, {
        token: s.ilyas.token,
        body: { allowance: 500_000 },
      }),
      200,
    );
    const tight = await childDashboardOf(s.andi.token);
    expect(tight).toMatchObject({
      allowance: 500_000,
      hasJatah: true,
      remaining: 50_000,
      alert: {
        level: 'danger',
        status: 'merah',
        label: 'Merah 90%',
        message: 'Pengeluaranmu sudah 90% dari jatah dan hampir habis.',
      },
      usage: {
        used: 450_000,
        limit: 500_000,
        percent: 90,
        remaining: 50_000,
        status: 'merah',
      },
    });
    expect(typeof tight.tip).toBe('string');
    expect((await detailOf(s.andi.token)).myAllowance).toBe(500_000);

    // Jatah hanya untuk Anak.
    for (const target of [sitiMember, (await membersOf(s.ilyas.token))[0]]) {
      expectError(
        await call('patch', `/families/me/members/${target.id}/allowance`, {
          token: s.ilyas.token,
          body: { allowance: 100_000 },
        }),
        400,
        'Jatah hanya dapat diatur untuk anggota dengan peran Anak',
        target.email,
      );
    }

    const validation: Array<[string, Record<string, unknown>, string]> = [
      ['negatif', { allowance: -1 }, 'Jatah tidak boleh negatif'],
      ['desimal', { allowance: 10.5 }, 'Jatah harus berupa bilangan bulat'],
      ['teks', { allowance: '100000' }, 'Jatah harus berupa bilangan bulat'],
      ['tidak dikirim', {}, 'Jatah harus berupa bilangan bulat'],
      ['terlalu besar', { allowance: 1_000_000_000_001 }, 'Jatah terlalu besar'],
      ['field asing', { allowance: 1_000, extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of validation) {
      const res = await call('patch', `/families/me/members/${andiMember.id}/allowance`, {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }
    expect((await authMe(s.andi.token)).allowance).toBe(500_000);

    for (const session of [s.siti, s.andi]) {
      expectError(
        await call('patch', `/families/me/members/${andiMember.id}/allowance`, {
          token: session.token,
          body: { allowance: 100_000 },
        }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
    }

    expectError(
      await call('patch', `/families/me/members/${MISSING_UUID}/allowance`, {
        token: s.ilyas.token,
        body: { allowance: 100_000 },
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    expectError(
      await call('patch', '/families/me/members/bukan-uuid/allowance', {
        token: s.ilyas.token,
        body: { allowance: 100_000 },
      }),
      404,
      'id tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    const outsiderMember = (await membersOf(outsider.token))[0];
    expectError(
      await call('patch', `/families/me/members/${outsiderMember.id}/allowance`, {
        token: s.ilyas.token,
        body: { allowance: 100_000 },
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
  });

  it('mengubah peran Anak <-> Pasangan: jatah direset saat peran berubah & hak akses langsung berlaku', async () => {
    const andiMember = await memberByEmail(s.ilyas.token, ANDI_EMAIL);

    // Peran sama tidak mengubah apa pun (jatah 1.000.000 tetap).
    const same = expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/role`, {
        token: s.ilyas.token,
        body: { role: 'anak' },
      }),
      200,
    );
    expect(same).toMatchObject({ role: 'anak', roleLabel: 'Anak', allowance: 1_000_000 });
    expect((await authMe(s.andi.token)).allowance).toBe(1_000_000);

    // Anak -> Pasangan: jatah dihapus, langsung bisa membuka Beranda keluarga.
    const asPasangan = expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/role`, {
        token: s.ilyas.token,
        body: { role: 'pasangan' },
      }),
      200,
    );
    expect(asPasangan).toMatchObject({
      id: andiMember.id,
      userId: s.andi.user.id,
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'pasangan',
      roleLabel: 'Pasangan',
      allowance: 0,
      isOwner: false,
      isMe: false,
    });
    const andiAsPasangan = await authMe(s.andi.token);
    expect(andiAsPasangan).toMatchObject({
      role: 'pasangan',
      familyId: s.ilyas.user.familyId,
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
      allowance: 0,
      isOwner: false,
      isInFamily: true,
      permissions: PASANGAN_PERMISSIONS,
    });
    const familyDash = await dashboardOf(s.andi.token);
    expect(familyDash.usage).toMatchObject({ used: 1_050_000, percent: 70, status: 'waspada' });
    expect(familyDash.targetPlan.name).toBe('Liburan Keluarga');
    expectError(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );
    expect((await detailOf(s.andi.token)).myRole).toBe('pasangan');
    const summary = expectOk(
      await call('get', '/analysis/summary', { token: s.andi.token }),
      200,
    );
    expect(summary.totals.total).toBe(3_450_000);

    // Pasangan -> Anak lagi: jatah tetap 0 (tidak otomatis kembali).
    const backToAnak = expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/role`, {
        token: s.ilyas.token,
        body: { role: 'anak' },
      }),
      200,
    );
    expect(backToAnak).toMatchObject({ role: 'anak', roleLabel: 'Anak', allowance: 0 });
    const andiAsAnak = await authMe(s.andi.token);
    expect(andiAsAnak).toMatchObject({
      role: 'anak',
      familyName: 'Keluarga Ilyas',
      allowance: 0,
      permissions: ANAK_PERMISSIONS,
    });
    expectError(
      await call('get', '/dashboard', { token: s.andi.token }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.',
    );
    const child = await childDashboardOf(s.andi.token);
    expect(child).toMatchObject({
      allowance: 0,
      hasJatah: false,
      remaining: 0,
      alert: { level: 'info', message: 'Jatah belum ditetapkan oleh Kepala Keluarga.' },
    });
    expect((await detailOf(s.andi.token)).myAllowance).toBe(0);

    // Jatah diatur lalu peran sama diulang -> jatah tidak direset.
    expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/allowance`, {
        token: s.ilyas.token,
        body: { allowance: 200_000 },
      }),
      200,
    );
    const repeated = expectOk(
      await call('patch', `/families/me/members/${andiMember.id}/role`, {
        token: s.ilyas.token,
        body: { role: 'anak' },
      }),
      200,
    );
    expect(repeated.allowance).toBe(200_000);

    // Kepala Keluarga tidak dapat diubah perannya.
    const ilyasMember = (await membersOf(s.ilyas.token))[0];
    expectError(
      await call('patch', `/families/me/members/${ilyasMember.id}/role`, {
        token: s.ilyas.token,
        body: { role: 'pasangan' },
      }),
      400,
      'Peran Kepala Keluarga tidak dapat diubah',
    );
    expect((await authMe(s.ilyas.token)).role).toBe('kepala');

    const validation: Array<[string, Record<string, unknown>, string]> = [
      ['kepala', { role: 'kepala' }, 'Peran harus pasangan atau anak'],
      ['tidak dikenal', { role: 'tamu' }, 'Peran harus pasangan atau anak'],
      ['tidak dikirim', {}, 'Peran harus pasangan atau anak'],
      ['field asing', { role: 'anak', allowance: 5 }, 'allowance'],
    ];
    for (const [label, body, expected] of validation) {
      const res = await call('patch', `/families/me/members/${andiMember.id}/role`, {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    for (const session of [s.siti, s.andi]) {
      expectError(
        await call('patch', `/families/me/members/${andiMember.id}/role`, {
          token: session.token,
          body: { role: 'pasangan' },
        }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
    }
    expectError(
      await call('patch', `/families/me/members/${MISSING_UUID}/role`, {
        token: s.ilyas.token,
        body: { role: 'anak' },
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    expectError(
      await call('patch', '/families/me/members/bukan-uuid/role', {
        token: s.ilyas.token,
        body: { role: 'anak' },
      }),
      404,
      'id tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    const outsiderMember = (await membersOf(outsider.token))[0];
    expectError(
      await call('patch', `/families/me/members/${outsiderMember.id}/role`, {
        token: s.ilyas.token,
        body: { role: 'anak' },
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
  });

  it('mengeluarkan Pasangan: Siti kembali ke ruang pribadi sebagai Kepala Keluarga, data keluarga Ilyas utuh', async () => {
    const ilyasMember = (await membersOf(s.ilyas.token))[0];
    const sitiMember = await memberByEmail(s.ilyas.token, SITI_EMAIL);
    const andiMember = await memberByEmail(s.ilyas.token, ANDI_EMAIL);

    expectError(
      await call('delete', `/families/me/members/${ilyasMember.id}`, {
        token: s.ilyas.token,
      }),
      400,
      'Kepala Keluarga tidak dapat dihapus dari keluarganya',
    );
    for (const session of [s.siti, s.andi]) {
      expectError(
        await call('delete', `/families/me/members/${sitiMember.id}`, {
          token: session.token,
        }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
    }

    expect(
      expectOk(
        await call('delete', `/families/me/members/${sitiMember.id}`, {
          token: s.ilyas.token,
        }),
        200,
      ),
    ).toBeNull();

    // Daftar anggota keluarga Ilyas tinggal 2.
    const afterRemove = await detailOf(s.ilyas.token);
    expect(afterRemove.memberCount).toBe(2);
    expect(afterRemove.members.map((m: { email: string }) => m.email)).toEqual([
      ILYAS_EMAIL,
      ANDI_EMAIL,
    ]);

    // Siti kembali ke keluarga pribadinya sebagai Kepala Keluarga.
    const sitiUser = await authMe(s.siti.token);
    expect(sitiUser).toMatchObject({
      id: s.siti.user.id,
      name: 'Siti Santoso',
      email: SITI_EMAIL,
      role: 'kepala',
      familyId: s.siti.user.ownFamilyId,
      ownFamilyId: s.siti.user.ownFamilyId,
      familyName: 'Keluarga Siti',
      spaceId: SITI_EMAIL,
      spaceOwnerName: 'Siti Santoso',
      ownSpaceId: SITI_EMAIL,
      allowance: 0,
      isOwner: true,
      isInFamily: false,
      setupDone: false,
      permissions: KEPALA_PERMISSIONS,
    });
    expect(sitiUser.familyId).not.toBe(s.ilyas.user.familyId);

    const sitiDetail = await detailOf(s.siti.token);
    expect(sitiDetail).toMatchObject({
      id: s.siti.user.ownFamilyId,
      name: 'Keluarga Siti',
      spaceId: SITI_EMAIL,
      myRole: 'kepala',
      myRoleLabel: 'Kepala Keluarga',
      myAllowance: 0,
      memberCount: 1,
      owner: { id: s.siti.user.id, name: 'Siti Santoso', email: SITI_EMAIL },
    });
    expect(sitiDetail.members).toHaveLength(1);
    expect(sitiDetail.members[0]).toMatchObject({
      userId: s.siti.user.id,
      email: SITI_EMAIL,
      role: 'kepala',
      allowance: 0,
      isOwner: true,
      isMe: true,
    });

    // Ruang pribadi Siti kosong: belum ada pengaturan, plan, transaksi.
    expect(
      expectOk(await call('get', '/finance/setup', { token: s.siti.token }), 200),
    ).toBeNull();
    expectEmptyFamilyDashboard(await dashboardOf(s.siti.token));
    const plans = expectOk(
      await call('get', '/plans', { token: s.siti.token }),
      200,
    );
    expect(plans.items).toEqual([]);
    expect(plans.savingAdvice).toBeNull();
    expect(plans.budget.limit).toBe(0);
    expect(plans.usage.used).toBe(0);
    const txs = expectOk(
      await call('get', '/transactions', { token: s.siti.token }),
      200,
    );
    expect(txs).toEqual({ items: [], total: 0, limit: 100, offset: 0 });
    const incomes = expectOk(
      await call('get', '/incomes', { token: s.siti.token }),
      200,
    );
    expect(incomes.total).toBe(0);
    expectError(
      await call('get', '/dashboard/child', { token: s.siti.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );

    // Data keluarga Ilyas tidak berubah/terhapus.
    const ilyasDash = await dashboardOf(s.ilyas.token);
    expect(ilyasDash.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_500_000,
      percent: 70,
      status: 'waspada',
    });
    const ilyasTx = expectOk(
      await call('get', '/transactions', { token: s.ilyas.token }),
      200,
    );
    expect(ilyasTx.total).toBe(10);
    expect(
      ilyasTx.items.filter(
        (tx: { authorEmail: string }) => tx.authorEmail === SITI_EMAIL,
      ),
    ).toHaveLength(6);
    const andiTx = expectOk(
      await call('get', `/transactions?memberEmail=${ANDI_EMAIL}`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(andiTx.total).toBe(4);

    // Login ulang Siti tetap di keluarga pribadinya.
    const relogin = await loginAs(SITI_EMAIL);
    expect(relogin.user).toMatchObject({
      role: 'kepala',
      familyName: 'Keluarga Siti',
      isOwner: true,
      setupDone: false,
    });

    // Anggota sudah tidak ada / bukan anggota keluarga Ilyas.
    expectError(
      await call('delete', `/families/me/members/${sitiMember.id}`, {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    const outsider = await registerUser('Orang Luar', 'orang.luar@example.com');
    const outsiderMember = (await membersOf(outsider.token))[0];
    expectError(
      await call('delete', `/families/me/members/${outsiderMember.id}`, {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    expectError(
      await call('delete', `/families/me/members/${MISSING_UUID}`, {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );
    expectError(
      await call('delete', '/families/me/members/bukan-uuid', {
        token: s.ilyas.token,
      }),
      404,
      'id tidak ditemukan',
    );
    // andiMember tetap anggota; pastikan tidak ikut terhapus.
    expect(await memberByEmail(s.ilyas.token, ANDI_EMAIL)).toMatchObject({
      id: andiMember.id,
    });
  });

  it('mengeluarkan Anak: transaksi pribadinya tetap tersimpan di ruang lama, Andi jadi Kepala Keluarga', async () => {
    const before = expectOk(
      await call('get', `/transactions?memberEmail=${ANDI_EMAIL}`, {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(before.total).toBe(4);
    const andiTx = before.items[0];
    const andiMember = await memberByEmail(s.ilyas.token, ANDI_EMAIL);

    expect(
      expectOk(
        await call('delete', `/families/me/members/${andiMember.id}`, {
          token: s.ilyas.token,
        }),
        200,
      ),
    ).toBeNull();

    const detail = await detailOf(s.ilyas.token);
    expect(detail.memberCount).toBe(2);
    expect(detail.members.map((m: { email: string }) => m.email)).toEqual([
      ILYAS_EMAIL,
      SITI_EMAIL,
    ]);
    expectError(
      await call('get', `/transactions?memberEmail=${ANDI_EMAIL}`, {
        token: s.ilyas.token,
      }),
      404,
      'Anggota keluarga tidak ditemukan',
    );

    // Transaksi pribadi Andi tidak dihapus dan tetap bisa dibaca keluarga lama.
    const still = expectOk(
      await call('get', `/transactions/${andiTx.id}`, { token: s.ilyas.token }),
      200,
    );
    expect(still).toMatchObject({
      id: andiTx.id,
      name: andiTx.name,
      amount: andiTx.amount,
      isPersonal: true,
      authorEmail: ANDI_EMAIL,
    });
    const ilyasTx = expectOk(
      await call('get', '/transactions', { token: s.ilyas.token }),
      200,
    );
    expect(ilyasTx.total).toBe(10);

    // Andi kembali ke keluarga pribadinya sebagai Kepala Keluarga.
    const andiUser = await authMe(s.andi.token);
    expect(andiUser).toMatchObject({
      id: s.andi.user.id,
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'kepala',
      familyId: s.andi.user.ownFamilyId,
      ownFamilyId: s.andi.user.ownFamilyId,
      familyName: 'Keluarga Andi',
      spaceId: ANDI_EMAIL,
      spaceOwnerName: 'Andi Santoso',
      ownSpaceId: ANDI_EMAIL,
      allowance: 0,
      isOwner: true,
      isInFamily: false,
      setupDone: false,
      permissions: KEPALA_PERMISSIONS,
    });
    expect(andiUser.familyId).not.toBe(s.ilyas.user.familyId);

    // Ruang pribadi Andi belum punya data; transaksi pribadi lama tidak terbawa.
    const ownDash = await dashboardOf(s.andi.token);
    expect(ownDash.setup).toBeNull();
    expect(ownDash.usage).toMatchObject({ used: 0, limit: 0, status: 'aman' });
    expect(ownDash.recentTransactions).toEqual([]);
    const ownTx = expectOk(
      await call('get', '/transactions', { token: s.andi.token }),
      200,
    );
    expect(ownTx.total).toBe(0);
    expectError(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );

    // Sebagai Kepala Keluarga baru, Andi mencatat transaksi keluarga di ruangnya sendiri.
    const created = expectOk(
      await call('post', '/transactions', {
        token: s.andi.token,
        body: { name: 'Jajan es krim', amount: 5_000, kategori: 'sekunder' },
      }),
      201,
    );
    expect(created).toMatchObject({
      familyId: s.andi.user.ownFamilyId,
      name: 'Jajan es krim',
      amount: 5_000,
      isPersonal: false,
      authorEmail: ANDI_EMAIL,
    });
    const ownTxAfter = expectOk(
      await call('get', '/transactions', { token: s.andi.token }),
      200,
    );
    expect(ownTxAfter.total).toBe(1);
    // Data keluarga Ilyas tetap 10 transaksi.
    expect(
      (expectOk(await call('get', '/transactions', { token: s.ilyas.token }), 200)).total,
    ).toBe(10);
  });

  it('keluar dari keluarga: Pasangan & Anak kembali ke ruang pribadi, Kepala Keluarga ditolak', async () => {
    expectError(
      await call('post', '/families/leave', { token: s.ilyas.token }),
      400,
      'Kepala Keluarga tidak dapat keluar dari keluarganya',
    );
    expectError(
      await call('post', '/families/leave'),
      401,
      'Token autentikasi wajib dikirim',
    );

    const sitiLeft = expectOk(
      await call('post', '/families/leave', { token: s.siti.token }),
      200,
    );
    expect(sitiLeft).toMatchObject({
      id: s.siti.user.id,
      name: 'Siti Santoso',
      email: SITI_EMAIL,
      role: 'kepala',
      familyId: s.siti.user.ownFamilyId,
      ownFamilyId: s.siti.user.ownFamilyId,
      familyName: 'Keluarga Siti',
      spaceId: SITI_EMAIL,
      spaceOwnerName: 'Siti Santoso',
      ownSpaceId: SITI_EMAIL,
      allowance: 0,
      isOwner: true,
      isInFamily: false,
      setupDone: false,
      permissions: KEPALA_PERMISSIONS,
    });
    expect(await authMe(s.siti.token)).toEqual(sitiLeft);
    // Sudah menjadi Kepala Keluarga -> tidak dapat keluar lagi.
    expectError(
      await call('post', '/families/leave', { token: s.siti.token }),
      400,
      'Kepala Keluarga tidak dapat keluar dari keluarganya',
    );
    expectEmptyFamilyDashboard(await dashboardOf(s.siti.token));

    const afterSiti = await detailOf(s.ilyas.token);
    expect(afterSiti.memberCount).toBe(2);
    expect(afterSiti.members.map((m: { email: string }) => m.email)).toEqual([
      ILYAS_EMAIL,
      ANDI_EMAIL,
    ]);
    expect((await dashboardOf(s.ilyas.token)).usage.used).toBe(1_050_000);

    const andiLeft = expectOk(
      await call('post', '/families/leave', { token: s.andi.token }),
      200,
    );
    expect(andiLeft).toMatchObject({
      id: s.andi.user.id,
      name: 'Andi Santoso',
      email: ANDI_EMAIL,
      role: 'kepala',
      familyId: s.andi.user.ownFamilyId,
      familyName: 'Keluarga Andi',
      spaceId: ANDI_EMAIL,
      allowance: 0,
      isOwner: true,
      isInFamily: false,
      setupDone: false,
      permissions: KEPALA_PERMISSIONS,
    });
    expectError(
      await call('post', '/families/leave', { token: s.andi.token }),
      400,
      'Kepala Keluarga tidak dapat keluar dari keluarganya',
    );
    const afterAndi = await detailOf(s.ilyas.token);
    expect(afterAndi.memberCount).toBe(1);
    expect(afterAndi.members[0]).toMatchObject({
      email: ILYAS_EMAIL,
      role: 'kepala',
      isOwner: true,
      isMe: true,
    });
    // Keluarga Ilyas tetap utuh.
    const ilyasDash = await dashboardOf(s.ilyas.token);
    expect(ilyasDash.usage).toMatchObject({ used: 1_050_000, limit: 1_500_000 });
    expect(
      (expectOk(await call('get', '/transactions', { token: s.ilyas.token }), 200)).total,
    ).toBe(10);
  });
});

describe('Undangan - kelola kode', () => {
  it('Kepala Keluarga membuat kode undangan SMART-XXXXX (default pasangan & peran Anak)', async () => {
    const before = Date.now();
    const first = await createInvite(s.ilyas.token, {});
    const after = Date.now();

    expect(first.id).toMatch(UUID_RE);
    expect(first.code).toMatch(CODE_RE);
    expect(first).toMatchObject({
      role: 'pasangan',
      roleLabel: 'Pasangan',
      familyId: s.ilyas.user.familyId,
      createdById: s.ilyas.user.id,
      usedAt: null,
      usedById: null,
      status: 'active',
    });
    const createdAt = new Date(first.createdAt).getTime();
    const expiresAt = new Date(first.expiresAt).getTime();
    expect(createdAt).toBeGreaterThanOrEqual(before - 1000);
    expect(createdAt).toBeLessThanOrEqual(after + 1000);
    const ttl = expiresAt - createdAt;
    expect(Math.abs(ttl - 7 * 24 * 60 * 60 * 1000)).toBeLessThan(10_000);

    const second = await createInvite(s.ilyas.token, { role: 'anak' });
    expect(second.code).toMatch(CODE_RE);
    expect(second.code).not.toBe(first.code);
    expect(second).toMatchObject({
      role: 'anak',
      roleLabel: 'Anak',
      status: 'active',
    });

    const validation: Array<[string, Record<string, unknown>, string]> = [
      ['kepala', { role: 'kepala' }, 'Peran undangan harus pasangan atau anak'],
      ['tidak dikenal', { role: 'tamu' }, 'Peran undangan harus pasangan atau anak'],
      ['field asing', { role: 'anak', extra: 1 }, 'extra'],
    ];
    for (const [label, body, expected] of validation) {
      const res = await call('post', '/families/invites', {
        token: s.ilyas.token,
        body,
      });
      expectError(res, 400, expected, label);
    }

    for (const session of [s.siti, s.andi]) {
      expectError(
        await call('post', '/families/invites', { token: session.token, body: {} }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
      expectError(
        await call('get', '/families/invites', { token: session.token }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
    }
    expectError(
      await call('post', '/families/invites', { body: {} }),
      401,
      'Token autentikasi wajib dikirim',
    );
  });

  it('daftar undangan menampilkan status active/used/expired dan aturan revoke', async () => {
    const active = await createInvite(s.ilyas.token, { role: 'anak' });
    const used = await createInvite(s.ilyas.token, { role: 'pasangan' });
    const expired = await createInvite(s.ilyas.token, { role: 'anak' });

    const budi = await registerUser('Budi Baru', 'budi.baru@example.com');
    const joined = expectOk(
      await call('post', `/invites/${used.code}/join`, { token: budi.token }),
      200,
    );
    expect(joined.joined).toBe(true);

    await sql("UPDATE invites SET expires_at = NOW() - INTERVAL '1 day' WHERE id = $1", [
      expired.id,
    ]);

    const list = await listInvites(s.ilyas.token);
    expect(list).toHaveLength(3);
    const byId = new Map(list.map((invite) => [invite.id, invite]));
    expect(byId.get(active.id)).toMatchObject({
      code: active.code,
      status: 'active',
      usedAt: null,
      usedById: null,
      familyId: s.ilyas.user.familyId,
    });
    expect(byId.get(used.id)).toMatchObject({
      code: used.code,
      status: 'used',
      usedById: budi.user.id,
      familyId: s.ilyas.user.familyId,
    });
    expect(typeof byId.get(used.id)!.usedAt).toBe('string');
    expect(byId.get(expired.id)).toMatchObject({
      code: expired.code,
      status: 'expired',
      usedAt: null,
      usedById: null,
    });
    // Terbaru lebih dulu.
    for (let i = 1; i < list.length; i++) {
      expect(new Date(list[i - 1].createdAt).getTime()).toBeGreaterThanOrEqual(
        new Date(list[i].createdAt).getTime(),
      );
    }

    // Revoke undangan yang sudah dipakai -> 409.
    expectError(
      await call('delete', `/families/invites/${used.id}`, {
        token: s.ilyas.token,
      }),
      409,
      'Undangan sudah dipakai',
    );

    // Revoke undangan aktif / kedaluwarsa (belum dipakai) -> berhasil.
    expect(
      expectOk(
        await call('delete', `/families/invites/${active.id}`, {
          token: s.ilyas.token,
        }),
        200,
      ),
    ).toBeNull();
    expect(
      expectOk(
        await call('delete', `/families/invites/${expired.id}`, {
          token: s.ilyas.token,
        }),
        200,
      ),
    ).toBeNull();
    expect((await listInvites(s.ilyas.token)).map((invite) => invite.id)).toEqual([
      used.id,
    ]);

    expectError(
      await call('delete', `/families/invites/${active.id}`, {
        token: s.ilyas.token,
      }),
      404,
      'Undangan tidak ditemukan',
    );
    expectError(
      await call('delete', `/families/invites/${MISSING_UUID}`, {
        token: s.ilyas.token,
      }),
      404,
      'Undangan tidak ditemukan',
    );
    expectError(
      await call('delete', '/families/invites/bukan-uuid', {
        token: s.ilyas.token,
      }),
      404,
      'id tidak ditemukan',
    );
    for (const session of [s.siti, budi]) {
      expectError(
        await call('delete', `/families/invites/${used.id}`, {
          token: session.token,
        }),
        403,
        KEPALA_ONLY_MESSAGE,
      );
    }
    // Kepala Keluarga lain tidak dapat mencabut undangan keluarga Ilyas.
    const cici = await registerUser('Cici Lain', 'cici.lain@example.com');
    expectError(
      await call('delete', `/families/invites/${used.id}`, {
        token: cici.token,
      }),
      404,
      'Undangan tidak ditemukan',
    );
  });

  it('pratinjau undangan selalu 200: valid, normalisasi kode, dan seluruh alasan penolakan', async () => {
    const invite = await createInvite(s.ilyas.token, { role: 'anak' });
    const budi = await registerUser('Budi Baru', 'budi.baru@example.com');

    // Valid: kode tidak peka huruf besar/kecil & spasi di awal/akhir.
    const valid = expectOk(
      await call(
        'get',
        `/invites/${encodeURIComponent(` ${invite.code.toLowerCase()} `)}`,
        { token: budi.token },
      ),
      200,
    );
    expect(valid).toEqual({
      valid: true,
      reason: null,
      message: null,
      code: invite.code,
      role: 'anak',
      roleLabel: 'Anak',
      familyId: s.ilyas.user.familyId,
      familyName: 'Keluarga Ilyas',
      ownerName: 'Ilyas',
      ownerEmail: ILYAS_EMAIL,
      expiresAt: invite.expiresAt,
    });

    // Tidak dikenal -> invalid.
    const invalid = expectOk(
      await call('get', '/invites/SMART-zzzzz', { token: budi.token }),
      200,
    );
    expectPreviewRejected(
      invalid,
      'invalid',
      'Kode undangan tidak valid',
      'SMART-ZZZZZ',
    );

    // Milik sendiri -> own_family (Kepala Keluarga pemilik kode).
    const own = expectOk(
      await call('get', `/invites/${invite.code}`, { token: s.ilyas.token }),
      200,
    );
    expectPreviewRejected(
      own,
      'own_family',
      'Kamu tidak bisa memakai kode milik sendiri',
      invite.code,
    );

    // Sudah tergabung di keluarga -> already_member.
    const member = expectOk(
      await call('get', `/invites/${invite.code}`, { token: s.siti.token }),
      200,
    );
    expectPreviewRejected(
      member,
      'already_member',
      'Kamu sudah tergabung di keluarga. Keluar dulu untuk pindah.',
      invite.code,
    );

    // Dipakai (used_at diisi + kedaluwarsa): used lebih diprioritaskan dari expired;
    // own_family & already_member lebih diprioritaskan dari used.
    const second = await createInvite(s.ilyas.token, { role: 'pasangan' });
    const secondMember = expectOk(
      await call('get', `/invites/${second.code}`, { token: s.siti.token }),
      200,
    );
    expectPreviewRejected(
      secondMember,
      'already_member',
      'Kamu sudah tergabung di keluarga. Keluar dulu untuk pindah.',
    );
    await sql(
      "UPDATE invites SET used_at = NOW(), expires_at = NOW() - INTERVAL '1 day' WHERE id = $1",
      [second.id],
    );
    const usedFirst = expectOk(
      await call('get', `/invites/${second.code}`, { token: budi.token }),
      200,
    );
    expectPreviewRejected(
      usedFirst,
      'used',
      'Kode undangan sudah pernah dipakai',
      second.code,
    );
    const ownOverUsed = expectOk(
      await call('get', `/invites/${second.code}`, { token: s.ilyas.token }),
      200,
    );
    expectPreviewRejected(
      ownOverUsed,
      'own_family',
      'Kamu tidak bisa memakai kode milik sendiri',
    );

    // Kedaluwarsa.
    const third = await createInvite(s.ilyas.token, { role: 'anak' });
    await sql("UPDATE invites SET expires_at = NOW() - INTERVAL '1 day' WHERE id = $1", [
      third.id,
    ]);
    const expired = expectOk(
      await call('get', `/invites/${third.code}`, { token: budi.token }),
      200,
    );
    expectPreviewRejected(
      expired,
      'expired',
      'Kode undangan sudah kedaluwarsa',
      third.code,
    );
    const ownOverExpired = expectOk(
      await call('get', `/invites/${third.code}`, { token: s.ilyas.token }),
      200,
    );
    expectPreviewRejected(
      ownOverExpired,
      'own_family',
      'Kamu tidak bisa memakai kode milik sendiri',
    );

    // Keluarga pemilik undangan tidak aktif (Kepala Keluarga tidak di ruangnya).
    // Prioritas: family_inactive sebelum already_member.
    const fourth = await createInvite(s.ilyas.token, { role: 'anak' });
    await sql('UPDATE users SET active_family_id = NULL WHERE email = $1', [
      ILYAS_EMAIL,
    ]);
    const inactive = expectOk(
      await call('get', `/invites/${fourth.code}`, { token: budi.token }),
      200,
    );
    expectPreviewRejected(
      inactive,
      'family_inactive',
      'Keluarga pemilik undangan sudah tidak aktif',
      fourth.code,
    );
    const sitiSeesInactive = expectOk(
      await call('get', `/invites/${fourth.code}`, { token: s.siti.token }),
      200,
    );
    expectPreviewRejected(
      sitiSeesInactive,
      'family_inactive',
      'Keluarga pemilik undangan sudah tidak aktif',
    );
    // own_family lebih diprioritaskan dari family_inactive.
    const ownOverInactive = expectOk(
      await call('get', `/invites/${fourth.code}`, { token: s.ilyas.token }),
      200,
    );
    expectPreviewRejected(
      ownOverInactive,
      'own_family',
      'Kamu tidak bisa memakai kode milik sendiri',
    );

    expectError(
      await call('get', `/invites/${invite.code}`),
      401,
      'Token autentikasi wajib dikirim',
    );
  });
});

describe('Undangan - bergabung ke keluarga', () => {
  it('bergabung sebagai Anak: pindah ruang, setupDone true, transaksi pribadi tidak mengganggu keluarga, kode sekali pakai', async () => {
    const invite = await createInvite(s.ilyas.token, { role: 'anak' });
    const budi = await registerUser('Budi Baru', 'budi.baru@example.com');
    expect(budi.user).toMatchObject({
      role: 'kepala',
      familyName: 'Keluarga Budi',
      ownSpaceId: 'budi.baru@example.com',
      isInFamily: false,
      setupDone: false,
    });
    const ownFamilyId = budi.user.ownFamilyId;
    expect(budi.user.familyId).toBe(ownFamilyId);

    const res = await call(
      'post',
      `/invites/${encodeURIComponent(invite.code.toLowerCase())}/join`,
      { token: budi.token },
    );
    const joined = expectOk(res, 200);
    expect(joined).toMatchObject({
      joined: true,
      role: 'anak',
      roleLabel: 'Anak',
      familyId: s.ilyas.user.familyId,
      familyName: 'Keluarga Ilyas',
      ownerName: 'Ilyas',
      ownerEmail: ILYAS_EMAIL,
    });
    expect(joined.user).toMatchObject({
      id: budi.user.id,
      name: 'Budi Baru',
      email: 'budi.baru@example.com',
      role: 'anak',
      familyId: s.ilyas.user.familyId,
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
      spaceOwnerName: 'Ilyas',
      ownSpaceId: 'budi.baru@example.com',
      ownFamilyId,
      allowance: 0,
      isOwner: false,
      isInFamily: true,
      setupDone: true,
    });
    expect(joined.user.permissions).toEqual(ANAK_PERMISSIONS);
    expect(await authMe(budi.token)).toEqual(joined.user);

    // Anggota keluarga Ilyas bertambah & kode tercatat dipakai.
    const members = await membersOf(s.ilyas.token);
    expect(members).toHaveLength(4);
    expect(members[3]).toMatchObject({
      userId: budi.user.id,
      name: 'Budi Baru',
      email: 'budi.baru@example.com',
      role: 'anak',
      roleLabel: 'Anak',
      allowance: 0,
      isOwner: false,
      isMe: false,
    });
    expect(members[3].id).toMatch(UUID_RE);
    const inviteAfter = (await listInvites(s.ilyas.token)).find(
      (item) => item.id === invite.id,
    );
    expect(inviteAfter).toMatchObject({
      status: 'used',
      usedById: budi.user.id,
    });
    expect(typeof inviteAfter!.usedAt).toBe('string');

    // Beranda Anak baru: belum ada jatah, belum ada transaksi.
    const child = await childDashboardOf(budi.token);
    expect(child).toMatchObject({
      allowance: 0,
      hasJatah: false,
      used: 0,
      remaining: 0,
      needs: 0,
      wants: 0,
      totals: { primer: 0, sekunder: 0, tersier: 0, total: 0, used: 0 },
      usage: {
        used: 0,
        limit: 0,
        percent: 0,
        remaining: 0,
        status: 'aman',
        statusLabel: 'Aman',
      },
      insight: { level: 'aman', percent: 0 },
      alert: {
        level: 'info',
        status: null,
        label: null,
        message: 'Jatah belum ditetapkan oleh Kepala Keluarga.',
      },
      tip: null,
      recentTransactions: [],
      member: {
        name: 'Budi Baru',
        email: 'budi.baru@example.com',
        role: 'anak',
        roleLabel: 'Anak',
        allowance: 0,
      },
    });
    expectError(
      await call('get', '/dashboard', { token: budi.token }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.',
    );
    const childAnalysis = expectOk(
      await call('get', '/analysis/child', { token: budi.token }),
      200,
    );
    expect(childAnalysis).toMatchObject({
      allowance: 0,
      hasJatah: false,
      transactionCount: 0,
      topTransactions: [],
    });
    expect(
      expectOk(await call('get', '/transactions', { token: budi.token }), 200),
    ).toEqual({ items: [], total: 0, limit: 100, offset: 0 });

    // Transaksi pribadi Budi tercatat di ruang keluarga Ilyas tetapi tidak mengubah keuangan keluarga.
    const tx = expectOk(
      await call('post', '/transactions', {
        token: budi.token,
        body: { name: 'Jajan kantin', amount: 10_000 },
      }),
      201,
    );
    expect(tx).toMatchObject({
      familyId: s.ilyas.user.familyId,
      name: 'Jajan kantin',
      amount: 10_000,
      kategori: 'sekunder',
      kategoriLabel: 'Sekunder',
      date: s.today,
      authorId: budi.user.id,
      authorEmail: 'budi.baru@example.com',
      authorName: 'Budi Baru',
      isPersonal: true,
    });

    const childAfter = await childDashboardOf(budi.token);
    expect(childAfter).toMatchObject({
      allowance: 0,
      hasJatah: false,
      used: 10_000,
      remaining: 0,
      totals: { primer: 0, sekunder: 10_000, tersier: 0, total: 10_000, used: 10_000 },
      usage: {
        used: 10_000,
        limit: 0,
        percent: 100,
        remaining: -10_000,
        status: 'melebihi',
        statusLabel: 'Melebihi 100%',
      },
      insight: { level: 'merah', percent: 100 },
      alert: { level: 'info', status: null },
      tip: null,
    });
    expect(childAfter.recentTransactions).toHaveLength(1);
    expect(childAfter.recentTransactions[0].name).toBe('Jajan kantin');

    // Kepala Keluarga dapat memantau transaksi pribadi anggota Anak baru.
    const familyView = expectOk(
      await call('get', '/transactions?memberEmail=budi.baru@example.com', {
        token: s.ilyas.token,
      }),
      200,
    );
    expect(familyView.total).toBe(1);
    expect(familyView.items[0]).toMatchObject({
      name: 'Jajan kantin',
      isPersonal: true,
      authorEmail: 'budi.baru@example.com',
    });
    expect(
      (expectOk(await call('get', '/transactions', { token: s.ilyas.token }), 200)).total,
    ).toBe(10);
    const ilyasDash = await dashboardOf(s.ilyas.token);
    expect(ilyasDash.usage).toMatchObject({ used: 1_050_000, limit: 1_500_000 });
    expect(ilyasDash.totals.total).toBe(3_450_000);

    // Kode sekali pakai: Budi sudah tergabung (409), orang lain kena "sudah dipakai" (409).
    expectError(
      await call('post', `/invites/${invite.code}/join`, { token: budi.token }),
      409,
      'Kamu sudah tergabung di keluarga',
    );
    const budiPreview = expectOk(
      await call('get', `/invites/${invite.code}`, { token: budi.token }),
      200,
    );
    expectPreviewRejected(
      budiPreview,
      'already_member',
      'Kamu sudah tergabung di keluarga. Keluar dulu untuk pindah.',
      invite.code,
    );

    const cici = await registerUser('Cici Lain', 'cici.lain@example.com');
    expectError(
      await call('post', `/invites/${invite.code}/join`, { token: cici.token }),
      409,
      'Kode undangan sudah pernah dipakai',
    );
    expect(await authMe(cici.token)).toMatchObject({
      role: 'kepala',
      familyName: 'Keluarga Cici',
      isInFamily: false,
      setupDone: false,
    });
    expect((await membersOf(cici.token)).map((m) => m.email)).toEqual([
      'cici.lain@example.com',
    ]);
    expect(await membersOf(s.ilyas.token)).toHaveLength(4);
  });

  it('bergabung sebagai Pasangan: akses fitur keluarga berlaku, lalu keluar kembali ke ruang pribadi', async () => {
    const invite = await createInvite(s.ilyas.token, { role: 'pasangan' });
    const budi = await registerUser('Budi Baru', 'budi.baru@example.com');

    const joined = expectOk(
      await call('post', `/invites/${invite.code}/join`, { token: budi.token }),
      200,
    );
    expect(joined).toMatchObject({
      joined: true,
      role: 'pasangan',
      roleLabel: 'Pasangan',
      familyId: s.ilyas.user.familyId,
      familyName: 'Keluarga Ilyas',
      ownerName: 'Ilyas',
      ownerEmail: ILYAS_EMAIL,
    });
    expect(joined.user).toMatchObject({
      id: budi.user.id,
      role: 'pasangan',
      familyId: s.ilyas.user.familyId,
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
      spaceOwnerName: 'Ilyas',
      ownSpaceId: 'budi.baru@example.com',
      ownFamilyId: budi.user.ownFamilyId,
      allowance: 0,
      isOwner: false,
      isInFamily: true,
      setupDone: true,
    });
    expect(joined.user.permissions).toEqual(PASANGAN_PERMISSIONS);

    // Akses Pasangan: Beranda, Analisis, Pengaturan Keuangan, Plan, Notifikasi.
    const dash = await dashboardOf(budi.token);
    expect(dash.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_500_000,
      percent: 70,
      status: 'waspada',
    });
    expect(dash.budget.limit).toBe(1_500_000);
    expect(dash.setup.gaji).toBe(8_000_000);
    expect(dash.targetPlan.name).toBe('Liburan Keluarga');
    const summary = expectOk(
      await call('get', '/analysis/summary', { token: budi.token }),
      200,
    );
    expect(summary.totals.total).toBe(3_450_000);
    const setup = expectOk(
      await call('get', '/finance/setup', { token: budi.token }),
      200,
    );
    expect(setup).toMatchObject({ gaji: 8_000_000, sisa: 2_500_000 });
    const plans = expectOk(await call('get', '/plans', { token: budi.token }), 200);
    expect(plans.items).toHaveLength(3);
    expect(plans.savingAdvice).toMatchObject({ kind: 'tujuanLain', amount: 750_000 });
    const notes = expectOk(
      await call('get', '/notifications', { token: budi.token }),
      200,
    );
    expect(notes).toMatchObject({ unreadCount: 1, total: 1 });

    const detail = await detailOf(budi.token);
    expect(detail).toMatchObject({
      id: s.ilyas.user.familyId,
      name: 'Keluarga Ilyas',
      myRole: 'pasangan',
      myRoleLabel: 'Pasangan',
      myAllowance: 0,
      memberCount: 4,
    });
    expect(detail.members[3]).toMatchObject({
      email: 'budi.baru@example.com',
      role: 'pasangan',
      isMe: true,
    });

    // Pasangan tetap tidak boleh mengelola anggota/undangan atau menyimpan pengaturan.
    const andiMember = await memberByEmail(budi.token, ANDI_EMAIL);
    expectError(
      await call('delete', `/families/me/members/${andiMember.id}`, {
        token: budi.token,
      }),
      403,
      KEPALA_ONLY_MESSAGE,
    );
    expectError(
      await call('put', '/finance/setup', {
        token: budi.token,
        body: { gaji: 9_000_000 },
      }),
      403,
      KEPALA_ONLY_MESSAGE,
    );

    // Keluar dari keluarga Ilyas -> kembali ke ruang pribadinya sebagai Kepala Keluarga.
    const left = expectOk(
      await call('post', '/families/leave', { token: budi.token }),
      200,
    );
    expect(left).toMatchObject({
      id: budi.user.id,
      name: 'Budi Baru',
      email: 'budi.baru@example.com',
      role: 'kepala',
      familyId: budi.user.ownFamilyId,
      ownFamilyId: budi.user.ownFamilyId,
      familyName: 'Keluarga Budi',
      spaceId: 'budi.baru@example.com',
      spaceOwnerName: 'Budi Baru',
      ownSpaceId: 'budi.baru@example.com',
      allowance: 0,
      isOwner: true,
      isInFamily: false,
      // Onboarding sudah pernah diselesaikan saat bergabung; keluar tidak meresetnya.
      setupDone: true,
    });
    expect(left.permissions).toEqual(KEPALA_PERMISSIONS);
    expect(await authMe(budi.token)).toEqual(left);
    expectEmptyFamilyDashboard(await dashboardOf(budi.token));
    expect((await detailOf(s.ilyas.token)).memberCount).toBe(3);
    expect((await dashboardOf(s.ilyas.token)).usage.used).toBe(1_050_000);
    // Kode undangan tetap tercatat sudah dipakai.
    const inviteAfter = (await listInvites(s.ilyas.token)).find(
      (item) => item.id === invite.id,
    );
    expect(inviteAfter).toMatchObject({ status: 'used', usedById: budi.user.id });
  });

  it('join ditolak: kode tidak valid/kosong, milik sendiri, sudah tergabung, kedaluwarsa, dipakai, keluarga nonaktif', async () => {
    const invite = await createInvite(s.ilyas.token, {});
    const budi = await registerUser('Budi Baru', 'budi.baru@example.com');
    const cici = await registerUser('Cici Lain', 'cici.lain@example.com');
    const dedi = await registerUser('Dedi Baru', 'dedi.baru@example.com');

    expectError(
      await call('post', `/invites/${invite.code}/join`),
      401,
      'Token autentikasi wajib dikirim',
    );
    expectError(
      await call('post', '/invites/SMART-ZZZZZ/join', { token: budi.token }),
      404,
      'Kode undangan tidak valid',
    );
    expectError(
      await call('post', '/invites/%20/join', { token: budi.token }),
      400,
      'Kode undangan tidak valid',
    );
    expectError(
      await call('post', `/invites/${invite.code}/join`, { token: s.ilyas.token }),
      400,
      'Kamu tidak bisa memakai kode milik sendiri',
    );
    expectError(
      await call('post', `/invites/${invite.code}/join`, { token: s.siti.token }),
      409,
      'Kamu sudah tergabung di keluarga',
    );
    expectError(
      await call('post', `/invites/${invite.code}/join`, { token: s.andi.token }),
      409,
      'Kamu sudah tergabung di keluarga',
    );

    // Cici bergabung ke keluarga Dedi, lalu mencoba kode keluarga Ilyas -> sudah tergabung.
    const dediInvite = await createInvite(dedi.token, {});
    expect(dediInvite.familyId).toBe(dedi.user.familyId);
    const ciciJoined = expectOk(
      await call('post', `/invites/${dediInvite.code}/join`, { token: cici.token }),
      200,
    );
    expect(ciciJoined).toMatchObject({
      joined: true,
      role: 'pasangan',
      familyName: 'Keluarga Dedi',
      ownerEmail: 'dedi.baru@example.com',
    });
    expect(ciciJoined.user).toMatchObject({
      role: 'pasangan',
      familyId: dedi.user.familyId,
      spaceId: 'dedi.baru@example.com',
      isInFamily: true,
      setupDone: true,
    });
    expectError(
      await call('post', `/invites/${invite.code}/join`, { token: cici.token }),
      409,
      'Kamu sudah tergabung di keluarga',
    );
    const ciciPreview = expectOk(
      await call('get', `/invites/${invite.code}`, { token: cici.token }),
      200,
    );
    expectPreviewRejected(
      ciciPreview,
      'already_member',
      'Kamu sudah tergabung di keluarga. Keluar dulu untuk pindah.',
    );
    expect((await detailOf(dedi.token)).memberCount).toBe(2);
    expect((await detailOf(s.ilyas.token)).memberCount).toBe(3);

    // Kedaluwarsa -> 410.
    const expiredInvite = await createInvite(s.ilyas.token, { role: 'anak' });
    await sql("UPDATE invites SET expires_at = NOW() - INTERVAL '1 day' WHERE id = $1", [
      expiredInvite.id,
    ]);
    expectError(
      await call('post', `/invites/${expiredInvite.code}/join`, { token: budi.token }),
      410,
      'Kode undangan sudah kedaluwarsa',
    );

    // Sudah dipakai lebih diprioritaskan dari kedaluwarsa -> 409 "sudah pernah dipakai".
    const usedInvite = await createInvite(s.ilyas.token, { role: 'anak' });
    await sql(
      "UPDATE invites SET used_at = NOW(), expires_at = NOW() - INTERVAL '1 day' WHERE id = $1",
      [usedInvite.id],
    );
    expectError(
      await call('post', `/invites/${usedInvite.code}/join`, { token: budi.token }),
      409,
      'Kode undangan sudah pernah dipakai',
    );

    // Keluarga pemilik undangan tidak aktif -> 409.
    const inactiveInvite = await createInvite(s.ilyas.token, { role: 'anak' });
    await sql('UPDATE users SET active_family_id = NULL WHERE email = $1', [
      ILYAS_EMAIL,
    ]);
    expectError(
      await call('post', `/invites/${inactiveInvite.code}/join`, { token: budi.token }),
      409,
      'Keluarga pemilik undangan sudah tidak aktif',
    );

    // Semua percobaan gagal tidak mengubah keanggotaan siapa pun.
    expect(await authMe(budi.token)).toMatchObject({
      role: 'kepala',
      familyName: 'Keluarga Budi',
      isOwner: true,
      isInFamily: false,
      setupDone: false,
      familyId: budi.user.ownFamilyId,
    });
    expect((await membersOf(budi.token)).map((m) => m.email)).toEqual([
      'budi.baru@example.com',
    ]);
    expect(await authMe(s.siti.token)).toMatchObject({
      role: 'pasangan',
      familyName: 'Keluarga Ilyas',
      familyId: s.ilyas.user.familyId,
    });
    expect(await authMe(s.andi.token)).toMatchObject({
      role: 'anak',
      familyName: 'Keluarga Ilyas',
      allowance: 1_000_000,
    });
  });
});
