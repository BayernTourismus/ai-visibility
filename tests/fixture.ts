import { priceList } from '../src/lib/costs';
import type { Observation, Run, Store, Prompt } from '../src/lib/domain';

export const testPrompt: Prompt = {
  id: 'one',
  text: 'Welche Regionen bieten Natururlaub ohne Auto?',
  kind: 'discovery',
  topic: 'Ohne Auto',
  language: 'de',
  market: 'DE',
  active: true,
  version: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};
const pricing = priceList();
export function testRun(): Run {
  return {
    id: crypto.randomUUID(),
    name: 'Test',
    execution: 'live',
    status: 'queued',
    prompts: [structuredClone(testPrompt)],
    providers: ['openai', 'anthropic', 'google'],
    modes: ['knowledge', 'web'],
    repeats: 2,
    budgetEur: 15,
    maxRequests: 12,
    expected: 12,
    method: 'test',
    evaluator: 'rules',
    createdAt: new Date().toISOString(),
    pricing,
    estimateEur: 1,
    models: {
      openai: pricing.rates.openai.model,
      google: pricing.rates.google.model,
      anthropic: pricing.rates.anthropic.model,
    },
  };
}
export function fixture(): Store {
  const r = testRun();
  r.prompts.push({ ...testPrompt, id: 'two', kind: 'profile' });
  const observations: Observation[] = r.prompts.map((p) => ({
    id: crypto.randomUUID(),
    promptId: p.id,
    runId: r.id,
    mode: 'knowledge',
    provider: 'openai',
    repeat: 0,
    status: 'valid',
    text: 'Bayern',
    citations: [],
    mentions: [],
    themes: [],
    searched: false,
    createdAt: r.createdAt,
    latency: 1,
    tokens: 2,
    cost: 0.01,
    raw: { test: true },
  }));
  return { version: 1, prompts: r.prompts, runs: [r, { ...r, id: 'second' }], observations };
}
