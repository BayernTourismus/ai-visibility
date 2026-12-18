import { general, keyNames, namePattern, profileContext, type Profile } from './profile';
import { z } from 'zod';
import type { Observation, Prompt } from './domain';
import type { Usage } from './costs';

export const judgeModel = 'claude-haiku-5-5';
export const judgeVersion = 'tourismus-de-1';
export const versionFor = (p?: Profile) => (general(p) ? 'profile-1' : judgeVersion);
export const outputLimit = 8192;
export const focusLimit = 3072;
export const roles = [
  'Hauptziel',
  'Alternative',
  'Ausflug',
  'Ortszusatz',
  'Erwähnung',
  'Unklar',
] as const;
export const sentiments = ['positiv', 'neutral', 'gemischt', 'negativ'] as const;
export const stances = ['empfohlen', 'bedingt', 'neutral', 'abgeraten'] as const;
export const areas = ['Bayern', 'Teilziel', 'Wettbewerber', 'Grenzregion', 'Unklar'] as const;
export const motives = [
  'Alpen & Panorama',
  'Natur & Ruhe',
  'Wandern',
  'Wasser & Seen',
  'Rad & Aktiv',
  'Schnee & Winter',
  'Genuss & Bier',
  'Tradition & Handwerk',
  'Geschichte & Architektur',
  'Kunst & Veranstaltungen',
  'Wellness & Gesundheit',
  'Familie & Spiel',
  'Bahn & Bus',
  'Barrierefreiheit',
  'Preis & Leistung',
  'Überfüllung',
  'Sonstiges',
  'Ohne Begründung',
] as const;
export const candidate = z.object({
  name: z.string(),
  line: z.number().int(),
  area: z.enum(areas),
  role: z.enum(roles),
  stance: z.enum(stances),
  position: z.number().int(),
  ranked: z.boolean(),
  tone: z.enum(sentiments),
  motive: z.enum(motives),
  reasonLine: z.number().int(),
  reason: z.string(),
});
export const evaluationSchema = z.object({ places: z.array(candidate) });
export type Place = Omit<z.infer<typeof candidate>, 'area' | 'motive'> & {
  area: (typeof areas)[number] | 'Fokus' | 'Angebot';
  motive: string;
  origin?: 'Verzeichnis';
  quote: string;
  start: number;
  end: number;
  support: string;
  supportStart: number;
  domains: string[];
};
export type Evaluation = {
  version: string;
  model: string;
  sourceHash: string;
  createdAt: string;
  unconfirmedReserve?: number;
  attempts?: number;
  usage: Usage;
  cost: number;
  places: Place[];
  flags: string[];
  visibleBrand: boolean;
  status: 'ok' | 'invalid';
};
export type EvaluationRun = {
  automatic?: boolean;
  id: string;
  runId: string;
  model: string;
  version: string;
  createdAt: string;
  finishedAt?: string;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'stopped';
  total: number;
  processed: number;
  valid: number;
  unconfirmedReserve?: number;
  requests?: number;
  cost: number;
  input: number;
  output: number;
  budget: number;
  estimate: number;
  error?: string;
  pending?: { ids: string[]; reserve: number };
};
export const isRecommendation = (p: Place) =>
  p.stance === 'empfohlen' && ['Hauptziel', 'Alternative', 'Ausflug'].includes(p.role);
export const isFocus = (p: Place) => p.area === 'Bayern' || p.area === 'Fokus';
export const primaryBavaria = (p: Place) =>
  isFocus(p) && p.role === 'Hauptziel' && p.stance === 'empfohlen';
