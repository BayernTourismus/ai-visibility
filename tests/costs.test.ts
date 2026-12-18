import { describe, it, expect } from 'vitest';
import { charge, priceList, quote, monthKey } from '../src/lib/costs';
import { runInput } from '../src/lib/domain';
import { testPrompt, testRun } from './fixture';
const pricing = priceList(new Date('2026-12-18T12:00Z'));
describe('costs', () => {
  it('prices all 540 requests including search before free credits', () => {
    const plan = quote(
      pricing,
      Array(30).fill(testPrompt),
      testRun().providers,
      ['knowledge', 'web'],
      3,
    );
    expect(plan.total).toBeCloseTo(5.95917, 5);
    expect(plan.minimum).toBe(5.96);
    expect(plan.lines[0].cost).toBeCloseTo(2.5839);
  });
  it('prices cached input and search calls independently', () => {
    expect(
      charge(pricing, 'openai', { input: 1000, cached: 500, output: 2000, searches: 2 }).cost,
    ).toBeCloseTo(0.02647125, 8);
    expect(charge(pricing, 'google', { input: 0, cached: 0, output: 0, searches: null }).cost).toBe(
      0.0126,
    );
  });
  it('freezes prices and switches Gemini at the published boundary', () => {
    expect(priceList(new Date('2027-01-01')).rates.google.output).toBe(7.5);
    expect(pricing.rates.google.output).toBe(3.75);
    expect(monthKey('2026-12-31T23:10:00Z')).toBe('2027-01');
  });
  it('requires explicit live execution and a positive euro budget', () => {
    const run = { ...testRun(), promptIds: ['one'] };
    expect(runInput.safeParse(run).success).toBe(true);
    for (const budgetEur of [undefined, 0, -1, 0.0001, Infinity])
      expect(runInput.safeParse({ ...run, budgetEur }).success).toBe(false);
    expect(runInput.safeParse({ ...run, execution: 'demo' }).success).toBe(false);
    for (const analysisBudgetEur of [0, -1, 0.0001, Infinity, 1001])
      expect(runInput.safeParse({ ...run, analysisBudgetEur }).success).toBe(false);
    expect(runInput.safeParse({ ...run, analysisBudgetEur: 2 }).success).toBe(true);
  });
});
