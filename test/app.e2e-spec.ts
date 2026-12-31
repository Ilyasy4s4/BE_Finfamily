import { describe, expect, it, vi, afterEach } from 'vitest';
import { OAuth2Client } from 'google-auth-library';
import {
  authMe,
  call,
  expectError,
  expectOk,
  loginAs,
  registerUser,
} from './api-client.js';
import { useSeededSuite } from './suite.js';

const s = useSeededSuite();

const ILYAS_EMAIL = 'ilyas@gmail.com';
const SITI_EMAIL = 'siti.santoso@example.com';
const ANDI_EMAIL = 'gusti@gmail.com';

const PASSWORD_RULES_MESSAGE =
  'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga / Pasangan.';
const ANAK_ONLY_MESSAGE = 'Akses ditolak. Fitur ini hanya untuk Anak.';

describe('Info & kesehatan layanan', () => {
  it('GET /api/v1 mengembalikan info layanan', async () => {
    const data = expectOk(await call('get', ''), 200);
    expect(data).toEqual({
      name: 'FinFamily API',
      version: '1.0.0',
      description: 'Backend API untuk aplikasi FinFamily (Capstone)',
      docs: '/docs',
      apiPrefix: 'api/v1',
      health: 'api/v1/health',
    });
  });

  it('GET /api/v1/health melaporkan layanan & database sehat', async () => {
    const data = expectOk(await call('get', '/health'), 200);
    expect(data).toMatchObject({
      status: 'ok',
      service: 'FinFamily API',
      version: '1.0.0',
      database: 'up',
    });
    expect(typeof data.uptime).toBe('number');
    expect(new Date(data.timestamp).toString()).not.toBe('Invalid Date');
  });

  it('route tidak dikenal -> 404 dengan envelope error', async () => {
    const body = expectError(await call('get', '/tidak-ada'), 404);
    expect(body.path).toBe('/api/v1/tidak-ada');
  });
});

