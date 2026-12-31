import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';
import type { DataSource } from 'typeorm';
import type { SeedService } from '../src/seed/seed.service.js';

// Baca .env (tanpa menimpa process.env yang sudah diset dari luar), supaya
// test memakai PostgreSQL yang sama dengan aplikasi (default port 5434).
loadEnv({ path: '.env', quiet: true });

/** Semua tabel aplikasi (urutan tidak penting karena CASCADE). */
const TABLES = [
  'users',
  'families',
  'family_members',
  'invites',
  'finance_setups',
  'transactions',
  'extra_incomes',
  'plans',
  'plan_deposits',
  'notification_reads',
  'feedbacks',
  'receipt_saves',
] as const;

export interface TestAppContext {
  app: INestApplication;
  dataSource: DataSource;
  seedService: SeedService;
  configService: ConfigService;
}

export interface CreateTestAppOptions {
  /** Kosong = perilaku default tanpa layanan OCR (scan foto -> 503). */
  ocrServiceUrl?: string;
  ocrTimeoutMs?: number;
  /** Kosong = asisten belum dikonfigurasi (503). */
  agentApiUrl?: string;
  agentTimeoutMs?: number;
}

function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function dbConfig() {
  const database = process.env.TEST_DB_DATABASE ?? 'finfamily_test';
  // Pengaman: jangan pernah memakai database pengembangan/produksi untuk test.
  if (!/test/i.test(database)) {
    throw new Error(
      `Database test harus mengandung kata "test" (didapat: ${database})`,
    );
  }
  return {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? '5434'),
    username: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'supersecretpassword',
    database,
  };
}

async function ensureDatabase(config: ReturnType<typeof dbConfig>): Promise<void> {
  const client = new Client({
    host: config.host,
    port: config.port,
    user: config.username,
    password: config.password,
    database: 'postgres',
  });
  await client.connect();
  try {
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [config.database],
    );
    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE ${quoteIdentifier(config.database)}`);
    }
  } finally {
    await client.end();
  }
}

/**
 * Jalankan Nest app lengkap (AppModule + konfigurasi global yang sama dengan
 * main.ts) terhadap database test terpisah. Semua env diset sebelum AppModule
 * diimpor agar ConfigModule membaca nilai test.
 */
export async function createTestApp(
  options: CreateTestAppOptions = {},
): Promise<TestAppContext> {
  const db = dbConfig();
  await ensureDatabase(db);

  Object.assign(process.env, {
    NODE_ENV: 'test',
    CORS_ORIGIN: '*',
    API_PREFIX: 'api/v1',
    DB_HOST: db.host,
    DB_PORT: String(db.port),
    DB_USERNAME: db.username,
    DB_PASSWORD: db.password,
    DB_DATABASE: db.database,
    DB_SYNCHRONIZE: 'true',
    SEED_ON_START: 'false',
    JWT_SECRET:
      'finfamily-test-secret-0123456789abcdef-minimal-32-karakter',
    JWT_EXPIRES_IN: '1h',
    GOOGLE_WEB_CLIENT_ID: 'test-google-web-client-id.apps.googleusercontent.com',
    ADMIN_API_KEY: 'finfamily-test-admin-key',
    OCR_SERVICE_URL: options.ocrServiceUrl ?? '',
    OCR_TIMEOUT_MS: String(options.ocrTimeoutMs ?? 30_000),
    AGENT_API_URL: options.agentApiUrl ?? '',
    AGENT_TIMEOUT_MS: String(options.agentTimeoutMs ?? 60_000),
    SWAGGER_ENABLED: 'false',
  });

  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.setup.js');
  const { DataSource: DataSourceClass } = await import('typeorm');
  const { SeedService: SeedServiceClass } = await import(
    '../src/seed/seed.service.js'
  );

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  const configService = moduleRef.get(ConfigService, { strict: false });
  configureApp(app, configService);
  await app.init();

  const dataSource = app.get(DataSourceClass);
  const seedService = app.get(SeedServiceClass);
  return { app, dataSource, seedService, configService };
}

/** Kosongkan semua tabel lalu isi ulang data contoh (deterministik per test). */
export async function resetDatabase(ctx: TestAppContext): Promise<void> {
  await ctx.dataSource.query(
    `TRUNCATE TABLE ${TABLES.map(quoteIdentifier).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await ctx.seedService.seedIfEmpty();
}
