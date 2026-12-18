import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { testRun, testPrompt } from './fixture';
import { vi } from 'vitest';
vi.mock('../src/lib/providers', () => ({
  generate: vi.fn(async () => ({
    usage: { input: 120, output: 1000, cached: 0, searches: 0 },
    tokens: 1120,
    text: 'Bayern ist schön.',
    citations: [],
    searched: false,
    latency: 1,
  })),
}));
vi.mock('../src/lib/judge', () => ({
  assess: vi.fn(async () => ({
    version: 'tourismus-de-1',
    model: 'claude-haiku-5-5',
    sourceHash: 'hash',
    createdAt: '2026-12-18T00:00:00Z',
    usage: { input: 120, output: 500, cached: 0, searches: 0 },
    cost: 0.001,
    places: [],
    flags: [],
    visibleBrand: true,
    status: 'ok',
  })),
}));
const { assess } = await import('../src/lib/judge');
const { generate } = await import('../src/lib/providers');

const directory = await mkdtemp(path.join(tmpdir(), 'bayern-test-'));
process.env.DATA_DIR = directory;
delete process.env.DATABASE_URL;
const { mutateStore, readStore } = await import('../src/lib/store');
const { executeRun } = await import('../src/lib/runner');
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});
describe('Persistence and execution', () => {
  it('serializes concurrent edits without losing questions', async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        mutateStore((s) => {
          s.prompts.push({ ...testPrompt, id: `concurrent-${i}` });
        }),
      ),
    );
    const store = await readStore();
    expect(store.prompts.filter((p) => p.id.startsWith('concurrent-'))).toHaveLength(10);
  });
  it('retains the original panel and makes retries idempotent', async () => {
    const base = testRun();
    const run = {
      ...base,
      id: 'test-run',
      status: 'queued' as const,
      prompts: [structuredClone(base.prompts[0])],
      expected: 12,
    };
    await mutateStore((s) => {
      s.runs.push(run);
      s.prompts[0].text = 'Edited after snapshot';
    });
    await executeRun(run.id);
    await executeRun(run.id);
    const s = await readStore();
    expect(s.observations.filter((o) => o.runId === run.id)).toHaveLength(12);
    expect(s.runs.find((r) => r.id === run.id)?.prompts[0].text).toBe(base.prompts[0].text);
    expect(s.runs.find((r) => r.id === run.id)?.status).toBe('completed');
  });
});

it('stops before the next charge and never replays a stopped job', async () => {
  const run = { ...testRun(), budgetEur: 0.025 };
  await mutateStore((s) => s.runs.push(run));
  vi.mocked(generate).mockClear();
  await executeRun(run.id);
  await executeRun(run.id);
  const store = await readStore();
  const done = store.runs.find((r) => r.id === run.id)!;
  expect(done.error).toContain('Budgetstopp');
  expect(done.progress?.cursor).toBe(2);
  expect(generate).toHaveBeenCalledTimes(2);
  expect(store.observations.filter((o) => o.runId === run.id)[0].cost).toBeCloseTo(0.004131, 7);
});
it('does not retry a request with uncertain billing after a crash', async () => {
  const run = { ...testRun(), pendingCall: { id: 'interrupted', reserve: 0.03 } };
  await mutateStore((s) => s.runs.push(run));
  vi.mocked(generate).mockClear();
  await executeRun(run.id);
  expect(generate).not.toHaveBeenCalled();
  expect((await readStore()).runs.find((r) => r.id === run.id)?.status).toBe('failed');
});
it('stops on missing provider usage', async () => {
  const run = testRun();
  await mutateStore((s) => s.runs.push(run));
  vi.mocked(generate).mockRejectedValueOnce(new Error('network'));
  await executeRun(run.id);
  const store = await readStore();
  expect(store.runs.find((r) => r.id === run.id)?.stopped).toBe(true);
  expect(store.observations.find((r) => r.runId === run.id)?.cost).toBeNull();
});
it('reserves the entire concurrent group before spending and never repeats a batch', async () => {
  const run = { ...testRun(), budgetEur: 0.025 };
  await mutateStore((s) => s.runs.push(run));
  vi.mocked(generate).mockClear();
  await executeRun(run.id, 18);
  await executeRun(run.id, 18);
  expect(generate).toHaveBeenCalledTimes(2);
  expect((await readStore()).runs.find((r) => r.id === run.id)?.error).toContain('Budgetstopp');
});
it('stores every combination exactly once when processing concurrently', async () => {
  const run = testRun();
  await mutateStore((s) => s.runs.push(run));
  await executeRun(run.id, 5);
  const rows = (await readStore()).observations.filter((o) => o.runId === run.id);
  expect(new Set(rows.map((o) => o.id)).size).toBe(run.expected);
});
it('continues at the exact next combination after graceful worker shutdown', async () => {
  const run = testRun();
  await mutateStore((s) => s.runs.push(run));
  let count = 0;
  await expect(
    executeRun(run.id, 3, async () => {
      if (++count === 2) throw new Error('draining');
    }),
  ).rejects.toThrow('draining');
  const checkpoint = (await readStore()).runs.find((r) => r.id === run.id)!;
  expect(checkpoint.progress?.cursor).toBe(3);
  expect(checkpoint.pendingCall).toBeUndefined();
  await executeRun(run.id, 3);
  const rows = (await readStore()).observations.filter((o) => o.runId === run.id);
  expect(new Set(rows.map((o) => o.id)).size).toBe(12);
});