describe('Auth', () => {
  it('login Ilyas (Kepala Keluarga) mengembalikan token & hak akses lengkap', async () => {
    const data = expectOk(
      await call('post', '/auth/login', {
        body: { email: ILYAS_EMAIL, password: 'Keluarga123' },
      }),
      200,
    );
    expect(data).toMatchObject({
      tokenType: 'Bearer',
      expiresIn: '1h',
    });
    expect(typeof data.accessToken).toBe('string');
    expect(data.user).toMatchObject({
      name: 'Ilyas',
      email: ILYAS_EMAIL,
      role: 'kepala',
      familyId: data.user.familyId,
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
      spaceOwnerName: 'Ilyas',
      ownSpaceId: ILYAS_EMAIL,
      allowance: 0,
      isOwner: true,
      isInFamily: true,
      setupDone: true,
    });
    expect(data.user.ownFamilyId).toBe(data.user.familyId);
    expect(data.user.permissions).toEqual({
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
    });
  });

  it('login Siti (Pasangan) & Andi (Anak) memiliki peran dan hak akses berbeda', async () => {
    const siti = await loginAs(SITI_EMAIL);
    expect(siti.user).toMatchObject({
      name: 'Siti Santoso',
      role: 'pasangan',
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
      spaceOwnerName: 'Ilyas',
      ownSpaceId: SITI_EMAIL,
      allowance: 0,
      isOwner: false,
      isInFamily: true,
      setupDone: true,
    });
    expect(siti.user.familyId).toBe(s.ilyas.user.familyId);
    expect(siti.user.familyId).not.toBe(siti.user.ownFamilyId);
    expect(siti.user.permissions).toEqual({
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
    });

    const andi = await loginAs(ANDI_EMAIL);
    expect(andi.user).toMatchObject({
      name: 'Andi Santoso',
      role: 'anak',
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
      ownSpaceId: ANDI_EMAIL,
      allowance: 1_000_000,
      isOwner: false,
      isInFamily: true,
      setupDone: true,
    });
    expect(andi.user.familyId).toBe(s.ilyas.user.familyId);
    expect(andi.user.permissions).toEqual({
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
    });
  });

  it('email login tidak peka huruf besar/kecil & spasi', async () => {
    const res = await call('post', '/auth/login', {
      body: { email: '  ILYAS@Gmail.com ', password: 'Keluarga123' },
    });
    const data = expectOk(res, 200);
    expect(data.user.email).toBe(ILYAS_EMAIL);
  });

  it('GET /auth/me mengembalikan profil pengguna yang login', async () => {
    const me = await authMe(s.siti.token);
    expect(me).toMatchObject({
      email: SITI_EMAIL,
      role: 'pasangan',
      familyName: 'Keluarga Ilyas',
      spaceId: ILYAS_EMAIL,
    });
  });

  it('tanpa token / token rusak -> 401', async () => {
    expectError(await call('get', '/auth/me'), 401, 'Token autentikasi wajib dikirim');
    expectError(
      await call('get', '/auth/me', { headers: { Authorization: 'Basic abc' } }),
      401,
      'Token autentikasi wajib dikirim',
    );
    expectError(
      await call('get', '/auth/me', { token: 'token.palsu.sekali' }),
      401,
      'Token tidak valid atau sudah kedaluwarsa',
    );
  });

  it('login dengan password salah / email tidak terdaftar -> 401', async () => {
    expectError(
      await call('post', '/auth/login', {
        body: { email: ILYAS_EMAIL, password: 'salah-sekali' },
      }),
      401,
      'Email atau password salah',
    );
    expectError(
      await call('post', '/auth/login', {
        body: { email: 'tidakada@example.com', password: 'Keluarga123' },
      }),
      401,
      'Email atau password salah',
    );
  });

  it('validasi login: email tidak valid, password kosong, field asing -> 400', async () => {
    expectError(
      await call('post', '/auth/login', {
        body: { email: 'bukan-email', password: 'x' },
      }),
      400,
      'Format email tidak valid',
    );
    expectError(
      await call('post', '/auth/login', { body: { email: ILYAS_EMAIL } }),
      400,
      'Password wajib diisi',
    );
    expectError(
      await call('post', '/auth/login', {
        body: { email: ILYAS_EMAIL, password: 'x', extra: 1 },
      }),
      400,
      'extra',
    );
  });

  it('registrasi membuat ruang pribadi baru sebagai Kepala Keluarga', async () => {
    const res = await call('post', '/auth/register', {
      body: {
        name: '  Budi Baru  ',
        email: '  Budi.Baru@Example.com ',
        password: 'Rahasia123',
      },
    });
    const data = expectOk(res, 201);
    expect(data).toMatchObject({
      tokenType: 'Bearer',
      expiresIn: '1h',
    });
    expect(data.user).toMatchObject({
      name: 'Budi Baru',
      email: 'budi.baru@example.com',
      role: 'kepala',
      familyName: 'Keluarga Budi',
      spaceId: 'budi.baru@example.com',
      ownSpaceId: 'budi.baru@example.com',
      allowance: 0,
      isOwner: true,
      isInFamily: false,
      setupDone: false,
    });
    expect(data.user.familyId).toBe(data.user.ownFamilyId);
    expect(data.user.permissions.manageFamily).toBe(true);

    const me = await authMe(data.accessToken);
    expect(me.email).toBe('budi.baru@example.com');
    expect(me.familyId).toBe(data.user.familyId);
  });

  it('registrasi email duplikat (tanpa peka huruf besar/kecil) -> 409', async () => {
    expectError(
      await call('post', '/auth/register', {
        body: { name: 'Ilyas Lain', email: 'ILYAS@gmail.com', password: 'Rahasia123' },
      }),
      409,
      'Email sudah terdaftar',
    );
    expectError(
      await call('post', '/auth/register', {
        body: { name: 'Siti Lain', email: SITI_EMAIL, password: 'Rahasia123' },
      }),
      409,
      'Email sudah terdaftar',
    );
  });

  it('validasi registrasi: password pendek, email salah, nama kosong, field asing -> 400', async () => {
    expectError(
      await call('post', '/auth/register', {
        body: { name: 'Budi', email: 'budi@example.com', password: 'pendek' },
      }),
      400,
      'Password minimal 8 karakter',
    );
    expectError(
      await call('post', '/auth/register', {
        body: { name: 'Budi', email: 'bukan-email', password: 'Rahasia123' },
      }),
      400,
      'Format email tidak valid',
    );
    expectError(
      await call('post', '/auth/register', {
        body: { name: '   ', email: 'budi@example.com', password: 'Rahasia123' },
      }),
      400,
      'Nama wajib diisi',
    );
    expectError(
      await call('post', '/auth/register', {
        body: {
          name: 'Budi',
          email: 'budi@example.com',
          password: 'Rahasia123',
          role: 'kepala',
        },
      }),
      400,
      'role',
    );
  });

  it('PATCH /auth/me mengubah nama tampilan', async () => {
    const budi = await registerUser('Budi Baru', 'budi@example.com');
    const updated = expectOk(
      await call('patch', '/auth/me', {
        token: budi.token,
        body: { name: '  Budi Santoso  ' },
      }),
      200,
    );
    expect(updated).toMatchObject({
      id: budi.user.id,
      name: 'Budi Santoso',
      email: 'budi@example.com',
      role: 'kepala',
      familyName: 'Keluarga Budi',
    });

    const me = await authMe(budi.token);
    expect(me.name).toBe('Budi Santoso');

    expectError(
      await call('patch', '/auth/me', {
        token: budi.token,
        body: { name: '   ' },
      }),
      400,
      'Nama wajib diisi',
    );
    expectError(
      await call('patch', '/auth/me', {
        token: budi.token,
        body: { name: 'Budi', email: 'lain@example.com' },
      }),
      400,
      'email',
    );
  });

  it('change-password: password saat ini salah -> 401, field lama ditolak -> 400', async () => {
    const budi = await registerUser('Budi Baru', 'budi@example.com');
    expectError(
      await call('post', '/auth/change-password', {
        token: budi.token,
        body: { currentPassword: 'SalahSekali1', newPassword: 'RahasiaBaru123' },
      }),
      401,
      'Password saat ini salah',
    );
    expectError(
      await call('post', '/auth/change-password', {
        token: budi.token,
        body: { oldPassword: 'Rahasia123', newPassword: 'RahasiaBaru123' },
      }),
      400,
      'oldPassword',
    );
    expectError(
      await call('post', '/auth/change-password', {
        token: budi.token,
        body: { currentPassword: 'Rahasia123', newPassword: 'pendek' },
      }),
      400,
      'Password baru minimal 8 karakter',
    );
  });

  it('change-password: password baru sama -> 409, berhasil -> login pakai password baru', async () => {
    const budi = await registerUser('Budi Baru', 'budi@example.com');
    expectError(
      await call('post', '/auth/change-password', {
        token: budi.token,
        body: { currentPassword: 'Rahasia123', newPassword: 'Rahasia123' },
      }),
      409,
      'Password baru tidak boleh sama dengan password saat ini',
    );

    const changed = expectOk(
      await call('post', '/auth/change-password', {
        token: budi.token,
        body: { currentPassword: 'Rahasia123', newPassword: 'RahasiaBaru123' },
      }),
      200,
    );
    expect(changed).toEqual({ changed: true });

    expectError(
      await call('post', '/auth/login', {
        body: { email: 'budi@example.com', password: 'Rahasia123' },
      }),
      401,
      'Email atau password salah',
    );
    const relogin = await loginAs('budi@example.com', 'RahasiaBaru123');
    expect(relogin.user.email).toBe('budi@example.com');
  });

  it('logout mengembalikan data null; token tetap berlaku (stateless)', async () => {
    const res = await call('post', '/auth/logout', { token: s.ilyas.token });
    expect(expectOk(res, 200)).toBeNull();
    // JWT stateless: klien yang membuang token; server tidak menyimpan daftar cabut.
    const me = await authMe(s.ilyas.token);
    expect(me.email).toBe(ILYAS_EMAIL);
  });
});

