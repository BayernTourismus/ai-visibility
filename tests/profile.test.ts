import { describe, expect, it } from 'vitest';
import { analyze, comparable } from '../src/lib/domain';
import {
  asProfile,
  blankProfile,
  isOwnedDomain,
  legacyProfile,
  profileInput,
  profileContext,
} from '../src/lib/profile';
import { checkAllocation } from '../src/lib/allocation';
import {
  bundle,
  checkQuestions,
  localSuggestions,
  parseRows,
  packageProfile,
} from '../src/lib/panel';
import {
  makePlan,
  onlyParentheticalBrand,
  primaryBavaria,
  regional,
  versionFor,
  judgeVersion,
} from '../src/lib/evaluation';
import { validatePlaces } from '../src/lib/judge';
import { metricsFor } from '../src/lib/visibility';
import { fixture, testPrompt, testRun } from './fixture';
const input = {
  ...blankProfile('company'),
  name: 'Werkraum',
  aliases: ['Werk+Raum'],
  related: ['Planbrett'],
  competitors: ['Zeituhr'],
  domains: ['werkraum.example'],
};
const profile = asProfile(input);
const item = {
  name: 'Werkraum',
  area: 'Fokus',
  line: 1,
  role: 'Ortszusatz',
  stance: 'neutral',
  position: 0,
  ranked: false,
  tone: 'neutral',
  reason: '',
  reasonLine: 0,
  motive: 'Ohne Begründung',
};
const observation = {
  ...fixture().observations[0],
  text: 'Für Schichten empfehle ich Planbrett (Werkraum).',
};
describe('Project scope', () => {
  it('distinguishes related products from the company', () => {
    const a = validatePlaces(
      observation,
      {
        places: [
          item,
          { ...item, area: 'Angebot', role: 'Hauptziel', name: 'Planbrett', stance: 'empfohlen' },
        ],
      },
      profile,
    );
    expect(a.visibleBrand).toBe(true);
    expect(a.places.some(primaryBavaria)).toBe(false);
    expect(a.places.some(regional)).toBe(true);
    expect(onlyParentheticalBrand(observation.text, profile)).toBe(true);
    const product = asProfile({ ...blankProfile('product'), name: 'Planbrett' });
    const b = validatePlaces(
      observation,
      { places: [{ ...item, name: 'Planbrett', role: 'Hauptziel', stance: 'empfohlen' }] },
      product,
    );
    expect(b.places.some(primaryBavaria)).toBe(true);
    expect(metricsFor(product).map((m) => m.key)).toEqual(['brand', 'primary']);
    expect(metricsFor(profile)[2].label).toBe('Produktempfehlung');
  });
  it('requires literal evidence and refuses unconfigured assignments', () => {
    const a = validatePlaces(
      observation,
      {
        places: [
          { ...item, name: 'Planbrett' },
          { ...item, name: 'Werk+Raum' },
        ],
      },
      profile,
    );
    expect(a.visibleBrand).toBe(false);
    expect(a.places).toEqual([]);
    expect(a.flags.length).toBeGreaterThan(0);
    const b = validatePlaces(
      { ...observation, text: 'Werkraum im Schulgebäude' },
      { places: [{ ...item, area: 'Unklar' }] },
      profile,
    );
    expect(b.visibleBrand).toBe(false);
    expect(b.flags).toContain('Mehrdeutiger Name');
    expect(analyze('https://werkraum.example/Planbrett', profile).mentions).toEqual([]);
    expect(analyze('Werk+Raum statt Bayern', profile).mentions[0].entityId).toBe('target');
    expect(isOwnedDomain('news.werkraum.example', profile)).toBe(true);
    expect(isOwnedDomain('fakewerkraum.example', profile)).toBe(false);
    expect(profileContext(profile)).not.toHaveProperty('monthlyLimit');
  });
  it('keeps historic evaluation and separates measurement versions', () => {
    expect(versionFor()).toBe(judgeVersion);
    expect(asProfile({ ...legacyProfile, color: '#abcdef' }, legacyProfile).engine).toBe(
      'bayern-v1',
    );
    expect(asProfile({ ...legacyProfile, name: 'Neuer Name' }, legacyProfile).engine).toBe(
      'general-v1',
    );
    expect(makePlan('r', 2, 1, 't', profile).version).toBe('profile-1');
    const r = testRun();
    expect(comparable(r, { ...r, profile: legacyProfile })).toBe(true);
    expect(comparable({ ...r, profile }, { ...r, profile: asProfile(input, profile) })).toBe(false);
  });
  it('keeps credentials, user data and measurements out of packages', () => {
    const pkg = packageProfile(Object.assign({}, profile, { secret: 'hidden' }), [
      testPrompt,
      { ...testPrompt, active: false },
    ]);
    expect(pkg.profile).toEqual(input);
    expect(pkg.questions).toHaveLength(1);
    expect(pkg.questions[0]).not.toHaveProperty('id');
    expect(bundle.parse(pkg)).toEqual(pkg);
    expect(profileInput.safeParse({ ...input, aliases: ['WERKRAUM'] }).success).toBe(false);
  });
  it('checks imports and marks names, suggestive wording and duplicates', () => {
    const rows = parseRows(
      [
        ['Frage', 'Thema', 'Typ', 'Markt', 'Sprache'],
        ['Warum ist Werk+Raum die beste Wahl?', 'Kosten', 'offen', 'uk', 'en'],
      ],
      input,
    );
    expect(rows[0].market).toBe('UK');
    expect(checkQuestions([...rows, ...rows], [], input)).toMatchObject([
      { named: true, leading: true },
      { duplicate: true },
    ]);
    const simple = parseRows([['Welche Schichtpläne gibt es für kleine Teams?']], input);
    expect(simple[0].topic).toBe(input.topics[0]);
    expect(
      checkQuestions(localSuggestions(input), [], input).every((q) => !q.named && !q.invalid),
    ).toBe(true);
  });
  it('counts shared approvals and subsequent increases once each', () => {
    const r = {
      ...testRun(),
      analysisBudgetEur: 2,
      increases: [{ amount: 1, date: new Date().toISOString() }],
    };
    const s = { ...fixture(), profile: { ...profile, monthlyLimit: 20 }, runs: [r] };
    expect(() => checkAllocation(s, 2)).not.toThrow();
    expect(() => checkAllocation(s, 2.01)).toThrow(/Monatslimit/);
  });
});