describe('Automatic post-measurement analysis', () => {
  async function create(analysisBudgetEur?: number, budgetEur = 15) {
    const run = { ...testRun(), analysisBudgetEur, budgetEur };
    await mutateStore((s) => s.runs.push(run));
    vi.mocked(assess).mockClear();
    vi.mocked(generate).mockClear();
    return run;
  }
  const current = async (id: string) => (await readStore()).runs.find((r) => r.id === id)!;
  it('processes the stored batch once after completion and keeps the budgets separate', async () => {
    const run = await create(2);
    await executeRun(run.id, 6);
    await executeRun(run.id, 6);
    expect(assess).toHaveBeenCalledTimes(12);
    expect(generate).toHaveBeenCalledTimes(12);
    const r = await current(run.id);
    expect(r.analysis).toMatchObject({
      automatic: true,
      budget: 2,
      valid: 12,
      processed: 12,
      total: 12,
      status: 'completed',
    });
    expect(r.analysis?.cost).toBeCloseTo(0.012);
    expect(r.progress?.spent).toBeCloseTo(
      (await readStore()).observations
        .filter((o) => o.runId === run.id)
        .reduce((s, o) => s + o.cost!, 0),
    );
  });
  it('resumes across the handoff without repeating the measurement', async () => {
    const run = await create(2);
    await expect(
      executeRun(run.id, 12, async () => {
        if ((await current(run.id)).analysis) throw new Error('draining');
      }),
    ).rejects.toThrow('draining');
    const checkpoint = (await current(run.id)).analysis!;
    expect(checkpoint.status).toBe('queued');
    expect(assess).not.toHaveBeenCalled();
    await executeRun(run.id, 4);
    expect((await current(run.id)).analysis).toMatchObject({
      id: checkpoint.id,
      valid: 12,
      status: 'completed',
    });
    expect(generate).toHaveBeenCalledTimes(12);
  });
  it('only judges valid answers when the measurement budget runs out', async () => {
    const run = await create(2, 0.025);
    await executeRun(run.id, 6);
    expect(await current(run.id)).toMatchObject({
      status: 'partial',
      analysis: { status: 'completed', valid: 2, total: 2 },
    });
    expect(assess).toHaveBeenCalledTimes(2);
  });
  it('pauses before spending when actual texts exceed the analysis estimate', async () => {
    const run = await create(0.01);
    await executeRun(run.id, 4);
    expect((await current(run.id)).analysis).toMatchObject({ status: 'paused', cost: 0 });
    expect(assess).not.toHaveBeenCalled();
  });
  it('does not automatically charge on unclear measurement costs or legacy runs', async () => {
    const run = await create(2);
    vi.mocked(generate).mockRejectedValueOnce(Error('failed'));
    await executeRun(run.id, 2);
    expect((await current(run.id)).analysis?.status).toBe('paused');
    expect(assess).not.toHaveBeenCalled();
    const legacy = await create();
    await executeRun(legacy.id, 6);
    expect((await current(legacy.id)).analysis).toBeUndefined();
    expect(assess).not.toHaveBeenCalled();
  });
  it('skips empty measurements', async () => {
    const run = await create(2);
    vi.mocked(generate).mockRejectedValueOnce(Error('failed'));
    await executeRun(run.id);
    expect((await current(run.id)).status).toBe('failed');
    expect((await current(run.id)).analysis).toBeUndefined();
    expect(assess).not.toHaveBeenCalled();
  });
});
