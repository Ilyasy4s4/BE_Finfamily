import { afterAll, beforeAll, beforeEach } from 'vitest';
import { currentMonthKey, todayIso } from '../src/common/utils/date-only.js';
import { loginAs, useServer, type Session } from './api-client.js';
import { createTestApp, resetDatabase, type TestAppContext } from './test-app.js';

export interface SuiteState {
  ctx: TestAppContext;
  /** Sesi terautentikasi untuk akun contoh: Ilyas (kepala), Siti (pasangan), Andi (anak). */
  ilyas: Session;
  siti: Session;
  andi: Session;
  /** Bulan berjalan (YYYY-MM) menurut waktu lokal server. */
  month: string;
  /** Tanggal hari ini (YYYY-MM-DD) menurut waktu lokal server. */
  today: string;
}

/**
 * Bootstrap standar suite e2e: satu aplikasi Nest untuk seluruh file,
 * database test dikosongkan + di-seed ulang sebelum setiap test, lalu login
 * ketiga akun contoh. Panggil di level atas file spec.
 */
export function useSeededSuite(): SuiteState {
  const state = {} as SuiteState;

  beforeAll(async () => {
    state.ctx = await createTestApp();
    useServer(state.ctx.app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDatabase(state.ctx);
    state.month = currentMonthKey();
    state.today = todayIso();
    state.ilyas = await loginAs('ilyas@gmail.com');
    state.siti = await loginAs('siti.santoso@example.com');
    state.andi = await loginAs('gusti@gmail.com');
  });

  afterAll(async () => {
    await state.ctx.app.close();
  });

  return state;
}
