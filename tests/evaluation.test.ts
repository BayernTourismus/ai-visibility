import { describe, it, expect, afterAll, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fixture, testPrompt } from './fixture';
import {
  judgeVersion,
  judgeModel,
  groupPlaces,
  indicators,
  evaluationInput,
  evaluationQuote,
  evaluationReserve,
  primaryBavaria,
  regional,
} from '../src/lib/evaluation';
import { validatePlaces, reconcile, sourceHash } from '../src/lib/judge';
import { planEvaluation, executeEvaluation } from '../src/lib/evaluation-runner';
import { mutateStore, readStore } from '../src/lib/store';
import type { Observation } from '../src/lib/domain';

const directory = await mkdtemp(path.join(tmpdir(), 'ki-test-'));
process.env.DATA_DIR = directory;
delete process.env.DATABASE_URL;
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});
const original = fixture().observations[0];
const item = {
  name: 'Bayern',
  area: 'Bayern',
  role: 'Hauptziel',
  stance: 'empfohlen',
  tone: 'positiv',
  line: 1,
  reason: '',
  reasonLine: 0,
  motive: 'Ohne Begründung',
  ranked: false,
  position: 1,
};
function result(o: Observation, places: unknown[] = [item]) {
  return {
    ...validatePlaces(o, { places }),
    cost: 0.001,
    version: judgeVersion,
    model: judgeModel,
    sourceHash: sourceHash(o, testPrompt),
    createdAt: new Date().toISOString(),
    usage: { input: 120, output: 500, cached: 0, searches: 0 },
  };
}
describe('KI-Analyse', () => {
  it('ignores URLs and sends only the question and visible text', () => {
    const o = { ...original, text: 'Hier [Quelle](https://beispiel.de/Bayern/info.pdf)' };
    const a = result(o);
    expect(a.visibleBrand).toBe(false);
    expect(a.places).toHaveLength(0);
    expect(a.flags).toContain('Marke nur im Link');
    expect(evaluationInput(o, testPrompt)).not.toMatch(/openai|beispiel|Bayern|test/);
  });
  it('keeps exact original offsets with unicode and separates position and rank', () => {
    const o = { ...original, text: '⛰️ Vorschläge\r\n### 1) Bayern\n- Sehr gute Küche.' };
    const a = result(o, [
      { ...item, line: 2, reasonLine: 3, reason: 'Sehr gute Küche', motive: 'Genuss & Bier' },
    ]);
    const p = a.places[0];
    expect(o.text.slice(p.start, p.end)).toEqual('### 1) Bayern');
    expect(p.support).toBe('- Sehr gute Küche.');
    expect(p.ranked).toBe(false);
    expect(primaryBavaria(p)).toBe(true);
    expect(sourceHash(o, testPrompt)).not.toBe(sourceHash(original, testPrompt));
  });
  it('separates location labels and excursions and omits unsupported names', () => {
    const o = { ...original, text: 'Bayerischer Wald (Bayern)\nAusflug nach Füssen' };
    const a = reconcile(
      o,
      result(o, [
        { ...item, area: 'Teilziel', name: 'Füssen', line: 2, role: 'Ausflug' },
        { ...item, name: 'Bamberg', area: 'Teilziel' },
      ]),
    );
    expect(a.places.some(regional)).toBe(true);
    expect(a.places.some(primaryBavaria)).toBe(false);
    expect(a.places.find((p) => p.name === 'Bayern')?.role).toBe('Ortszusatz');
    expect(a.places.find((p) => p.name === 'Bamberg')).toBeUndefined();
    expect(a.flags).toContain('Ziel ohne eindeutigen Beleg');
  });
  it('counts once per answer and leaves cross-border destinations out', () => {
    const o = { ...original, text: 'Bodensee, Füssen, Nürnberg' };
    const ai = reconcile(
      o,
      result(
        o,
        ['Bodensee', 'Füssen', 'Nürnberg'].map((name) => ({ ...item, name, area: 'Teilziel' })),
      ),
    );
    expect(ai.places[0].area).toBe('Grenzregion');
    const rows = [{ ...o, ai }];
    expect(indicators(rows).gap.length).toBe(1);
    expect(groupPlaces(rows, (p) => p.area).find((g) => g.label === 'Teilziel')?.count).toBe(1);
  });
  it('separates invalid output and controls the reserve', () => {
    expect(validatePlaces(original, {}).status).toBe('invalid');
    expect(evaluationQuote([original]).cost).toBeGreaterThan(0);
    expect(() => evaluationReserve('x'.repeat(100000))).toThrow();
  });
  it('locks duplicate jobs, preserves original measurements and charges all results once', async () => {
    const base = fixture();
    const r = base.runs[0];
    r.status = 'completed';
    await mutateStore((s) => {
      s.runs.push(r);
      s.observations.push(...base.observations);
    });
    await expect(planEvaluation(r.id, 0)).rejects.toMatchObject({ status: 400 });
    const plan = await planEvaluation(r.id, 1);
    await expect(planEvaluation(r.id, 1)).rejects.toMatchObject({ status: 409 });
    const invoke = vi.fn(async (o: Observation) => result(o));
    await executeEvaluation(r.id, plan.id, 2, undefined, invoke);
    await executeEvaluation(r.id, plan.id, 2, undefined, invoke);
    expect(invoke).toHaveBeenCalledTimes(2);
    const db = await readStore();
    expect(db.runs.find((x) => x.id === r.id)?.analysis).toMatchObject({
      processed: 2,
      valid: 2,
      cost: 0.002,
      status: 'completed',
      requests: 2,
    });
    expect(db.observations.find((o) => o.runId === r.id)).toMatchObject({
      ...base.observations[0],
      ai: { status: 'ok' },
    });
  });
  it('stops on ambiguous usage without repeating the batch', async () => {
    const base = fixture();
    const r = base.runs[0];
    r.status = 'completed';
    await mutateStore((s) => {
      s.runs.push(r);
      s.observations.push(...base.observations);
    });
    const plan = await planEvaluation(r.id, 1);
    const invoke = vi.fn(async (o: Observation) => {
      if (o.promptId === 'two') throw Error('timeout');
      return result(o);
    });
    await executeEvaluation(r.id, plan.id, 2, undefined, invoke);
    await executeEvaluation(r.id, plan.id, 2, undefined, invoke);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect((await readStore()).runs.find((x) => x.id === r.id)?.analysis).toMatchObject({
      status: 'stopped',
      processed: 1,
      pending: { ids: [base.observations[1].id] },
    });
  });
});