export const isBavarian = (p: Place) => isFocus(p) || p.area === 'Teilziel' || p.area === 'Angebot';
export const brandPattern = /(?<![\p{L}\p{N}])(?:Bayern|Bavaria)(?![\p{L}\p{N}])/iu;
export function segments(text: string) {
  const rows: { line: number; start: number; end: number; value: string }[] = [];
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    const clean = match[0]
      .replace(/https?:\/\/[^\s)\]]+/giu, '')
      .replace(/\[([^\]]+)\]\(\)/g, '$1')
      .trim();
    if (clean)
      rows.push({
        line: rows.length + 1,
        start: match.index!,
        end: match.index! + match[0].length,
        value: clean,
      });
  }
  return rows;
}
export function evaluationQuote(rows: Pick<Observation, 'text'>[], profile?: Profile) {
  const overhead =
    profile && general(profile) ? JSON.stringify(profileContext(profile)).length / 2 : 0;
  const input = rows.reduce((n, o) => n + Math.ceil(o.text.length / 2.3 + overhead) + 2500, 0);
  const output = rows.length * 2500;
  const second = general(profile) ? [] : rows.filter((o) => focusNames(o.text).length);
  const extra = second.reduce((s, o) => s + Math.ceil(o.text.length / 2.3 + overhead) + 2500, 0);
  return {
    input: input + extra,
    output: output + second.length * 1500,
    cost:
      Math.ceil((0.9 * ((input + extra) * 0.1 + (output + second.length * 1500) * 0.5)) / 10000) /
      100,
  };
}
export function focusNames(text: string) {
  const visible = segments(text)
    .map((l) => l.value)
    .join('\n');
  return [
    ...new Set(
      Array.from(
        visible.matchAll(
          /(?<![\p{L}\p{N}])(?:Bayern|Bavaria|Chiemsee|Tegernsee|Füssen|Oberstdorf|Oberbayern)(?![\p{L}\p{N}])/giu,
        ),
        (m) => m[0],
      ),
    ),
  ];
}
export function evaluationReserve(text: string, question = '', profile?: Profile) {
  if (profile && general(profile)) question += JSON.stringify(profileContext(profile));
  const focus = !general(profile) && focusNames(text).length > 0;
  const input = 2 * new TextEncoder().encode(text + question).length + 5000;
  if (input > 100000) throw Error('Antwort zu lang für den hinterlegten Tarif.');
  return (
    (0.9 * (input * (focus ? 2 : 1) * 0.1 + (outputLimit + (focus ? focusLimit : 0)) * 0.5)) / 1e6
  );
}
export const defaultAnalysisBudget = 2;
// Rounded estimate from the initial panel including targeted checks.
// Recalculate with the actual response lengths as soon as the measurement finishes.
export function forecastAnalysis(count: number) {
  return Math.ceil(count * 0.21) / 100;
}
export function makePlan(
  runId: string,
  rows: Observation[] | number,
  budget: number,
  id: string,
  profile?: Profile,
): EvaluationRun {
  const automatic = typeof rows === 'number';
  const total = automatic ? rows : rows.length;
  const estimate = automatic ? forecastAnalysis(total) : evaluationQuote(rows, profile).cost;
  if (!total || !Number.isFinite(budget) || budget <= 0 || (!automatic && budget < estimate))
    throw new Error('Das Analysebudget reicht für die Prognose nicht aus.');
  return {
    id,
    runId,
    model: judgeModel,
    version: versionFor(profile),
    createdAt: new Date().toISOString(),
    status: 'queued',
    automatic,
    total,
    processed: 0,
    valid: 0,
    cost: 0,
    input: 0,
    output: 0,
    budget,
    estimate,
  };
}
export function evaluationInput(o: Observation, q: Prompt) {
  return JSON.stringify({ frage: q.text, antwort: segments(o.text).map((s) => [s.line, s.value]) });
}
export const regional = (p: Place) =>
  (p.area === 'Teilziel' || p.area === 'Angebot') && isRecommendation(p);
export function indicators(rows: Observation[]) {
  const valid = rows.filter((o) => o.ai?.status === 'ok');
  const brand = valid.filter((o) => o.ai!.visibleBrand);
  const primary = valid.filter((o) => o.ai!.places.some(primaryBavaria));
  const local = valid.filter((o) => o.ai!.places.some(regional));
  const gap = local.filter((o) => !o.ai!.visibleBrand);
  return { valid, brand, primary, local, gap };
}
export function groupPlaces(rows: Observation[], key: (p: Place) => string | undefined) {
  const groups = new Map<string, Set<string>>();
  for (const o of rows)
    for (const p of o.ai?.places ?? []) {
      const name = key(p);
      if (!name) continue;
      if (!groups.has(name)) groups.set(name, new Set());
      groups.get(name)!.add(o.id);
    }
  return [...groups]
    .map(([label, ids]) => ({ label, count: ids.size }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'de'));
}

// This is a text diagnostic, independent of the model's judgement of the role.
export function onlyParentheticalBrand(text: string, profile?: Profile) {
  const pattern = profile && general(profile) ? namePattern(keyNames(profile)) : brandPattern;
  const visible = segments(text)
    .map((l) => l.value)
    .join('\n');
  if (!pattern.test(visible)) return false;
  let outside = visible;
  while (/\([^()]*\)/u.test(outside)) outside = outside.replace(/\([^()]*\)/gu, ' ');
  return !pattern.test(outside);
}
export function brandBreakdown(brand: Observation[], profile?: Profile) {
  const role = (o: Observation) => o.ai?.places.find((p) => isFocus(p))?.role ?? 'Unklar';
  const brackets = brand.filter((o) => onlyParentheticalBrand(o.text, profile));
  const inBrackets = new Set(brackets);
  return {
    Ortszusatz: brand.filter((o) => role(o) === 'Ortszusatz'),
    Erwähnung: brand.filter((o) => role(o) === 'Erwähnung'),
    'Unklare Markenrolle': brand.filter((o) => role(o) === 'Unklar'),
    'Nur in Klammern': brackets,
    'Außerhalb von Klammern': brand.filter((o) => !inBrackets.has(o)),
  };
}
