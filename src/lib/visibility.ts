import { general, templates, type Profile } from './profile';
import { comparable, selectObservations, type Filters, type Observation, type Run } from './domain';
import { indicators } from './evaluation';

export const visibilityMetrics = [
  {
    key: 'brand',
    label: 'Markensichtbarkeit',
    short: 'Marke',
    description: 'Bayern oder Bavaria im sichtbaren Text',
    scope: 'Markennennung',
    color: '#008ecf',
  },
  {
    key: 'primary',
    label: 'Dachmarkenempfehlung',
    short: 'Dachmarke',
    description: 'Bayern als eigenständiges Hauptziel empfohlen',
    scope: 'Bayern als Hauptziel empfohlen',
    color: '#001f47',
  },
  {
    key: 'local',
    label: 'Regionale Empfehlung',
    short: 'Regional',
    description: 'Mindestens ein bayerisches Teilziel empfohlen',
    scope: 'Teilziel empfohlen',
    color: '#006250',
  },
] as const;
export type VisibilityKey = (typeof visibilityMetrics)[number]['key'];
export function visibility(rows: Observation[]) {
  const { valid, brand, primary, local, gap } = indicators(
    rows.filter((o) => o.status === 'valid'),
  );
  const total = valid.length;
  const counts = { brand: brand.length, primary: primary.length, local: local.length };
  const rate = (n: number) => (total ? (100 * n) / total : null);
  return {
    total,
    counts,
    questions: new Set(valid.map((o) => o.promptId)).size,
    gap: gap.length,
    rates: { brand: rate(counts.brand), primary: rate(counts.primary), local: rate(counts.local) },
  };
}
export function visibilityHistory(run: Run, runs: Run[], rows: Observation[], filters: Filters) {
  return runs
    .filter(
      (r) =>
        r.status === 'completed' &&
        r.analysis?.status === 'completed' &&
        r.analysis.model === run.analysis?.model &&
        r.analysis.version === run.analysis?.version &&
        r.repeats === run.repeats &&
        comparable(r, run),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((r) => {
      const open = selectObservations(r, rows, { ...filters, kind: 'discovery' });
      const x = visibility(open);
      if (!x.total || x.total !== open.length) return [];
      return [
        {
          name: new Intl.DateTimeFormat('de-DE', {
            day: '2-digit',
            month: 'short',
            year: '2-digit',
          }).format(new Date(r.createdAt)),
          ...x.rates,
        },
      ];
    });
}
export function evidenceUrl(runId: string, filters: Filters, metric?: VisibilityKey) {
  const query = new URLSearchParams({ run: runId, tab: 'ai' });
  if (metric) query.set('metric', metric);
  for (const key of ['provider', 'mode', 'topic'] as const)
    if (filters[key]) query.set(key, filters[key]);
  return '/auswertung?' + query.toString();
}

export function metricsFor(p: Profile) {
  return visibilityMetrics
    .filter((m) => m.key !== 'local' || p.related.length)
    .map((m) => {
      if (!general(p)) return m;
      if (m.key === 'brand')
        return {
          ...m,
          label: 'Nennung',
          short: 'Nennung',
          description: p.name + ' oder eine Namensvariante im Text',
        };
      if (m.key === 'primary')
        return {
          ...m,
          label: 'Direkte Empfehlung',
          short: 'Direkt',
          description: p.name + ' als eigenständige Wahl empfohlen',
        };
      return {
        ...m,
        label: templates[p.template].metric,
        short: templates[p.template].related,
        description: 'Mindestens ein zugeordneter Eintrag empfohlen',
      };
    });
}