describe('Google OAuth', () => {
  const GOOGLE_ID_TOKEN = 'fake-google-id-token';

  const mockVerifyIdToken = (payload: Record<string, unknown>) => {
    const ticket = {
      getPayload: () => payload,
    };
    return vi
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue(ticket as never);
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('login Google dengan token valid (user baru) -> 200, membuat family & member', async () => {
    mockVerifyIdToken({
      sub: 'google-user-123',
      email: 'google.baru@example.com',
      name: 'Google Baru',
      picture: 'https://example.com/avatar.jpg',
      email_verified: true,
    });

    const res = await call('post', '/auth/google', {
      body: { idToken: GOOGLE_ID_TOKEN },
    });
    const data = expectOk(res, 200);

    expect(typeof data.accessToken).toBe('string');
    expect(data.tokenType).toBe('Bearer');
    expect(typeof data.expiresIn).toBe('string');
    expect(data.user).toMatchObject({
      name: 'Google Baru',
      email: 'google.baru@example.com',
      role: 'kepala',
      familyName: 'Keluarga Google',
      spaceId: 'google.baru@example.com',
      ownSpaceId: 'google.baru@example.com',
      isOwner: true,
      isInFamily: false,
      setupDone: false,
    });
    expect(data.user.familyId).toBe(data.user.ownFamilyId);
    expect(data.user.permissions.manageFamily).toBe(true);
  });

  it('login Google dengan token valid (user lama Google) -> 200, tidak membuat duplikasi', async () => {
    mockVerifyIdToken({
      sub: 'google-user-456',
      email: 'google.lama@example.com',
      name: 'Google Lama',
      picture: 'https://example.com/avatar2.jpg',
      email_verified: true,
    });

    // Pertama: register lewat Google
    const first = await call('post', '/auth/google', {
      body: { idToken: GOOGLE_ID_TOKEN },
    });
    const firstData = expectOk(first, 200);
    const userId = firstData.user.id;

    // Kedua: login lagi dengan token yang sama
    mockVerifyIdToken({
      sub: 'google-user-456',
      email: 'google.lama@example.com',
      name: 'Google Lama',
      picture: 'https://example.com/avatar2.jpg',
      email_verified: true,
    });
    const second = await call('post', '/auth/google', {
      body: { idToken: GOOGLE_ID_TOKEN },
    });
    const secondData = expectOk(second, 200);

    expect(secondData.user.id).toBe(userId);
    expect(secondData.user.email).toBe('google.lama@example.com');
  });

  it('Google token invalid -> 401', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValue(
      new Error('Invalid token'),
    );

    const res = await call('post', '/auth/google', {
      body: { idToken: 'invalid-token' },
    });
    expectError(res, 401, 'Token Google tidak valid');
  });

  it('Google token tanpa email_verified -> 401', async () => {
    mockVerifyIdToken({
      sub: 'google-user-789',
      email: 'unverified@example.com',
      name: 'Unverified',
      email_verified: false,
    });

    const res = await call('post', '/auth/google', {
      body: { idToken: GOOGLE_ID_TOKEN },
    });
    expectError(res, 401, 'belum diverifikasi');
  });

  it('email sudah terdaftar pakai password -> auto-link account, login Google berhasil', async () => {
    // Register user dengan email + password dulu
    await registerUser('User Biasa', 'user.biasa@example.com', 'Rahasia123');

    // Lalu login dengan Google pakai email yang sama
    mockVerifyIdToken({
      sub: 'google-user-linked',
      email: 'user.biasa@example.com',
      name: 'User Biasa',
      picture: 'https://example.com/avatar-linked.jpg',
      email_verified: true,
    });

    const res = await call('post', '/auth/google', {
      body: { idToken: GOOGLE_ID_TOKEN },
    });
    const data = expectOk(res, 200);

    expect(typeof data.accessToken).toBe('string');
    expect(data.user.email).toBe('user.biasa@example.com');
    expect(data.user.role).toBe('kepala');
  });

  it('validasi body: idToken kosong -> 400', async () => {
    const res = await call('post', '/auth/google', {
      body: { idToken: '' },
    });
    expectError(res, 400, 'idToken wajib diisi');
  });
});

