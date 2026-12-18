import {
  profileContext,
  legacyProfile,
  general,
  markets,
  languages,
  namePattern,
  targetId,
  type Profile,
} from './profile';
import type { Pricing, Usage } from './costs';
import { z } from 'zod';

export const providers = ['openai', 'anthropic', 'google'] as const;
export type Provider = (typeof providers)[number];
export const providerNames: Record<Provider, string> = {
  openai: 'OpenAI',
  anthropic: 'Claude',
  google: 'Gemini',
};
export const topics = legacyProfile.topics;
export function questionLabels(p: Pick<Profile, 'template'>) {
  return p.template === 'destination'
    ? kindNames
    : { discovery: 'Offene Entdeckung', profile: 'Profil', planning: 'Konkrete Aufgabe' };
}
export const kindNames = {
  discovery: 'Offene Entdeckung',
  profile: 'Destinationsprofil',
  planning: 'Reiseplanung',
};
export const promptInput = z.object({
  text: z.string().trim().min(15, 'Bitte mindestens 15 Zeichen eingeben.').max(2000),
  topic: z.string().trim().min(1).max(80),
  kind: z.enum(['discovery', 'profile', 'planning']),
  language: z.enum(languages).default('de'),
  market: z.enum(markets).default('DE'),
});
export type Prompt = z.infer<typeof promptInput> & {
  profileId?: string;
  id: string;
  version: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};
export const runInput = z.object({
  profileRevision: z.number().int().positive().optional(),
  name: z.string().trim().min(3).max(100),
  providers: z
    .array(z.enum(providers))
    .min(1)
    .max(3)
    .refine((a) => new Set(a).size === a.length),
  modes: z
    .array(z.enum(['knowledge', 'web']))
    .min(1)
    .max(2)
    .refine((a) => new Set(a).size === a.length),
  repeats: z.number().int().min(1).max(5),
  execution: z.literal('live'),
  analysisBudgetEur: z
    .number()
    .min(0.01)
    .max(1000)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-8)
    .optional(),
  budgetEur: z
    .number()
    .min(0.01)
    .max(100000)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-8),
  promptIds: z.array(z.string()).min(1).max(500),
  maxRequests: z.number().int().min(1).max(6000).default(600),
});
export type Mode = 'knowledge' | 'web';
export type RunConfig = z.infer<typeof runInput>;
export type Run = Omit<RunConfig, 'promptIds'> & {
  profileId?: string;
  profile?: Profile;
  increases?: { date: string; amount: number }[];
  analysis?: import('./evaluation').EvaluationRun;
  id: string;
  createdAt: string;
  finishedAt?: string;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  prompts: Prompt[];
  models: Record<Provider, string>;
  method: string;
  evaluator: string;
  expected: number;
  error?: string;
  pricing: Pricing;
  estimateEur: number;
  pendingCall?: { id: string; reserve: number };
  stopped?: boolean;
  progress?: { cursor: number; spent: number; valid: number };
};
export type Entity = {
  id: string;
  name: string;
  aliases: string[];
  level: 'brand' | 'region' | 'city';
  bavarian: boolean;
  topic: string;
};
export const entities: Entity[] = [
  {
    id: 'bayern',
    name: 'Bayern',
    aliases: ['Bayern', 'Bavaria'],
    level: 'brand',
    bavarian: true,
    topic: '',
  },
  {
    id: 'muenchen',
    name: 'München',
    aliases: ['München', 'Munich'],
    level: 'city',
    bavarian: true,
    topic: 'Kultur & Städte',
  },
  {
    id: 'regensburg',
    name: 'Regensburg',
    aliases: ['Regensburg'],
    level: 'city',
    bavarian: true,
    topic: 'Kultur & Städte',
  },
  {
    id: 'nuernberg',
    name: 'Nürnberg',
    aliases: ['Nürnberg', 'Nuremberg'],
    level: 'city',
    bavarian: true,
    topic: 'Kultur & Städte',
  },
  {
    id: 'bamberg',
    name: 'Bamberg',
    aliases: ['Bamberg'],
    level: 'city',
    bavarian: true,
    topic: 'Kulinarik',
  },
  {
    id: 'bayerischer-wald',
    name: 'Bayerischer Wald',
    aliases: [
      'Bayerischer Wald',
      'Bayerische Wald',
      'Bayerischen Wald',
      'Bayerischem Wald',
      'Bavarian Forest',
    ],
    level: 'region',
    bavarian: true,
    topic: 'Natur & Wandern',
  },
  {
    id: 'chiemgau',
    name: 'Chiemgau',
    aliases: ['Chiemgau'],
    level: 'region',
    bavarian: true,
    topic: 'Seen & Wasser',
  },
  {
    id: 'berchtesgaden',
    name: 'Berchtesgaden',
    aliases: ['Berchtesgaden'],
    level: 'city',
    bavarian: true,
    topic: 'Winterurlaub',
  },
  {
    id: 'tirol',
    name: 'Tirol',
    aliases: ['Tirol', 'Tyrol'],
    level: 'region',
    bavarian: false,
    topic: '',
  },
  {
    id: 'schwarzwald',
    name: 'Schwarzwald',
    aliases: ['Schwarzwald', 'Black Forest'],
    level: 'region',
    bavarian: false,
    topic: '',
  },
  {
    id: 'salzburger-land',
    name: 'Salzburger Land',
    aliases: ['Salzburger Land', 'Salzburger Landes'],
    level: 'region',
    bavarian: false,
    topic: '',
  },
  {
    id: 'baden-wuerttemberg',
    name: 'Baden-Württemberg',
    aliases: ['Baden-Württemberg'],
    level: 'brand',
    bavarian: false,
    topic: '',
  },
];
export type Mention = {
  entityId: string;
  quote: string;
  stance: 'recommended' | 'described' | 'named' | 'discouraged';
};
export type Citation = { url: string; title: string; native: boolean };
export type Observation = {
  ai?: import('./evaluation').Evaluation;
  id: string;
  runId: string;
  promptId: string;
  provider: Provider;
  mode: Mode;
  repeat: number;
  status: 'valid' | 'error' | 'refused' | 'truncated';
  text: string;
  citations: Citation[];
  searched: boolean | null;
  mentions: Mention[];
  themes: string[];
  createdAt: string;
  latency: number;
  tokens: number;
  cost: number | null;
  usage?: Usage;
  searchEur?: number;
  error?: string;
  raw?: unknown;
  review?: { note: string; at: string; state: 'confirmed' | 'needs-review' };
};
export type Store = {
  version: 1;
  profile?: Profile;
  prompts: Prompt[];
  runs: Run[];
  observations: Observation[];
};

