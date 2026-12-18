import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = await mkdtemp(path.join(tmpdir(), 'bayern-api-'));
process.env.DATA_DIR = directory;
delete process.env.DATABASE_URL;
delete process.env.REDIS_URL;
const prompts = await import('../src/app/api/prompts/route');
const editPrompt = await import('../src/app/api/prompts/[id]/route');
const runs = await import('../src/app/api/runs/route');
const { mutateStore } = await import('../src/lib/store');
const { fixture } = await import('./fixture');
const state = await import('../src/app/api/state/route');
const csv = await import('../src/app/api/export/route');
const auth = await import('../src/app/api/auth/route');
process.env.SETUP_TOKEN = crypto.randomUUID();
let cookie = '';
const read = (path = '/api/state', session = cookie) =>
  new Request('http://127.0.0.1:3000' + path, { headers: { cookie: session } });
const body = (path: string, value: unknown, method = 'POST') =>
  new Request(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
const setup = await auth.POST(
  body('/api/auth', {
    action: 'setup',
    email: 'admin@example.org',
    password: crypto.randomUUID(),
    setupToken: process.env.SETUP_TOKEN,
  }),
);
cookie = setup.headers.get('set-cookie')!.split(';')[0];
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});
describe('API workflow', () => {
  it('starts empty and requires a versioned admin profile', async () => {
    const api = await import('../src/app/api/profile/route');
    const { blankProfile } = await import('../src/lib/profile');
    const initial = await (await state.GET(read())).json();
    expect(initial.profile).toBeUndefined();
    expect(initial.prompts).toEqual([]);
    const value = {
      revision: 0,
      profile: { ...blankProfile('company'), name: 'Werkraum' },
      questions: [],
    };
    const path = '/api/profile';
    const unauthenticated = body(path, value);
    unauthenticated.headers.delete('cookie');
    expect((await api.POST(unauthenticated)).status).toBe(401);
    expect((await api.POST(body(path, value))).status).toBe(200);
    expect((await api.POST(body(path, value))).status).toBe(409);
    const rejected = await api.POST(
      body(path, {
        ...value,
        revision: 1,
        questions: [
          { kind: 'discovery', topic: 'Apps', text: 'Ist Werkraum für kleine Betriebe geeignet?' },
        ],
      }),
    );
    expect(rejected.status).toBe(400);
    expect((await (await state.GET(read())).json()).profile.revision).toBe(1);
  });
  it('validates input and detects conflicting edits', async () => {
    expect((await prompts.POST(body('/api/prompts', { text: 'short' }))).status).toBe(400);
    const response = await prompts.POST(
      body('/api/prompts', {
        text: '=Welche Regionen eignen sich für Urlaub ohne Auto?',
        kind: 'discovery',
        topic: 'Ohne Auto',
      }),
    );
    expect(response.status).toBe(201);
    const prompt = await response.json();
    const params = { params: Promise.resolve({ id: prompt.id }) };
    expect(
      (
        await editPrompt.PATCH(
          body(
            `/api/prompts/${prompt.id}`,
            { version: 1, text: '=Welche Regionen eignen sich für einen Natururlaub ohne Auto?' },
            'PATCH',
          ),
          params,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await editPrompt.PATCH(
          body(`/api/prompts/${prompt.id}`, { version: 1, active: false }, 'PATCH'),
          params,
        )
      ).status,
    ).toBe(409);
  });
  it('runs a frozen panel, exports safe CSV, and never exposes raw provider payloads', async () => {
    const snapshot = await (await state.GET(read())).json();
    const p = snapshot.prompts.at(-1);
    const f = fixture();
    const run = f.runs[0];
    run.prompts[0].text = p.text;
    await mutateStore((s) => {
      s.runs.push(run);
      s.observations.push(...f.observations);
    });
    const after = await (await state.GET(read())).json();
    const observations = after.observations.filter((o: { runId: string }) => o.runId === run.id);
    expect(observations).toHaveLength(2);
    expect(observations.every((o: object) => !('raw' in o))).toBe(true);
    const exported = await csv.GET(read(`/api/export?run=${run.id}`));
    expect(exported.headers.get('content-type')).toContain('text/csv');
    const text = await exported.text();
    expect(text).toContain('Gesamtkosten EUR');
    expect(text).toContain('"\'=Welche Regionen');
  });
  it('rejects live execution when infrastructure or credentials are missing', async () => {
    const s = await (await state.GET(read())).json();
    const response = await runs.POST(
      body('/api/runs', {
        name: 'No keys',
        providers: ['openai'],
        modes: ['knowledge'],
        repeats: 1,
        execution: 'live',
        budgetEur: 15,
        promptIds: [s.prompts[0].id],
        maxRequests: 1,
      }),
    );
    expect(response.status).toBe(400);
  });
  it('keeps questions, background jobs and exports in their original profiles', async () => {
    const api = await import('../src/app/api/profile/route');
    const { blankProfile, profileUrl } = await import('../src/lib/profile');
    const { mutateProfileStore, runProfileId, updateRun, profileMenu } =
      await import('../src/lib/store');
    const main = await (await state.GET(read())).json();
    const value = {
      revision: 0,
      create: true,
      profile: { ...blankProfile('product'), name: 'Nordlicht' },
      questions: [main.prompts[0]],
    };
    const res = await api.POST(body('/api/profile', value));
    expect(res.status).toBe(200);
    const { id } = await res.json();
    expect((await profileMenu(id)).map((p) => p.name)).toEqual(['Werkraum', 'Nordlicht']);
    const scoped = (url: string) => profileUrl(url, id);
    const get = async () => (await state.GET(read(scoped('/api/state')))).json();
    const next = await get();
    expect(next.profile.name).toBe('Nordlicht');
    expect(next.prompts[0].id).not.toBe(main.prompts[0].id);
    expect(next.runs).toEqual([]);
    expect(next.observations).toEqual([]);
    expect(
      (
        await api.POST(
          body('/api/profile', { ...value, profile: { ...value.profile, name: 'NORDLICHT' } }),
        )
      ).status,
    ).toBe(409);
    expect((await api.POST(body(scoped('/api/profile'), { ...value, create: false }))).status).toBe(
      409,
    );
    expect((await state.GET(read(profileUrl('/api/state', crypto.randomUUID())))).status).toBe(404);
    const prompt = main.prompts[0];
    expect(
      (
        await editPrompt.PATCH(
          body(
            scoped('/api/prompts/' + prompt.id),
            { version: prompt.version, active: false },
            'PATCH',
          ),
          { params: Promise.resolve({ id: prompt.id }) },
        )
      ).status,
    ).toBe(404);
    expect((await csv.GET(read(scoped('/api/export?run=' + main.runs[0].id)))).status).toBe(404);
    const test = fixture();
    const run = test.runs[0];
    await mutateProfileStore(id, (s) => s.runs.push(run));
    expect(await runProfileId(run.id)).toBe(id);
    await updateRun(
      run.id,
      (r) => {
        r.status = 'completed';
      },
      test.observations,
    );
    await mutateStore((s) => {
      s.prompts[0].version++;
    });
    expect((await get()).runs[0].status).toBe('completed');
    expect((await get()).observations).toHaveLength(2);
    expect((await csv.GET(read('/api/export?run=' + run.id))).status).toBe(404);
    const after = await (await state.GET(read())).json();
    expect(after).not.toHaveProperty('additional');
    expect(after.observations).toEqual(main.observations);
    expect(after.runs).toEqual(main.runs);
  });
  it('lets members switch profiles but reserves profile creation for admins', async () => {
    const api = await import('../src/app/api/profile/route');
    const { profileMenu } = await import('../src/lib/store');
    const invite = await auth.POST(
      body('/api/auth', { action: 'invite', email: 'member@example.org' }),
    );
    const { token } = await invite.json();
    const activated = await auth.POST(
      body('/api/auth', { action: 'activate', token, password: crypto.randomUUID() }),
    );
    const session = activated.headers.get('set-cookie')!.split(';')[0];
    for (const { id } of await profileMenu('main')) {
      expect((await state.GET(read('/api/state?profile=' + id, session))).status).toBe(200);
    }
    const create = body('/api/profile', { create: true });
    create.headers.set('cookie', session);
    expect((await api.POST(create)).status).toBe(403);
  });
});
