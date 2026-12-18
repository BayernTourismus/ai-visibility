import { z } from 'zod';
import { promptInput, type Prompt } from './domain';
import { normalize, profileInput, subjectMention, templates, type ProfileInput } from './profile';

export type Question = z.infer<typeof promptInput>;
export const bundle = z.object({
  format: z.literal('ai-visibility/1'),
  profile: profileInput,
  questions: z.array(promptInput).max(500),
});
export function packageProfile(profile: ProfileInput, prompts: Prompt[]) {
  return bundle.parse({
    format: 'ai-visibility/1',
    profile,
    questions: prompts.filter((p) => p.active),
  });
}
export const questionKey = (text: string) => normalize(text).replace(/[.!?]+$/, '');
export function checkQuestions(rows: Question[], existing: Prompt[], p: ProfileInput) {
  const seen = new Set(existing.map((q) => questionKey(q.text)));
  const words = (s: string) => new Set(questionKey(s).split(/\s+/));
  const candidates = existing.map((q) => words(q.text));
  return rows.map((q) => {
    const key = questionKey(q.text),
      tokens = words(q.text);
    const duplicate = seen.has(key);
    const similar =
      !duplicate &&
      tokens.size >= 5 &&
      candidates.some((set) => {
        if (Math.min(set.size, tokens.size) < 0.8 * Math.max(set.size, tokens.size)) return false;
        let same = 0;
        for (const t of set) if (tokens.has(t)) same++;
        return same >= 0.8 * Math.max(set.size, tokens.size);
      });
    candidates.push(tokens);
    seen.add(key);
    return {
      duplicate,
      similar,
      leading: /\b(beste[nrs]?|alternativlos|überlegen|best|obvious|unbeatable)\b/iu.test(q.text),
      named: q.kind === 'discovery' && subjectMention(q.text, p),
      invalid: !promptInput.safeParse(q).success,
    };
  });
}
export function localSuggestions(p: ProfileInput): Question[] {
  const en = p.language === 'en';
  return p.topics.slice(0, 10).map((topic) => ({
    text: en
      ? 'What options would you recommend for ' +
        (p.audience || 'beginners') +
        ' looking for ' +
        topic +
        ' and why?'
      : 'Welche ' +
        templates[p.template].noun +
        ' eignen sich für ' +
        (p.audience || 'Einsteiger') +
        ', wenn es um ' +
        topic +
        ' geht? Bitte begründe deine Auswahl.',
    kind: 'discovery',
    topic,
    market: p.market,
    language: p.language,
  }));
}
export function parseRows(rows: unknown[][], p: ProfileInput): Question[] {
  const clean = rows.filter((row) => row.some((v) => String(v ?? '').trim()));
  if (!clean.length) throw Error('Keine Fragen gefunden.');
  const header = clean[0].map((x) => normalize(String(x ?? '')));
  const index = (...keys: string[]) => header.findIndex((x) => keys.includes(x));
  const t = index('frage', 'fragetext', 'question', 'text', 'prompt');
  if (t < 0 && clean[0].length > 1)
    throw Error('Mehrere Spalten benötigen eine Kopfzeile mit „Frage“.');
  const body = t < 0 ? clean : clean.slice(1);
  if (!body.length || body.length > 500) throw Error('Bitte 1 bis 500 Fragen importieren.');
  return body.map((r, i) => {
    const cell = (n: number) => String(r[n] ?? '').trim();
    const kind = normalize(cell(index('fragetyp', 'typ', 'kind', 'type')));
    const row = {
      text: cell(t < 0 ? 0 : t),
      topic: cell(index('thema', 'topic')) || p.topics[0] || 'Allgemein',
      kind: ['', 'offen', 'offene suche', 'offene entdeckung', 'discovery'].includes(kind)
        ? 'discovery'
        : ['profil', 'destinationsprofil', 'profile'].includes(kind)
          ? 'profile'
          : ['planung', 'reiseplanung', 'konkrete aufgabe', 'planning'].includes(kind)
            ? 'planning'
            : kind,
      language: cell(index('sprache', 'language')).toLowerCase() || p.language,
      market: cell(index('markt', 'quellmarkt', 'market')).toUpperCase() || p.market,
    };
    const result = promptInput.safeParse(row);
    if (!result.success) {
      if (result.error.issues.every((issue) => ['text', 'topic'].includes(String(issue.path[0]))))
        return row as Question;
      throw Error('Frage ' + (i + 1) + ' prüfen (' + result.error.issues[0].path.join('.') + ').');
    }
    return result.data;
  });
}
