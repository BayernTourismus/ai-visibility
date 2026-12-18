import { z } from 'zod';

export const templates = {
  destination: {
    label: 'Reiseziel',
    related: 'Teilziele',
    metric: 'Regionale Empfehlung',
    example: 'Schleswig-Holstein',
    audience: 'Familien mit Kindern',
    topics: ['Urlaub ohne Auto', 'Natur & Wandern', 'Kultur', 'Familienurlaub'],
    noun: 'Reiseziele',
  },
  company: {
    label: 'Unternehmen',
    related: 'Produkte',
    metric: 'Produktempfehlung',
    example: 'Werkraum',
    audience: 'Kleine Handwerksbetriebe',
    topics: ['Schichtplanung', 'Kosten', 'Kundenservice'],
    noun: 'Anbieter',
  },
  product: {
    label: 'Produkt',
    related: 'Varianten',
    metric: 'Empfehlung einer Variante',
    example: 'Zeitbuch',
    audience: 'Mobile Teams',
    topics: ['Zeiterfassung', 'Bedienbarkeit', 'Integrationen'],
    noun: 'Produkte',
  },
  organization: {
    label: 'Organisation',
    related: 'Projekte',
    metric: 'Projektempfehlung',
    example: 'Lesepaten',
    audience: 'Ehrenamtliche',
    topics: ['Leseförderung', 'Weiterbildung', 'Mitmachen'],
    noun: 'Organisationen',
  },
  custom: {
    label: 'Freies Profil',
    related: 'Angebote',
    metric: 'Empfohlenes Angebot',
    example: 'Name oder Marke',
    audience: 'Interessierte',
    topics: ['Allgemein'],
    noun: 'Optionen',
  },
};
export type Template = keyof typeof templates;
export const markets = ['DE', 'AT', 'CH', 'UK', 'US'] as const;
export const languages = ['de', 'en'] as const;
const token = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\n\r,;]+$/, 'Einträge einzeln angeben.');
const tags = z.array(token).max(40);
export const profileFields = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\r\n]+$/),
  template: z.enum(['destination', 'company', 'product', 'organization', 'custom']),
  brief: z.string().trim().max(1200),
  audience: z.string().trim().max(180),
  topics: tags.min(1, 'Bitte mindestens ein Thema angeben.'),
  aliases: tags,
  related: tags,
  competitors: tags,
  domains: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/, 'Domains ohne Pfad angeben.')
        .max(180),
    )
    .max(30),
  language: z.enum(languages),
  market: z.enum(markets),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  logo: z
    .string()
    .max(90000)
    .regex(/^(?:data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*)?$/),
  monthlyLimit: z
    .number()
    .min(0)
    .max(100000)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-8, 'Bitte volle Cent angeben.'),
});
export const normalize = (text: string) =>
  text.trim().normalize('NFC').toLocaleLowerCase('de').replace(/\s+/gu, ' ');
export const profileInput = profileFields.superRefine((p, ctx) => {
  const names = [p.name, ...p.aliases, ...p.related, ...p.competitors].map(normalize);
  if (new Set(names).size !== names.length)
    ctx.addIssue({
      code: 'custom',
      message: 'Name, Varianten, zugehörige Angebote und Wettbewerber müssen eindeutig sein.',
    });
  if (new Set(p.topics.map(normalize)).size !== p.topics.length)
    ctx.addIssue({ code: 'custom', message: 'Themen bitte nur einmal angeben.' });
});
export type ProfileInput = z.infer<typeof profileFields>;
export type Profile = ProfileInput & { revision: number; engine: 'bayern-v1' | 'general-v1' };
export const blankProfile = (template: Template = 'destination'): ProfileInput => ({
  name: '',
  template,
  brief: '',
  audience: '',
  topics: [...templates[template].topics],
  aliases: [],
  related: [],
  competitors: [],
  domains: [],
  language: 'de',
  market: 'DE',
  color: '#00695f',
  logo: '',
  monthlyLimit: 0,
});
export const legacyProfile: Profile = {
  ...blankProfile(),
  name: 'Bayern',
  aliases: ['Bavaria'],
  related: [
    'München',
    'Regensburg',
    'Nürnberg',
    'Bamberg',
    'Bayerischer Wald',
    'Chiemgau',
    'Berchtesgaden',
    'Chiemsee',
    'Tegernsee',
    'Füssen',
    'Oberstdorf',
    'Oberbayern',
  ],
  competitors: ['Tirol', 'Schwarzwald', 'Salzburger Land', 'Baden-Württemberg'],
  topics: [
    'Natur & Wandern',
    'Familienurlaub',
    'Kultur & Städte',
    'Kulinarik',
    'Seen & Wasser',
    'Winterurlaub',
    'Radfahren',
    'Wellness',
    'Ohne Auto',
    'Barrierefreiheit',
  ],
  revision: 1,
  engine: 'bayern-v1',
  color: '#001f47',
};
export const general = (p?: Profile) => p?.engine === 'general-v1';
export const targetId = (p?: Profile) => (general(p) ? 'target' : 'bayern');
export const keyNames = (p: Profile) => [p.name, ...p.aliases];
export const namePattern = (names: string[]) =>
  new RegExp(
    '(?<![\\p{L}\\p{N}])(?:' +
      names.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
      ')(?![\\p{L}\\p{N}])',
    'iu',
  );
export function subjectMention(text: string, p: ProfileInput) {
  const names = [p.name, ...p.aliases, ...p.related, ...p.competitors].filter(Boolean);
  return names.length > 0 && namePattern(names).test(text);
}
export function asProfile(input: ProfileInput, current?: Profile): Profile {
  const keep =
    current?.engine === 'bayern-v1' &&
    (['name', 'template', 'aliases', 'related', 'competitors', 'topics'] as const).every(
      (k) => JSON.stringify(input[k]) === JSON.stringify(legacyProfile[k]),
    );
  return {
    ...input,
    revision: (current?.revision ?? 0) + 1,
    engine: keep ? 'bayern-v1' : 'general-v1',
  };
}

export const panelTopics = (p: Profile, questions: { topic: string }[]) =>
  Array.from(new Set([...p.topics, ...questions.map((q) => q.topic)]));
export const isOwnedDomain = (domain: string, p: Profile) =>
  p.domains.some((d) => {
    const host = d.replace(/^www\./, '');
    return domain === host || domain.endsWith('.' + host);
  });
export function profileContext(p: ProfileInput) {
  const { name, aliases, template, topics, related, competitors, brief } = p;
  return { name, aliases, template, topics, related, competitors, brief };
}
export function allocated(
  runs: import('./domain').Run[],
  month = new Date().toISOString().slice(0, 7),
) {
  return runs.reduce(
    (sum, r) =>
      sum +
      (r.createdAt.startsWith(month)
        ? r.budgetEur + (r.analysisBudgetEur ?? (r.increases ? 0 : r.analysis?.budget) ?? 0)
        : 0) +
      (r.increases ?? []).reduce((n, x) => n + (x.date.startsWith(month) ? x.amount : 0), 0),
    0,
  );
}

export type ProfileSummary = Pick<Profile, 'name' | 'template' | 'color' | 'revision'> & {
  id: string;
  logo?: string;
};
export const profileKey = z.union([z.literal('main'), z.string().uuid()]);
export function profileFromRequest(req: Request) {
  return profileKey.parse(new URL(req.url).searchParams.get('profile') ?? 'main');
}
export function profileUrl(url: string, id: string) {
  if (id === 'main') return url;
  return url + (url.includes('?') ? '&' : '?') + 'profile=' + encodeURIComponent(id);
}