export function directory(profile?: Profile): Entity[] {
  if (!profile || !general(profile)) return entities;
  return [
    {
      id: 'target',
      name: profile.name,
      aliases: [profile.name, ...profile.aliases],
      level: 'brand',
      bavarian: true,
      topic: '',
    },
    ...profile.related.map((name, i) => ({
      id: 'related-' + i,
      name,
      aliases: [name],
      level: 'region' as const,
      bavarian: true,
      topic: '',
    })),
    ...profile.competitors.map((name, i) => ({
      id: 'competitor-' + i,
      name,
      aliases: [name],
      level: 'brand' as const,
      bavarian: false,
      topic: '',
    })),
  ];
}
export function analyze(
  text: string,
  profile?: Profile,
): { mentions: Mention[]; themes: string[] } {
  if (general(profile)) text = text.replace(/https?:\/\/[^\s)\]]+/giu, '');
  const sentences = text.split(/(?<=[.!?\n])\s*/u).filter(Boolean);
  const mentions: Mention[] = [];
  for (const entity of directory(profile)) {
    const names = general(profile)
      ? [namePattern(entity.aliases)]
      : entity.aliases.map((alias) => new RegExp(`(?<![\\p{L}])${alias}(?![\\p{L}])`, 'iu'));
    const containsEntity = (fragment: string) => names.some((re) => re.test(fragment));
    const matched = sentences.filter(containsEntity);
    if (!matched.length) continue;
    const classify = (sentence: string): Mention['stance'] => {
      // Keep the full quote as evidence, but do not transfer a recommendation across a contrast.
      const s = sentence
        .split(/[,;]?\s+(?:aber|hingegen|sondern|allerdings|but|instead|however)\b/iu)
        .filter(containsEntity)
        .join(' ');
      return /nicht empfehl|rate.*ab|(?:nicht|weniger|kaum) (?:gut )?geeignet|not recommend|not (?:well )?suited/i.test(
        s,
      )
        ? 'discouraged'
        : /empfehl|eignet|geeignet|ideal|recommend|ideal for/i.test(s)
          ? 'recommended'
          : /\b(?:ist|bietet|offers|is)\b/i.test(s) || s.length > entity.name.length + 18
            ? 'described'
            : 'named';
    };
    const quote = matched.find((s) => classify(s) === 'recommended') ?? matched[0];
    mentions.push({ entityId: entity.id, quote: quote.trim(), stance: classify(quote) });
  }
  if (profile && general(profile))
    return { mentions, themes: profile.topics.filter((t) => namePattern([t]).test(text)) };
  const keywords = [
    /wander|natur|hiking|nationalpark/i,
    /famil|kind|children/i,
    /kultur|muse(?:um|en)|städt|city|unesco/i,
    /kulinar|küche|genuss|bier|food/i,
    /\bsee(?:n|ufer|landschaft|platte|blick|bad|region|urlaub)?\b|(?:starnberger |chiem|tegern|königs|boden|ammer|eib|walchen|staffel|schlier|forggen|wörth|alpen|berg)seen?\b|wasser|\blakes?\b/i,
    /winter|schnee|ski/i,
    /\brad\b|\brad(?:el|ler|wege?|urlaub|reise|route|wandern|sport|netz|verleih|strecke)|fahrrad|radtour|radweg|radfahr|cycling|bike/i,
    /wellness|therme|erholung/i,
    /bahn|zug|ohne auto|train/i,
    /barriere|rollstuhl|accessible/i,
  ];
  return { mentions, themes: topics.filter((_, i) => keywords[i].test(text)) };
}
export type Filters = {
  provider?: string;
  topic?: string;
  mode?: string;
  kind?: string;
  market?: string;
  language?: string;
};
export function selectObservations(run: Run, observations: Observation[], filters: Filters = {}) {
  return observations.filter(
    (o) =>
      o.runId === run.id &&
      (!filters.provider || o.provider === filters.provider) &&
      (!filters.mode || o.mode === filters.mode) &&
      run.prompts.some(
        (p) =>
          p.id === o.promptId &&
          (!filters.topic || p.topic === filters.topic) &&
          (!filters.kind || p.kind === filters.kind) &&
          (!filters.market || p.market === filters.market) &&
          (!filters.language || p.language === filters.language),
      ),
  );
}
export function metrics(observations: Observation[], profile?: Profile) {
  const valid = observations.filter((o) => o.status === 'valid');
  const average = (test: (o: Observation) => boolean) => {
    const groups = new Map<string, number[]>();
    for (const o of valid) {
      const key = `${o.promptId}:${o.provider}:${o.mode}`;
      groups.set(key, [...(groups.get(key) ?? []), Number(test(o))]);
    }
    const rates = [...groups.values()].map((a) => a.reduce((s, x) => s + x, 0) / a.length);
    return rates.length ? (rates.reduce((s, x) => s + x, 0) / rates.length) * 100 : null;
  };
  const own = new Set(
    directory(profile)
      .filter((e) => e.bavarian)
      .map((e) => e.id),
  );
  return {
    n: valid.length,
    failed: observations.length - valid.length,
    questions: new Set(valid.map((o) => o.promptId)).size,
    mention: average((o) => o.mentions.some((m) => m.entityId === targetId(profile))),
    recommendation: average((o) =>
      o.mentions.some((m) => m.entityId === targetId(profile) && m.stance === 'recommended'),
    ),
    regional: average((o) =>
      o.mentions.some((m) => own.has(m.entityId) && m.entityId !== targetId(profile)),
    ),
    citation: average((o) => o.citations.some((c) => c.native)),
    searched: average((o) => o.searched === true),
    cost: observations.reduce((s, o) => s + (o.cost ?? 0), 0),
  };
}
export function comparable(a: Run, b: Run) {
  return (
    (a.profileId ?? 'main') === (b.profileId ?? 'main') &&
    (a.profile?.revision ?? 1) === (b.profile?.revision ?? 1) &&
    JSON.stringify(profileContext(a.profile ?? legacyProfile)) ===
      JSON.stringify(profileContext(b.profile ?? legacyProfile)) &&
    (a.profile?.engine ?? 'bayern-v1') === (b.profile?.engine ?? 'bayern-v1') &&
    a.execution === b.execution &&
    a.method === b.method &&
    a.evaluator === b.evaluator &&
    JSON.stringify(a.models) === JSON.stringify(b.models) &&
    JSON.stringify(a.providers) === JSON.stringify(b.providers) &&
    JSON.stringify(a.modes) === JSON.stringify(b.modes) &&
    JSON.stringify(
      a.prompts.map((p) => [p.id, p.version, p.text, p.topic, p.kind, p.language, p.market]).sort(),
    ) ===
      JSON.stringify(
        b.prompts
          .map((p) => [p.id, p.version, p.text, p.topic, p.kind, p.language, p.market])
          .sort(),
      )
  );
}
export const percent = (n: number | null) =>
  n === null ? '–' : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(n)} %`;
export const number = (n: number) => new Intl.NumberFormat('de-DE').format(n);
export const date = (d: string) =>
  new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short', year: 'numeric' }).format(
    new Date(d),
  );
