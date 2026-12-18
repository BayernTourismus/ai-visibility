'use client';
import { clusterReasons } from '@/lib/reason-clusters';
import { useState, useEffect } from 'react';
import { general, legacyProfile, namePattern, keyNames, templates } from '@/lib/profile';
import { metricsFor, type VisibilityKey } from '@/lib/visibility';
import { ArrowUpRight, ChevronRight, Sparkles } from 'lucide-react';
import {
  providerNames,
  providers,
  number,
  percent,
  questionLabels,
  type Observation,
  type Run,
} from '@/lib/domain';
import {
  isFocus,
  brandBreakdown,
  evaluationQuote,
  groupPlaces,
  indicators,
  isBavarian,
  isRecommendation,
  primaryBavaria,
  regional,
  type Place,
} from '@/lib/evaluation';
import { eur } from '@/lib/costs';

export const analysisStatuses = {
  queued: 'Wartet',
  running: 'In Arbeit',
  paused: 'Pausiert',
  stopped: 'Prüfung erforderlich',
  completed: 'Abgeschlossen',
};
const rate = (n: number, d: number) => percent(d ? (100 * n) / d : null);
const groups = {
  Reisemotive: (p: Place) =>
    isBavarian(p) &&
    p.role !== 'Ortszusatz' &&
    p.role !== 'Unklar' &&
    p.motive !== 'Ohne Begründung'
      ? p.motive
      : undefined,
  Teilziele: (p: Place) => (regional(p) ? p.name : undefined),
  Wettbewerber: (p: Place) =>
    p.area === 'Wettbewerber' && isRecommendation(p) ? p.name : undefined,
  Tonalität: (p: Place) =>
    isBavarian(p) && !p.origin && p.role !== 'Ortszusatz' ? p.tone : undefined,
};
type Group = keyof typeof groups | 'Ähnliche Gründe';
const scopes = [
  'Alle',
  'Markennennung',
  'Bayern als Hauptziel empfohlen',
  'Teilziel empfohlen',
  'Teilziel ohne Marke',
  'Prüfhinweise',
  'Ortszusatz',
  'Erwähnung',
  'Unklare Markenrolle',
  'Nur in Klammern',
  'Außerhalb von Klammern',
] as const;
type Scope = (typeof scopes)[number];
function roleName(p: Place, legacy: boolean) {
  return !legacy && p.role === 'Ortszusatz'
    ? 'Zuordnung'
    : !legacy && p.role === 'Hauptziel'
      ? 'Hauptoption'
      : p.role;
}
export function Findings({ o }: { o: Observation }) {
  const a = o.ai;
  if (!a) return null;
  return (
    <section className="ai-detail">
      <h3>KI-Befunde · {a.places.length} Einträge</h3>
      <p>
        {a.model} · {a.version} · {eur(a.cost, 5)} · {a.attempts ?? 1} API-Aufruf(e)
      </p>
      {!!a.flags.length && <p className="ai-note">{a.flags.join(' · ')}</p>}
      {a.places.map((p) => (
        <details key={p.name}>
          <summary>
            <strong>{p.name}</strong> · {p.area} · {roleName(p, a.version !== 'profile-1')} ·{' '}
            {p.stance}
          </summary>
          <p>
            {p.origin ? 'Ortsverzeichnis · nur Textfund' : p.tone} · {p.motive}
            {p.position > 0 ? ' · Listenplatz ' + p.position : ''}
            {p.ranked ? ' · explizite Rangfolge' : ''}
          </p>
          {p.reason && <p>{p.reason}</p>}
          <blockquote>{p.quote}</blockquote>
          {p.support && p.support !== p.quote && <blockquote>{p.support}</blockquote>}
          <small>
            Zeichen {p.start + 1}–{p.end}
            {p.domains.length ? ' · Quellen in der Passage · ' + p.domains.join(', ') : ''}
          </small>
        </details>
      ))}
    </section>
  );
}

