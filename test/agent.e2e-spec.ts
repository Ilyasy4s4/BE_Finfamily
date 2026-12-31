import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, expectError, expectOk, loginAs, useServer, type Session } from './api-client.js';
import { createTestApp, resetDatabase, type TestAppContext } from './test-app.js';

let ctx: TestAppContext;
let mock: Server;
let ilyas: Session;
let reply: { status: number; body: unknown };
let last: { url?: string; authorization?: string; body: unknown } | null;

beforeAll(async () => {
  mock = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      last = { url: req.url, authorization: req.headers.authorization, body: JSON.parse(raw) };
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const { port } = mock.address() as AddressInfo;
  ctx = await createTestApp({ agentApiUrl: `http://127.0.0.1:${port}` });
  useServer(ctx.app.getHttpServer());
});

beforeEach(async () => {
  await resetDatabase(ctx);
  ilyas = await loginAs('ilyas@gmail.com');
  reply = { status: 200, body: { status: 'completed', answer: 'ok' } };
  last = null;
});

afterAll(async () => {
  await ctx?.app.close();
  await new Promise((resolve) => mock.close(resolve));
});

describe('Asisten AI (proxy)', () => {
  it('menolak tanpa JWT', async () => {
    const res = await call('post', '/agent/chat', { body: { message: 'halo' } });
    expectError(res, 401);
    expect(last).toBeNull();
  });

  it('meneruskan pesan beserta JWT pengguna', async () => {
    const res = await call('post', '/agent/chat', {
      token: ilyas.token,
      body: { message: 'halo' },
    });
    expectOk(res, 200);
    expect(res.body.data.answer).toBe('ok');
    expect(last).toEqual({
      url: '/api/agent/chat',
      authorization: `Bearer ${ilyas.token}`,
      body: { message: 'halo' },
    });
  });

  it('menolak identitas kiriman klien', async () => {
    const res = await call('post', '/agent/chat', {
      token: ilyas.token,
      body: { message: 'halo', user_email: 'gusti@gmail.com' },
    });
    expectError(res, 400);
    expect(last).toBeNull();
  });

  it('meneruskan keputusan draf dan error bisnis', async () => {
    reply = { status: 409, body: { detail: { code: 'ALREADY_DECIDED', message: 'sudah' } } };
    const res = await call('post', '/agent/approvals/APR-0A1B2C3D/decision', {
      token: ilyas.token,
      body: { approved: true },
    });
    expectError(res, 409);
    expect(res.body.message).toBe('sudah');
    expect(last?.url).toBe('/api/approvals/APR-0A1B2C3D/decision');
  });

  it('menolak ID draf yang aneh', async () => {
    const res = await call('post', '/agent/approvals/abc/decision', {
      token: ilyas.token,
      body: { approved: true },
    });
    expectError(res, 404);
    expect(last).toBeNull();
  });

  it('mengubah kegagalan agen menjadi 502', async () => {
    reply = { status: 500, body: { detail: 'rahasia internal' } };
    const res = await call('post', '/agent/chat', {
      token: ilyas.token,
      body: { message: 'halo' },
    });
    expectError(res, 502);
    expect(res.text).not.toContain('rahasia');
  });
});
