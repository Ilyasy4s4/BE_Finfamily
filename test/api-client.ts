import 'reflect-metadata';
import type { Server } from 'node:http';
import request from 'supertest';

/**
 * Helper HTTP untuk test e2e: memanggil server Nest yang sedang berjalan
 * lewat supertest (tanpa membuka port jaringan) dan memeriksa envelope baku.
 */

let server: Server | null = null;

/** Daftarkan server HTTP Nest untuk dipakai oleh `call`. */
export function useServer(value: Server): void {
  server = value;
}

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface AttachInput {
  /** Nama field multipart (default: `receipt`). */
  field?: string;
  buffer: Buffer;
  filename: string;
  contentType: string;
}

export interface CallOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Field multipart/form-data (mis. `demo=true`). */
  fields?: Record<string, string>;
  attach?: AttachInput;
}

export interface ApiResult {
  status: number;
  headers: Record<string, string>;
  body: any;
  text: string;
}

/** Panggil endpoint di bawah prefix `/api/v1`. */
export async function call(
  method: HttpMethod,
  path: string,
  options: CallOptions = {},
): Promise<ApiResult> {
  if (!server) throw new Error('Server test belum didaftarkan (useServer)');
  const url = `/api/v1${path}`;
  const agent = request(server);

  let req: request.Test;
  if (method === 'get') req = agent.get(url);
  else if (method === 'post') req = agent.post(url);
  else if (method === 'put') req = agent.put(url);
  else if (method === 'patch') req = agent.patch(url);
  else req = agent.delete(url);

  if (options.token) {
    req = req.set('Authorization', `Bearer ${options.token}`);
  }
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    req = req.set(key, value);
  }
  if (options.attach) {
    const { field = 'receipt', buffer, filename, contentType } = options.attach;
    req = req.attach(field, buffer, { filename, contentType });
  }
  for (const [key, value] of Object.entries(options.fields ?? {})) {
    req = req.field(key, value);
  }
  if (options.body !== undefined) {
    req = req.send(options.body as object);
  }

  const res = await req;
  return {
    status: res.status,
    headers: res.headers as Record<string, string>,
    body: res.body as any,
    text: typeof res.text === 'string' ? res.text : '',
  };
}

/** Gabungkan `message` error (string atau array validasi) menjadi satu teks. */
export function messageText(body: unknown): string {
  const message = (body as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) return message.join(' | ');
  return String(message ?? '');
}

function describeBody(res: ApiResult, label = ''): string {
  const raw = res.text.length > 600 ? `${res.text.slice(0, 600)}...` : res.text;
  return `${label ? `${label}: ` : ''}status=${res.status} body=${raw}`;
}

/** Pastikan respons sukses ber-envelope baku lalu kembalikan `data`. */
export function expectOk(res: ApiResult, status = 200, label = ''): any {
  expect(res.status, describeBody(res, label)).toBe(status);
  expect(res.body, describeBody(res, label)).toMatchObject({
    success: true,
    message: 'Berhasil',
    statusCode: status,
  });
  expect(res.body, describeBody(res, label)).toHaveProperty('data');
  return res.body.data;
}

/** Pastikan respons error ber-envelope baku (opsional: pesan mengandung teks). */
export function expectError(
  res: ApiResult,
  status: number,
  messagePart?: string | RegExp,
  label = '',
): any {
  expect(res.status, describeBody(res, label)).toBe(status);
  expect(res.body, describeBody(res, label)).toMatchObject({
    success: false,
    statusCode: status,
  });
  expect(typeof res.body.error, describeBody(res, label)).toBe('string');
  expect(typeof res.body.path, describeBody(res, label)).toBe('string');
  expect(typeof res.body.timestamp, describeBody(res, label)).toBe('string');
  expect(res.body.timestamp, describeBody(res, label)).toMatch(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
  );
  if (messagePart !== undefined) {
    const text = messageText(res.body);
    if (typeof messagePart === 'string') {
      expect(text, describeBody(res, label)).toContain(messagePart);
    } else {
      expect(text, describeBody(res, label)).toMatch(messagePart);
    }
  }
  return res.body;
}

export const SEED_PASSWORD = 'Keluarga123';

export interface Session {
  token: string;
  user: Record<string, any>;
}

/** Login dan kembalikan token + data pengguna. */
export async function loginAs(
  email: string,
  password: string = SEED_PASSWORD,
): Promise<Session> {
  const res = await call('post', '/auth/login', { body: { email, password } });
  const data = expectOk(res, 200);
  expect(typeof data.accessToken, describeBody(res)).toBe('string');
  return { token: data.accessToken, user: data.user };
}

/** Registrasi pengguna baru (langsung mendapat token ruang pribadi). */
export async function registerUser(
  name: string,
  email: string,
  password = 'Rahasia123',
): Promise<Session> {
  const res = await call('post', '/auth/register', {
    body: { name, email, password },
  });
  const data = expectOk(res, 201);
  return { token: data.accessToken, user: data.user };
}

/** Profil pengguna yang sedang login (`GET /auth/me`). */
export async function authMe(token: string): Promise<Record<string, any>> {
  return expectOk(await call('get', '/auth/me', { token }), 200);
}

/** Daftar anggota keluarga aktif (`GET /families/me/members`). */
export async function membersOf(
  token: string,
): Promise<Record<string, any>[]> {
  const data = expectOk(await call('get', '/families/me/members', { token }), 200);
  expect(Array.isArray(data)).toBe(true);
  return data;
}

/** Cari anggota keluarga berdasarkan email. */
export async function memberByEmail(
  token: string,
  email: string,
): Promise<Record<string, any>> {
  const members = await membersOf(token);
  const found = members.find((member) => member.email === email);
  if (!found) throw new Error(`Anggota ${email} tidak ditemukan`);
  return found;
}

/** File gambar struk kecil (header JPEG) untuk uji upload. */
export function fakeReceiptFile(
  bytes: number[] = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46],
  _filename = 'struk.jpg',
): Buffer {
  return Buffer.from(bytes);
}