export function AiAnalysis({
  run,
  all,
  filtered,
  initialMetric,
  kind,
  open,
  start,
}: {
  run: Run;
  all: Observation[];
  filtered: Observation[];
  initialMetric?: VisibilityKey;
  kind?: string;
  open: (o: Observation) => void;
  start: (budget: number) => Promise<void>;
}) {
  const profile = run.profile ?? legacyProfile;
  const associated = profile.related.length > 0;
  const kindNames = questionLabels(profile),
    visibilityMetrics = metricsFor(profile);
  const show = (label: string) =>
    general(profile)
      ? ((
          {
            'Bayern als Hauptziel empfohlen': 'Direkte Empfehlung',
            'Teilziel empfohlen': templates[profile.template].metric,
            'Teilziel ohne Marke': 'Angebot ohne Namensnennung',
            Ortszusatz: 'Zuordnung',
            Reisemotive: 'Motive',
            Teilziele: templates[profile.template].related,
            Markennennung: 'Nennung',
            'Unklare Markenrolle': 'Unklare Rolle',
          } as Record<string, string>
        )[label] ?? label)
      : label;
  const a = run.analysis;
  const rows = all.filter((o) => o.status === 'valid');
  const estimate = evaluationQuote(rows, profile).cost;
  const [budget, setBudget] = useState(
    String(Math.max(a?.budget ?? run.analysisBudgetEur ?? 2, Math.ceil(estimate * 1.25))),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [scope, setScope] = useState<Scope>(
      visibilityMetrics.find((m) => m.key === initialMetric)?.scope ?? 'Alle',
    ),
    [group, setGroup] = useState<Group>('Reisemotive'),
    [label, setLabel] = useState('');
  const [term, setTerm] = useState(''),
    [page, setPage] = useState(0);
  const [provider, setProvider] = useState('');
  const questions = new Map(run.prompts.map((p) => [p.id, p]));
  const base = filtered.filter((o) => questions.get(o.promptId)?.kind === (kind || 'discovery'));
  const { valid, brand, primary, local, gap } = indicators(base);
  const clusters = group === 'Ähnliche Gründe' ? clusterReasons(valid) : null;
  const category = group === 'Ähnliche Gründe' ? (p: Place) => clusters?.get(p) : groups[group];
  const list = groupPlaces(valid, category).filter((g) => !clusters || g.count > 1);
  const [flag, setFlag] = useState('');
  const flagged = base.filter((o) => o.ai?.flags.length);
  const breakdown = brandBreakdown(brand, profile);
  const subsets: Record<Scope, Observation[]> = {
    ...breakdown,
    Alle: valid,
    Markennennung: brand,
    'Bayern als Hauptziel empfohlen': primary,
    'Teilziel empfohlen': local,
    'Teilziel ohne Marke': gap,
    Prüfhinweise: flagged,
  };
  const matches = (p: Place) =>
    label
      ? category(p) === label
      : scope === 'Markennennung' || scope in breakdown
        ? isFocus(p)
        : scope === 'Bayern als Hauptziel empfohlen'
          ? primaryBavaria(p)
          : scope.startsWith('Teilziel')
            ? regional(p)
            : isBavarian(p);
  const hits = subsets[scope].filter(
    (o) =>
      (!flag || o.ai?.flags.includes(flag)) &&
      (!provider || provider === o.provider) &&
      (!label || o.ai?.places.some(matches)) &&
      (!term ||
        [o.text, questions.get(o.promptId)?.text, ...(o.ai?.places.map((p) => p.reason) ?? [])]
          .join(' ')
          .toLowerCase()
          .includes(term.toLowerCase())),
  );
  function choose(s: Scope, l = '', p = '') {
    setFlag('');
    setScope(s);
    setLabel(l);
    setProvider(p);
    setPage(0);
    setTerm('');
  }
  useEffect(() => {
    if (initialMetric && a)
      document.getElementById('ai-evidence-heading')?.scrollIntoView({ block: 'center' });
  }, [initialMetric, a?.id]);
  const n = valid.length;
  if (!a && run.analysisBudgetEur && run.status !== 'completed' && run.status !== 'partial') {
    return (
      <div className="ai-view">
        <div className="ai-top">
          <div>
            <h2>Automatische KI-Analyse</h2>
            <p>
              {run.status === 'failed'
                ? 'Keine gültigen Antworten für die KI-Analyse.'
                : `Claude Haiku 5.5 bewertet nach Messende alle gültigen Antworten. Separates Budget · ${eur(run.analysisBudgetEur)}`}
            </p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="ai-view">
      <div className="ai-top">
        <div>
          <div className="mini-label">KI-ANALYSE · CLAUDE HAIKU 5.5</div>
          <h2>{a ? analysisStatuses[a.status] : 'Empfehlungen auswerten'}</h2>
          <p>
            {a ? (
              <>
                {a.valid} von {a.total} gültig · {a.processed} verarbeitet ·{' '}
                {a.requests ?? a.processed} Aufrufe mit Verbrauchsdaten ·{' '}
                {number(a.input + a.output)} Tokens · {a.version}
              </>
            ) : (
              <>
                {general(profile) ? 'Profilzuordnungen, Beschreibung, Themen sowie ' : ''}Frage und
                Antwort aller {rows.length} gültigen Einträge dieses Messlaufs gehen für die
                Bewertung an Anthropic. Die Messung selbst bleibt unverändert.
              </>
            )}
          </p>
        </div>
        <div className="ai-spent">
          <strong>{a ? eur(a.cost, 4) : eur(estimate)}</strong>
          <p>{a ? 'von ' + eur(a.budget) + ' · Prognose ' + eur(a.estimate) : 'Prognose netto'}</p>
        </div>
      </div>
      {a && a.status !== 'completed' && <progress value={a.processed} max={a.total} />}
      {!!a?.unconfirmedReserve && (
        <p className="ai-note">
          Zusätzlich bis zu {eur(a.unconfirmedReserve, 4)} geschätzt für eine Zeitüberschreitung
          ohne Verbrauchsmeldung.
        </p>
      )}
      {a?.error && (
        <p role="alert" className="ai-note">
          {a.error} {a.pending && 'Offene Reserve ' + eur(a.pending.reserve, 4)}
        </p>
      )}
      {(!a || a.status === 'paused') && (
        <form
          className="ai-actions"
          onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            setBusy(true);
            try {
              await start(Number(budget));
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Gesamtbudget in €{' '}
            <input
              required
              type="number"
              step=".01"
              min={a ? Math.floor(a.cost * 100) / 100 + 0.01 : Math.max(0.01, estimate)}
              max={1000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </label>
          <button
            className="button button-primary"
            disabled={busy || !rows.length || !['completed', 'partial'].includes(run.status)}
          >
            <Sparkles size={15} />
            {busy ? 'Wird übergeben …' : a ? 'Analyse fortsetzen' : 'Kostenpflichtig analysieren'}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
      {a && (
        <>
          <div className="ai-heading">
            <h3>
              {kindNames[(kind || 'discovery') as keyof typeof kindNames]} · {n} Antworten
            </h3>
            <p>
              {!kind
                ? 'Nur offene Fragen zählen zur spontanen Sichtbarkeit. Profil und Planung sind über „Fragetyp“ abrufbar.'
                : kind !== 'discovery'
                  ? 'Die Frage ist gestützt. Diese Werte zeigen keine spontane Sichtbarkeit.'
                  : 'Jede Antwort zählt pro Kennzahl höchstens einmal.'}
            </p>
          </div>
          <p className="ai-note">
            Vorläufige Einordnung ·{' '}
            <button className="ai-link" onClick={() => choose('Prüfhinweise')}>
              {flagged.length} Antworten mit Prüfhinweisen
            </button>
          </p>
          <div className={associated ? 'ai-kpis' : 'ai-kpis two-metrics'}>
            {scopes.slice(1, associated ? 5 : 3).map((s) => (
              <button
                key={s}
                onClick={() => choose(s)}
                aria-pressed={scope === s && !label && !provider}
              >
                <span>{show(s)}</span>
                <strong>{rate(subsets[s].length, n)}</strong>
                <small>
                  {subsets[s].length} von {n} <ChevronRight size={13} />
                </small>
              </button>
            ))}
          </div>
          {brand.length > 0 && (
            <div className="ai-brand-context">
              <h3>Welche Rolle spielt {profile.name}?</h3>
              <p>
                In {breakdown['Nur in Klammern'].length} von {brand.length} Antworten mit Nennung
                steht der Name ausschließlich in Klammern. Für eine direkte Empfehlung muss die
                Antwort {profile.name} als eigenständige Wahl vorschlagen.
              </p>
              <div>
                {(Object.keys(breakdown) as (keyof typeof breakdown)[]).map((k) => (
                  <button
                    type="button"
                    key={k}
                    aria-pressed={scope === k}
                    onClick={() => {
                      choose(scope === k ? 'Alle' : k);
                      requestAnimationFrame(() =>
                        document
                          .getElementById('ai-evidence-heading')
                          ?.scrollIntoView({ block: 'center' }),
                      );
                    }}
                  >
                    {show(k)} · {breakdown[k].length}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="ai-columns">
            <div>
              <h3>Empfehlungen je Anbieter</h3>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Modell</th>
                      <th>Marke erwähnt</th>
                      <th>Direkt</th>
                      {associated && <th>{templates[profile.template].related}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {providers.map((p) => {
                      const x = indicators(valid.filter((o) => o.provider === p));
                      if (!x.valid.length) return null;
                      return (
                        <tr key={p}>
                          <td>{providerNames[p]}</td>
                          {[x.brand, x.primary, x.local]
                            .slice(0, associated ? 3 : 2)
                            .map((r, i) => (
                              <td key={i}>
                                <button
                                  className="ai-link"
                                  onClick={() => choose(scopes[i + 1], '', p)}
                                >
                                  {r.length}/{x.valid.length}
                                </button>
                              </td>
                            ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p>
                Die Spalte „Direkt“ zählt ausschließlich eigenständige Hauptempfehlungen für{' '}
                {profile.name}.
              </p>
            </div>
            <div>
              <div className="ai-row">
                <h3>Häufige Muster</h3>
                <select
                  aria-label="Gruppierung"
                  value={group}
                  onChange={(e) => {
                    setGroup(e.target.value as Group);
                    choose('Alle');
                  }}
                >
                  {[...Object.keys(groups), 'Ähnliche Gründe']
                    .filter((k) => associated || k !== 'Teilziele')
                    .map((k) => (
                      <option key={k} value={k}>
                        {show(k)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="ai-bars">
                {list.map(({ label: l, count }) => (
                  <button
                    key={l}
                    aria-pressed={label === l}
                    onClick={() => choose('Alle', l === label ? '' : l)}
                  >
                    <span>{l}</span>
                    <span className="ai-track">
                      <span style={{ width: (100 * count) / list[0].count + '%' }} />
                    </span>
                    <b>{count}</b>
                  </button>
                ))}
                {!list.length && <p>Keine passenden Befunde.</p>}
              </div>
              <p>
                {clusters
                  ? 'Ähnliche Formulierungen innerhalb eines Motivs, lokal gruppiert ab zwei Antworten. Der Name zeigt eine Beispielbegründung.'
                  : 'Antworten je Kategorie, Mehrfachzuordnung möglich. Motive und Tonalität beziehen sich auf das gewählte Profil.'}
              </p>
            </div>
          </div>
          <div className="ai-row ai-heading" id="ai-evidence-heading">
            <h3>Textbelege · {hits.length}</h3>
            <div className="ai-actions">
              {scope === 'Prüfhinweise' && (
                <select
                  aria-label="Prüfhinweis"
                  value={flag}
                  onChange={(e) => {
                    setFlag(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">Alle Hinweise</option>
                  {[...new Set(flagged.flatMap((o) => o.ai?.flags ?? []))].sort().map((f) => (
                    <option key={f} value={f}>
                      {f} ({flagged.filter((o) => o.ai?.flags.includes(f)).length})
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Auswahl der Belege"
                value={scope}
                onChange={(e) => choose(e.target.value as Scope)}
              >
                {scopes
                  .filter((s) => associated || !s.startsWith('Teilziel'))
                  .map((s) => (
                    <option key={s} value={s}>
                      {show(s)} ({subsets[s].length})
                    </option>
                  ))}
              </select>
              <input
                placeholder="Name, Frage, Text …"
                aria-label="Belege durchsuchen"
                type="search"
                value={term}
                onChange={(e) => {
                  setTerm(e.target.value);
                  setPage(0);
                }}
              />
            </div>
          </div>
          {(label || provider || term || scope !== 'Alle') && (
            <button className="ai-link" onClick={() => choose('Alle')}>
              {label || providerNames[provider as keyof typeof providerNames] || show(scope)} ·
              Auswahl zurücksetzen ×
            </button>
          )}
          {hits.slice(page * 8, page * 8 + 8).map((o) => {
            const relevant = o.ai?.places.filter(matches) ?? [];
            const p =
              relevant.find(
                (x) =>
                  term &&
                  [x.name, x.reason, x.quote].join(' ').toLowerCase().includes(term.toLowerCase()),
              ) ??
              relevant[0] ??
              o.ai?.places[0];
            return (
              <button key={o.id} className="ai-evidence" onClick={() => open(o)}>
                <span>
                  <b>{providerNames[o.provider]}</b>
                  <small>
                    {o.mode === 'web' ? 'Web angeboten' : 'Ohne Web'} · {o.repeat + 1}
                    {o.review?.state === 'confirmed'
                      ? ' · geprüft'
                      : o.review
                        ? ' · nachprüfen'
                        : ''}
                  </small>
                </span>
                <span>
                  <b>{questions.get(o.promptId)?.text}</b>
                  {p && (
                    <small>
                      {p.name} · {roleName(p, !general(profile))} · {p.stance}
                      {p.reason ? ' · ' + p.reason : ''}
                    </small>
                  )}
                  <span>
                    {scope === 'Markennennung' && (!p || !isFocus(p))
                      ? o.text.split('\n').find((l) => namePattern(keyNames(profile)).test(l))
                      : p?.quote || o.text}
                  </span>
                  {!!o.ai?.flags.length && (
                    <small className="ai-flag">{o.ai.flags.join(' · ')}</small>
                  )}
                </span>
                <ArrowUpRight size={16} />
              </button>
            );
          })}
          {!hits.length && (
            <p>
              {scope === 'Bayern als Hauptziel empfohlen' && !term
                ? 'Keine direkte Empfehlung erkannt. Prüfe auch die Rollen der Nennungen.'
                : 'Keine Belege für diese Auswahl.'}
            </p>
          )}
          {hits.length > 8 && (
            <div className="ai-actions ai-pages">
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                Zurück
              </button>{' '}
              {page + 1} / {Math.ceil(hits.length / 8)}{' '}
              <button disabled={(page + 1) * 8 >= hits.length} onClick={() => setPage(page + 1)}>
                Weiter
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
