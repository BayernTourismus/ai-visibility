import type { Mode, Provider, Prompt, Observation } from './domain';

export type Usage = {
  input: number;
  cached: number;
  output: number;
  searches: number | null;
};
type Rate = { model: string; input: number; cached: number; output: number; search: number };
export type Pricing = { version: string; eurPerUsd: number; rates: Record<Provider, Rate> };
export const maxOutput = 4096;
// USD per million tokens, USD per search request. Freeze the tariff on each run.
export function priceList(at = new Date()): Pricing {
  const future = at.toISOString() >= '2027-01-01';
  return {
    version: future ? '2027-01' : '2026-12',
    eurPerUsd: 0.9,
    rates: {
      openai: {
        model: 'gpt-5.4-mini-2026-03-17',
        input: 0.75,
        cached: 0.075,
        output: 4.5,
        search: 0.01,
      },
      anthropic: { model: 'claude-haiku-5-5', input: 0.1, cached: 0.01, output: 0.5, search: 0.01 },
      google: {
        model: 'gemini-3.8-flash',
        input: future ? 1.5 : 0.75,
        cached: future ? 0.15 : 0.075,
        output: future ? 7.5 : 3.75,
        search: 0.014,
      },
    },
  };
}
export function charge(pricing: Pricing, p: Provider, u: Usage) {
  const r = pricing.rates[p];
  const multiplier = p === 'anthropic' && u.input > 100000 ? 5 : 1;
  const tokenUsd =
    (((u.input - u.cached) * r.input + u.cached * r.cached + u.output * r.output) * multiplier) /
    1e6;
  // Missing search metadata remains unknown in reports. Price one provisional search.
  const searchEur = (u.searches ?? 1) * r.search * pricing.eurPerUsd;
  return { cost: Math.round((tokenUsd * pricing.eurPerUsd + searchEur) * 1e9) / 1e9, searchEur };
}
export function forecast(
  pricing: Pricing,
  provider: Provider,
  mode: Mode,
  text: string,
  reserve = false,
) {
  const web = mode === 'web';
  const bytes = new TextEncoder().encode(text).length;
  return charge(pricing, provider, {
    input:
      (reserve ? bytes + 1024 : Math.max(100, Math.ceil(bytes / 3))) +
      (web && provider !== 'google' ? (reserve ? 20000 : 5000) : 0),
    cached: 0,
    output: reserve ? maxOutput : 2000,
    searches: web ? (reserve ? 2 : 1) : 0,
  }).cost;
}
export function quote(
  pricing: Pricing,
  questions: Prompt[],
  providers: Provider[],
  modes: Mode[],
  repeats: number,
) {
  const lines = providers.map((provider) => {
    let cost = 0,
      reserve = 0;
    for (const q of questions)
      for (const mode of modes) {
        cost += forecast(pricing, provider, mode, q.text) * repeats;
        reserve = Math.max(reserve, forecast(pricing, provider, mode, q.text, true));
      }
    return { provider, cost, reserve };
  });
  const total = lines.reduce((n, l) => n + l.cost, 0);
  return {
    lines,
    total,
    minimum: Math.ceil(Math.max(total, ...lines.map((l) => l.reserve)) * 100) / 100,
  };
}
export const eur = (amount: number, digits = 2) =>
  amount.toLocaleString('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
export function totals(rows: Observation[]) {
  const result = {
    input: 0,
    output: 0,
    searches: 0,
    searchEur: 0,
    cost: 0,
    unknown: 0,
    unknownSearch: 0,
  };
  for (const o of rows) {
    result.cost += o.cost ?? 0;
    result.searchEur += o.searchEur ?? 0;
    if (!o.usage || o.cost === null) result.unknown++;
    if (o.usage) {
      result.input += o.usage.input;
      result.output += o.usage.output;
      if (o.usage.searches === null) result.unknownSearch++;
      else result.searches += o.usage.searches;
    }
  }
  return result;
}
const berlinMonth = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
});
export function monthKey(date: string) {
  return berlinMonth.format(new Date(date));
}