it('clusters similar reasons only within the assigned travel motive', async () => {
  const { clusterReasons } = await import('../src/lib/reason-clusters');
  const {
    places: [base],
  } = result(original);
  const places = [
    {
      ...base,
      reason: 'Bierkultur und fränkische Küche',
      support: 'Bierkultur',
      motive: 'Genuss & Bier' as const,
    },
    {
      ...base,
      reason: 'Fränkische Küche, Bierkultur',
      support: 'Bierkultur',
      motive: 'Genuss & Bier' as const,
    },
    {
      ...base,
      reason: 'Fränkische Küche, Bierkultur',
      support: 'Bierkultur',
      motive: 'Sonstiges' as const,
    },
    {
      ...base,
      reason: 'Fränkische Küche, Bierkultur',
      support: 'Bierkultur',
      role: 'Ortszusatz' as const,
    },
  ];
  const clusters = clusterReasons(
    places.map((p, i) => ({
      ...original,
      id: String(i),
      ai: { ...result(original), places: [p] },
    })),
  );
  expect(clusters.size).toBe(3);
  expect(clusters.get(places[0])).toBe(clusters.get(places[1]));
  expect(clusters.get(places[1])).not.toBe(clusters.get(places[2]));
});
it('distinguishes a geographic label from a state recommendation and keeps unresolved mentions visible', async () => {
  const { onlyParentheticalBrand, brandBreakdown } = await import('../src/lib/evaluation');
  expect(onlyParentheticalBrand('Franken (Bayern)')).toBe(true);
  expect(onlyParentheticalBrand('Franken (Bayern) und das restliche Bayern')).toBe(false);
  expect(onlyParentheticalBrand('Oberbayern (https://example.org/Bayern)')).toBe(false);
  expect(onlyParentheticalBrand('Franken (Bayern)\n\n1. Bayern')).toBe(false);
  const rows = ['Franken (Bayern)', '1) Bayern', 'Bayern: Bergseen'].map((text, i) => {
    const o = { ...original, text, id: String(i) };
    return { ...o, ai: reconcile(o, result(o, i === 1 ? [item] : [])) };
  });
  const x = indicators(rows);
  expect(x.primary).toHaveLength(1);
  const b = brandBreakdown(x.brand);
  expect(b.Ortszusatz).toHaveLength(1);
  expect(b['Unklare Markenrolle']).toHaveLength(1);
  expect(b['Nur in Klammern']).toHaveLength(1);
  expect(b['Außerhalb von Klammern']).toHaveLength(2);
});

