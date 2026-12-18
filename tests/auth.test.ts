import { afterAll, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const directory = await mkdtemp(path.join(tmpdir(), 'bayern-auth-'));
process.env.DATA_DIR = directory;
delete process.env.DATABASE_URL;
const setupToken = (process.env.SETUP_TOKEN = crypto.randomUUID());
const { GET, POST } = await import('../src/app/api/auth/route');
const state = await import('../src/app/api/state/route');
const csv = await import('../src/app/api/export/route');
const runs = await import('../src/app/api/runs/route');
const base = 'http://127.0.0.1:3000/api/auth';
const send = (data: object, cookie = '', origin = '') =>
  POST(
    new Request(base, {
      method: 'POST',
      headers: { cookie, origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  );
const read = (cookie = '') => new Request(base, { headers: { cookie } });
const session = (response: Response) => response.headers.get('set-cookie')!.split(';')[0];
const credentials = { email: 'member@example.org', password: crypto.randomUUID() };
const login = () => send({ action: 'login', ...credentials });
afterAll(() => rm(directory, { recursive: true, force: true }));

it('protects data, export and live jobs before setup', async () => {
  expect((await state.GET(read())).status).toBe(401);
  expect((await csv.GET(read())).status).toBe(401);
  expect((await runs.POST(read())).status).toBe(401);
  expect((await send({ action: 'setup', ...credentials })).status).toBe(403);
  expect((await send({ action: 'register', ...credentials })).status).toBe(409);
});
it('serializes bootstrap, enforces approval, revokes sessions and restricts administration', async () => {
  const setup = {
    action: 'setup',
    email: 'admin@example.org',
    password: crypto.randomUUID(),
    setupToken,
  };
  const results = await Promise.all([send(setup), send({ ...setup, email: 'second@example.org' })]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
  const admin = session(results.find((r) => r.ok)!);
  expect((await send({ action: 'register', ...credentials, admin: true })).status).toBe(202);
  expect((await login()).status).toBe(403);
  const list = await (await GET(read(admin))).json();
  expect(list.users).toHaveLength(2);
  expect(JSON.stringify(list)).not.toMatch(/password|digest|sessions/);
  const id = list.users[1].id;
  expect(list.users[1].admin).toBe(false);
  expect((await send({ action: 'approve', id }, admin, 'https://evil.example')).status).toBe(403);
  expect((await send({ action: 'approve', id }, admin)).ok).toBe(true);
  const member = session(await login());
  expect((await GET(read(member))).status).toBe(403);
  expect((await send({ action: 'invite', email: 'other@example.org' }, member)).status).toBe(403);
  expect((await send({ action: 'block', id: list.users[0].id }, admin)).status).toBe(403);
  expect((await state.GET(read(member))).ok).toBe(true);
  expect((await send({ action: 'block', id }, admin)).ok).toBe(true);
  expect((await state.GET(read(member))).status).toBe(401);
  expect((await login()).status).toBe(401);
  expect((await send({ action: 'restore', id }, admin)).ok).toBe(true);
  expect((await state.GET(read(member))).status).toBe(401);
  const next = session(await login());
  await send({ action: 'logout' }, next);
  expect((await state.GET(read(next))).status).toBe(401);
  const invite = async () =>
    (await (await send({ action: 'invite', email: 'new@example.org' }, admin)).json()).token;
  const first = await invite();
  const second = await invite();
  const activate = (token: string) =>
    send({ action: 'activate', token, password: crypto.randomUUID() });
  expect((await activate(first)).status).toBe(400);
  expect((await activate(second)).ok).toBe(true);
  expect((await activate(second)).status).toBe(400);
});
