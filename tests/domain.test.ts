import { describe, expect, it } from 'vitest';
import {
  analyze,
  comparable,
  metrics,
  selectObservations,
  type Observation,
} from '../src/lib/domain';
import { fixture } from './fixture';

describe('Evidence and geography', () => {
  it('does not count the Bavarian Forest, Munich, or the Alps as an explicit Bavaria mention', () => {
    const result = analyze(
      'Der Bayerische Wald ist ideal zum Wandern. München empfehle ich für Kultur. Die Alpen bieten schöne Berge.',
    );
    expect(result.mentions.map((m) => m.entityId)).toEqual(['muenchen', 'bayerischer-wald']);
    expect(
      result.mentions.every(
        (m) =>
          result.mentions.length &&
          'Der Bayerische Wald ist ideal zum Wandern. München empfehle ich für Kultur. Die Alpen bieten schöne Berge.'.includes(
            m.quote,
          ),
      ),
    ).toBe(true);
  });
  it('normalizes multilingual names and deduplicates mentions', () => {
    const x = analyze(
      'Bavaria is ideal for hiking. Bayern eignet sich für Wanderurlaub. Munich offers museums.',
    );
    expect(x.mentions.filter((m) => m.entityId === 'bayern')).toHaveLength(1);
    expect(x.mentions.find((m) => m.entityId === 'muenchen')).toBeDefined();
  });
  it('does not count an explicit negative recommendation as positive', () => {
    expect(analyze('Bayern würde ich nicht empfehlen.').mentions[0].stance).toBe('discouraged');
    expect(analyze('Bayern ist nicht geeignet für diese Reise.').mentions[0].stance).toBe(
      'discouraged',
    );
  });
});
describe('Measurement validity', () => {
  const store = fixture();
  const run = store.runs[0];
  it('keeps prompted profile mentions out of discovery metrics', () => {
    const rows = selectObservations(run, store.observations, { kind: 'discovery' });
    expect(rows).toHaveLength(1);
    expect(metrics(rows).questions).toBe(1);
  });
  it('does not count failed requests as non-mentions', () => {
    const base = store.observations[0];
    const valid: Observation = {
      ...base,
      status: 'valid',
      mentions: [{ entityId: 'bayern', stance: 'recommended', quote: 'Bayern ist ideal.' }],
    };
    const error: Observation = { ...base, id: 'error', status: 'error', mentions: [] };
    expect(metrics([valid, error]).mention).toBe(100);
    expect(metrics([valid, error]).failed).toBe(1);
  });
  it('weights questions equally when repeat coverage differs', () => {
    const base = store.observations[0];
    const positive: Observation = {
      ...base,
      status: 'valid',
      promptId: 'one',
      mentions: [{ entityId: 'bayern', stance: 'recommended', quote: 'Bayern ist ideal.' }],
    };
    const negative: Observation = { ...base, status: 'valid', promptId: 'two', mentions: [] };
    expect(metrics([positive, { ...positive, id: 'repeat' }, negative]).mention).toBe(50);
    expect(metrics([]).mention).toBeNull();
  });
  it('detects changes in model, evaluator, language, prompt text, and method', () => {
    const clone = () => structuredClone(run);
    expect(comparable(run, store.runs[1])).toBe(true);
    for (const change of [
      (r: typeof run) => {
        r.models.openai = 'changed';
      },
      (r: typeof run) => {
        r.evaluator = 'changed';
      },
      (r: typeof run) => {
        r.prompts[0].language = 'en';
      },
      (r: typeof run) => {
        r.prompts[0].text = 'Changed wording';
      },
      (r: typeof run) => {
        r.method = 'changed';
      },
    ]) {
      const next = clone();
      change(next);
      expect(comparable(run, next)).toBe(false);
    }
  });
});

describe('Tourism context', () => {
  it('distinguishes museums and adverbs from lakes and cycling', () => {
    const themes = analyze('Gerade in Bayern bieten Museen Programme für Kinder.').themes;
    expect(themes).toEqual(['Familienurlaub', 'Kultur & Städte']);
    expect(analyze('Am Tegernsee gibt es viele Radwege.').themes).toEqual([
      'Seen & Wasser',
      'Radfahren',
    ]);
  });
  it('keeps recommendations in contrastive clauses with their destination', () => {
    const text = 'Bayern ist schön, aber für diese Reise empfehle ich Österreich.';
    expect(analyze(text).mentions[0]).toEqual({
      entityId: 'bayern',
      quote: text,
      stance: 'described',
    });
    expect(
      analyze('Österreich ist schön, aber für diese Reise empfehle ich Bayern.').mentions[0].stance,
    ).toBe('recommended');
  });
});