describe('Beranda (Dashboard)', () => {
  it('Beranda keluarga Ilyas menampilkan angka seed bulan berjalan', async () => {
    const data = expectOk(
      await call('get', '/dashboard', { token: s.ilyas.token }),
      200,
    );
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
    expect(data.totals).toEqual({
      primer: 2_400_000,
      sekunder: 650_000,
      tersier: 400_000,
      total: 3_450_000,
      used: 1_050_000,
    });
    expect(data.usage).toMatchObject({
      used: 1_050_000,
      limit: 1_500_000,
      percent: 70,
      remaining: 450_000,
      status: 'waspada',
      statusLabel: 'Waspada 70%',
    });
    expect(data.remaining).toBe(450_000);

    expect(data.setup).toMatchObject({
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
      pengeluaranTetap: 5_500_000,
      sisa: 2_500_000,
      sekunderPercent: 70,
      tersierPercent: 30,
    });
    expect(data.insight).toMatchObject({
      condition: 'aman',
      hasData: true,
      income: 8_000_000,
      fixedCost: 5_500_000,
      remaining: 2_500_000,
    });
    expect(typeof data.insight.headline).toBe('string');
    expect(typeof data.insight.summary).toBe('string');
    expect(Array.isArray(data.insight.actions)).toBe(true);
    expect(typeof data.tip).toBe('string');
    expect(data.tip.length).toBeGreaterThan(0);

    expect(data.notifications.month).toBe(s.month);
    expect(data.notifications.unreadCount).toBe(1);
    expect(data.notifications.total).toBe(1);
    expect(data.notifications.items[0]).toMatchObject({
      id: `budget-${s.month}-70`,
      read: false,
      readAt: null,
      level: 'warning',
    });

    expect(data.recentTransactions).toHaveLength(3);
    expect(
      data.recentTransactions.every((tx: { isPersonal: boolean }) => !tx.isPersonal),
    ).toBe(true);
    expect(data.recentTransactions[0]).toMatchObject({
      name: 'Beras dan minyak',
      amount: 185_000,
    });

    expect(data.targetPlan).toMatchObject({
      name: 'Liburan Keluarga',
      goal: 'liburan',
      goalLabel: 'Liburan',
      monthlySaving: 750_000,
      saved: 7_500_000,
      remaining: 1_500_000,
      monthsLeft: 6,
      monthlyNeed: 250_000,
      depositsCount: 6,
      status: 'onTrack',
      advice: null,
    });
    expect(data.targetPlan.assessment).toMatchObject({
      available: 1_750_000,
      needed: 250_000,
      sufficient: true,
      shortfall: 0,
    });
  });

  it('Beranda keluarga untuk Pasangan (Siti) menampilkan angka yang sama', async () => {
    const data = expectOk(
      await call('get', '/dashboard', { token: s.siti.token }),
      200,
    );
    expect(data.budget.limit).toBe(1_500_000);
    expect(data.usage.used).toBe(1_050_000);
    expect(data.usage.percent).toBe(70);
    expect(data.remaining).toBe(450_000);
    expect(data.targetPlan.name).toBe('Liburan Keluarga');
  });

  it('Anak tidak boleh membuka Beranda keluarga -> 403', async () => {
    expectError(
      await call('get', '/dashboard', { token: s.andi.token }),
      403,
      PASSWORD_RULES_MESSAGE,
    );
  });

  it('Kepala Keluarga & Pasangan tidak boleh membuka Beranda Anak -> 403', async () => {
    expectError(
      await call('get', '/dashboard/child', { token: s.ilyas.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );
    expectError(
      await call('get', '/dashboard/child', { token: s.siti.token }),
      403,
      ANAK_ONLY_MESSAGE,
    );
  });

  it('Beranda Anak menampilkan jatah, pemakaian, kebutuhan vs keinginan, dan transaksi pribadi', async () => {
    const data = expectOk(
      await call('get', '/dashboard/child', { token: s.andi.token }),
      200,
    );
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
      used: 450_000,
      remaining: 550_000,
      needs: 422_000,
      wants: 28_000,
      alert: null,
    });
    expect(data.usage).toMatchObject({
      used: 450_000,
      limit: 1_000_000,
      percent: 45,
      remaining: 550_000,
      status: 'aman',
    });
    expect(data.totals).toEqual({
      primer: 422_000,
      sekunder: 28_000,
      tersier: 0,
      total: 450_000,
      used: 28_000,
    });
    expect(data.insight).toMatchObject({ level: 'aman', percent: 6 });
    expect(typeof data.tip).toBe('string');
    expect(data.recentTransactions).toHaveLength(3);
    expect(
      data.recentTransactions.every(
        (tx: { isPersonal: boolean; authorEmail: string }) =>
          tx.isPersonal && tx.authorEmail === ANDI_EMAIL,
      ),
    ).toBe(true);
    expect(data.recentTransactions.map((tx: { name: string }) => tx.name)).toEqual([
      'Makan siang',
      'Boba',
      'Buku kuliah',
    ]);
  });
});