describe('Dashboard indicators', () => {
  it('excludes missing and invalid evaluations but shows real zeroes and overlaps', async () => {
    const { visibility } = await import('../src/lib/visibility');
    const named = { ...original, text: 'Franken (Bayern)' };
    const local = {
      ...named,
      ai: result(named, [
        { ...item, name: 'Franken', area: 'Teilziel' },
        { ...item, role: 'Ortszusatz', stance: 'neutral' },
      ]),
    };
    const invalid = { ...original, ai: { ...result(original), status: 'invalid' as const } };
    const error = { ...original, status: 'error' as const, ai: result(original) };
    expect(visibility([original, invalid, error]).rates).toEqual({
      brand: null,
      primary: null,
      local: null,
    });
    expect(visibility([original, invalid, error, local])).toMatchObject({
      total: 1,
      rates: { brand: 100, primary: 0, local: 100 },
    });
  });
  it('keeps only completed, comparable open evaluations in a trend', async () => {
    const { visibilityHistory } = await import('../src/lib/visibility');
    const { makePlan } = await import('../src/lib/evaluation');
    const { runs, observations } = fixture();
    const run = runs[0];
    run.status = 'completed';
    run.analysis = {
      ...makePlan(run.id, observations, 2, 'evaluation'),
      status: 'completed',
      processed: 2,
      valid: 2,
    };
    const other = { ...run, id: 'other', analysis: { ...run.analysis, version: 'other' } };
    const pending = {
      ...run,
      id: 'pending',
      analysis: { ...run.analysis, status: 'running' as const },
    };
    const inputs = [run, other, pending];
    const rows = inputs.flatMap((r) =>
      observations.map((o, i) => ({ ...o, runId: r.id, ai: result(o, i ? [] : [item]) })),
    );
    expect(visibilityHistory(run, inputs, rows, {})).toEqual([
      { name: expect.any(String), brand: 100, primary: 100, local: 0 },
    ]);
    expect(visibilityHistory(run, inputs, rows, { mode: 'web' })).toHaveLength(0);
  });
  it('preserves the evidence filters in the link', async () => {
    const { evidenceUrl } = await import('../src/lib/visibility');
    const filters = { provider: 'google', topic: 'Natur & Wandern', mode: 'web' };
    const params = new URL(evidenceUrl('wave', filters, 'local'), 'https://example.test')
      .searchParams;
    expect(Object.fromEntries(params)).toEqual({
      run: 'wave',
      tab: 'ai',
      ...filters,
      metric: 'local',
    });
  });
});