describe('Pengaturan Keuangan', () => {
  it('GET /finance/setup menampilkan pengaturan seed untuk Kepala Keluarga & Pasangan', async () => {
    const expected = {
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
      tabungan: 0,
      tagihanLain: 0,
      housing: 'milikSendiri',
      housingLabel: 'Rumah sendiri',
      housingModelValue: 'Milik Sendiri',
      anggota: 1,
      anakSekolah: 0,
      pengeluaranTetap: 5_500_000,
      sisa: 2_500_000,
      sekunderPercent: 70,
      tersierPercent: 30,
      validForModel: true,
    };
    const forIlyas = expectOk(
      await call('get', '/finance/setup', { token: s.ilyas.token }),
      200,
    );
    expect(forIlyas).toMatchObject(expected);
    expect(typeof forIlyas.tanggungan).toBe('number');
    expect(typeof forIlyas.kebutuhanPokokModel).toBe('number');

    const forSiti = expectOk(
      await call('get', '/finance/setup', { token: s.siti.token }),
      200,
    );
    expect(forSiti).toMatchObject(expected);
  });

  it('Anak tidak boleh mengakses Pengaturan Keuangan -> 403', async () => {
    expectError(
      await call('get', '/finance/setup', { token: s.andi.token }),
      403,
      PASSWORD_RULES_MESSAGE,
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.andi.token,
        body: { gaji: 8_000_000 },
      }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga.',
    );
  });

  it('Pasangan boleh melihat & pratinjau, tetapi tidak boleh menyimpan -> 403', async () => {
    expectError(
      await call('put', '/finance/setup', {
        token: s.siti.token,
        body: { gaji: 8_000_000, kebutuhan: 4_000_000, cicilan: 1_500_000 },
      }),
      403,
      'Akses ditolak. Fitur ini hanya untuk Kepala Keluarga.',
    );
    expectOk(
      await call('post', '/finance/preview', {
        token: s.siti.token,
        body: { gaji: 8_000_000, kebutuhan: 4_000_000, cicilan: 1_500_000 },
      }),
      200,
    );
  });

  it('menyimpan tabungan selain 0 ditolak -> 400', async () => {
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: {
          gaji: 8_000_000,
          kebutuhan: 4_000_000,
          cicilan: 1_500_000,
          tabungan: 50_000,
        },
      }),
      400,
      'Tabungan tidak diisi di Pengaturan Keuangan',
    );
  });

  it('anak sekolah harus lebih sedikit dari jumlah anggota -> 400', async () => {
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: {
          gaji: 8_000_000,
          kebutuhan: 4_000_000,
          cicilan: 1_500_000,
          anggota: 1,
          anakSekolah: 1,
        },
      }),
      400,
      'Jumlah anak sekolah harus lebih kecil dari jumlah anggota keluarga',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, anggota: 3, anakSekolah: 3 },
      }),
      400,
      'Jumlah anak sekolah harus lebih kecil dari jumlah anggota keluarga',
    );
  });

  it('validasi isian Pengaturan Keuangan -> 400', async () => {
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { kebutuhan: 4_000_000 },
      }),
      400,
      'Gaji wajib diisi',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 0 },
      }),
      400,
      'Gaji harus lebih dari 0',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, kebutuhan: -1 },
      }),
      400,
      'Nominal tidak boleh negatif',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, housing: 'apartemen' },
      }),
      400,
      'Status tempat tinggal harus milikSendiri, sewa, atau menumpang',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, anggota: 9 },
      }),
      400,
      'Jumlah anggota maksimal 8',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, sekunderPercent: 101 },
      }),
      400,
      'Pembagian Sekunder maksimal 100',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, tidakDikenal: true },
      }),
      400,
      'tidakDikenal',
    );
    expectError(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000.5 },
      }),
      400,
      'bilangan bulat',
    );
  });

  it('menyimpan pengaturan dengan porsi Sekunder pilihan (60%) lalu Tersier = 40%', async () => {
    const saved = expectOk(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: {
          gaji: 8_000_000,
          kebutuhan: 4_000_000,
          cicilan: 1_500_000,
          sekunderPercent: 60,
        },
      }),
      200,
    );
    expect(saved).toMatchObject({
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
      tabungan: 0,
      tagihanLain: 0,
      housing: 'milikSendiri',
      anggota: 1,
      anakSekolah: 0,
      pengeluaranTetap: 5_500_000,
      sisa: 2_500_000,
      sekunderPercent: 60,
      tersierPercent: 40,
      validForModel: true,
    });

    const dashboard = expectOk(
      await call('get', '/dashboard', { token: s.ilyas.token }),
      200,
    );
    expect(dashboard.setup.sekunderPercent).toBe(60);
    expect(dashboard.setup.tersierPercent).toBe(40);
    expect(dashboard.budget.limit).toBe(1_500_000);
    expect(dashboard.usage.used).toBe(1_050_000);
  });

  it('menyimpan isian minimal: field opsional memakai bawaan & porsi dari rekomendasi', async () => {
    const saved = expectOk(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: { gaji: 10_000_000 },
      }),
      200,
    );
    expect(saved).toMatchObject({
      gaji: 10_000_000,
      kebutuhan: 0,
      cicilan: 0,
      tabungan: 0,
      tagihanLain: 0,
      housing: 'milikSendiri',
      anggota: 1,
      anakSekolah: 0,
      pengeluaranTetap: 0,
      sisa: 10_000_000,
      sekunderPercent: 70,
      tersierPercent: 30,
      validForModel: true,
    });

    const dashboard = expectOk(
      await call('get', '/dashboard', { token: s.siti.token }),
      200,
    );
    expect(dashboard.budget).toMatchObject({
      baseSisa: 10_000_000,
      extra: 0,
      planAllocation: 1_000_000,
      beforePlan: 10_000_000,
      unallocated: 9_000_000,
      limit: 9_000_000,
    });
    expect(dashboard.usage).toMatchObject({
      // Jatah kebutuhan 0, jadi Primer 2,4 jt ikut memotong bebas belanja.
      used: 3_450_000,
      limit: 9_000_000,
      status: 'aman',
    });
    expect(dashboard.remaining).toBe(5_550_000);
    expect(dashboard.insight.condition).toBe('aman');
  });

  it('sisa uang <= 0: porsi Sekunder/Tersier 0, batas belanja 0, status melebihi', async () => {
    const saved = expectOk(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: {
          gaji: 1_000_000,
          kebutuhan: 1_500_000,
          sekunderPercent: 60,
          anggota: 4,
          anakSekolah: 2,
          housing: 'sewa',
        },
      }),
      200,
    );
    expect(saved).toMatchObject({
      gaji: 1_000_000,
      kebutuhan: 1_500_000,
      pengeluaranTetap: 1_500_000,
      sisa: -500_000,
      housing: 'sewa',
      housingLabel: 'Kontrak / sewa',
      housingModelValue: 'Sewa/Kontrak',
      anggota: 4,
      anakSekolah: 2,
      sekunderPercent: 0,
      tersierPercent: 0,
      validForModel: false,
    });

    const dashboard = expectOk(
      await call('get', '/dashboard', { token: s.ilyas.token }),
      200,
    );
    expect(dashboard.budget).toEqual({
      baseSisa: -500_000,
      extra: 0,
      planAllocation: 1_000_000,
      beforePlan: -500_000,
      unallocated: -1_500_000,
      overAllocated: true,
      limit: 0,
    });
    expect(dashboard.usage).toMatchObject({
      // Primer 2,4 jt melebihi jatah 1,5 jt sebesar 900 rb.
      used: 1_950_000,
      limit: 0,
      percent: 100,
      remaining: -1_950_000,
      status: 'melebihi',
      statusLabel: 'Melebihi 100%',
    });
    expect(dashboard.remaining).toBe(-1_950_000);
    expect(dashboard.insight.condition).toBe('overleveraged');
  });

  it('semua isian tersimpan: tagihan lain, cicilan, anggota, anak sekolah, status rumah', async () => {
    const saved = expectOk(
      await call('put', '/finance/setup', {
        token: s.ilyas.token,
        body: {
          gaji: 12_000_000,
          kebutuhan: 5_000_000,
          cicilan: 2_000_000,
          tagihanLain: 1_000_000,
          housing: 'menumpang',
          anggota: 5,
          anakSekolah: 3,
        },
      }),
      200,
    );
    expect(saved).toMatchObject({
      gaji: 12_000_000,
      kebutuhan: 5_000_000,
      cicilan: 2_000_000,
      tagihanLain: 1_000_000,
      pengeluaranTetap: 8_000_000,
      sisa: 4_000_000,
      housing: 'menumpang',
      housingLabel: 'Menumpang',
      anggota: 5,
      anakSekolah: 3,
      sekunderPercent: 70,
      tersierPercent: 30,
      validForModel: true,
    });
  });

  it('POST /finance/preview mengembalikan { setup, recommendation } tanpa menyimpan', async () => {
    const res = await call('post', '/finance/preview', {
      token: s.ilyas.token,
      body: { gaji: 8_000_000, kebutuhan: 4_000_000, cicilan: 1_500_000 },
    });
    const data = expectOk(res, 200);
    expect(Object.keys(data).sort()).toEqual(['recommendation', 'setup']);
    expect(data.setup).toMatchObject({
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
      tabungan: 0,
      tagihanLain: 0,
      housing: 'milikSendiri',
      anggota: 1,
      anakSekolah: 0,
      pengeluaranTetap: 5_500_000,
      sisa: 2_500_000,
      sekunderPercent: 70,
      tersierPercent: 30,
      validForModel: true,
    });
    expect(data.recommendation).toMatchObject({
      condition: 'aman',
      sekunderPercent: 70,
      tersierPercent: 30,
      source: 'default-rule',
    });
    expect(data.recommendation.insight).toMatchObject({
      condition: 'aman',
      hasData: true,
      income: 8_000_000,
      fixedCost: 5_500_000,
      remaining: 2_500_000,
    });

    // Pratinjau tidak boleh mengubah data tersimpan.
    const stored = expectOk(
      await call('get', '/finance/setup', { token: s.ilyas.token }),
      200,
    );
    expect(stored).toMatchObject({ gaji: 8_000_000, sekunderPercent: 70 });
  });

  it('pratinjau tanpa kebutuhan/cicilan memakai nilai bawaan 0', async () => {
    const data = expectOk(
      await call('post', '/finance/preview', {
        token: s.ilyas.token,
        body: { gaji: 1_000_000 },
      }),
      200,
    );
    expect(data.setup).toMatchObject({
      gaji: 1_000_000,
      kebutuhan: 0,
      cicilan: 0,
      pengeluaranTetap: 0,
      sisa: 1_000_000,
      sekunderPercent: 70,
      tersierPercent: 30,
    });
    expect(data.recommendation.condition).toBe('aman');
    expect(data.recommendation.insight.hasData).toBe(true);
  });

  it('pratinjau kondisi overleveraged: rekomendasi 90/10 tetapi porsi setup 0 karena sisa negatif', async () => {
    const data = expectOk(
      await call('post', '/finance/preview', {
        token: s.ilyas.token,
        body: { gaji: 1_000_000, kebutuhan: 1_500_000 },
      }),
      200,
    );
    expect(data.recommendation).toMatchObject({
      condition: 'overleveraged',
      sekunderPercent: 90,
      tersierPercent: 10,
    });
    expect(data.setup).toMatchObject({
      sisa: -500_000,
      sekunderPercent: 0,
      tersierPercent: 0,
      validForModel: false,
    });
  });

  it('pratinjau menolak tabungan != 0, gaji kosong, dan anak sekolah >= anggota -> 400', async () => {
    expectError(
      await call('post', '/finance/preview', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, tabungan: 100_000 },
      }),
      400,
      'Tabungan tidak diisi di Pengaturan Keuangan',
    );
    expectError(
      await call('post', '/finance/preview', {
        token: s.ilyas.token,
        body: { kebutuhan: 1_000_000 },
      }),
      400,
      'Gaji wajib diisi',
    );
    expectError(
      await call('post', '/finance/preview', {
        token: s.ilyas.token,
        body: { gaji: 8_000_000, anggota: 2, anakSekolah: 2 },
      }),
      400,
      'Jumlah anak sekolah harus lebih kecil dari jumlah anggota keluarga',
    );
  });
});
