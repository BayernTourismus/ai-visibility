'use client';

import { ProfileCard, ProfilePicker } from './profile-management';
import { ProjectSetup, type EditorHandle } from './project-setup';
import {
  legacyProfile,
  general,
  profileUrl,
  type ProfileSummary,
  targetId,
  allocated,
  subjectMention,
  isOwnedDomain,
  panelTopics,
} from '@/lib/profile';
import { checkQuestions } from '@/lib/panel';
import { AiAnalysis, Findings, analysisStatuses } from './ai-analysis';
import { defaultAnalysisBudget, forecastAnalysis } from '@/lib/evaluation';
import { Costs, RunCost } from './costs';
import { eur, quote, type Pricing } from '@/lib/costs';
import { Logout, Team } from './access';
import type { Member } from '@/lib/access-store';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Database,
  Eye,
  FileText,
  Wallet,
  Globe2,
  LayoutDashboard,
  Loader2,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Mountain,
  Play,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Telescope,
  TrendingUp,
  X,
} from 'lucide-react';
import { Button } from './ui/button';
import { Modal } from './ui/dialog';
import {
  evidenceUrl,
  visibility,
  visibilityHistory,
  visibilityMetrics,
  metricsFor,
  type VisibilityKey,
} from '@/lib/visibility';
import { VisibilityChart } from './charts';
import {
  date,
  directory,
  questionLabels,
  metrics,
  number,
  percent,
  providerNames,
  providers,
  selectObservations,
  type Filters,
  type Observation,
  type Prompt,
  type Provider,
  type Run,
  type Store,
} from '@/lib/domain';
import { cn } from '@/lib/utils';

type State = Store & {
  profileId: string;
  pricing: Pricing;
  user: Member;
  connections: {
    storage: string;
    queue: boolean;

    providers: {
      id: Provider;
      configured: boolean;
      model: string;
      keyName: string;
      modelName: string;
    }[];
  };
};
type AppContext = {
  data: State;
  reload: () => Promise<void>;
  notify: (message: string) => void;
  openRun: () => void;
  editProfile: (step?: number) => void;
  createProfile: () => void;
};
const Context = createContext<AppContext | null>(null);
function useApp() {
  return useContext(Context)!;
}
async function request(profileId: string, url: string, method: string, body?: unknown) {
  const res = await fetch(profileUrl(url, profileId), {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status === 401) window.location.replace('/login');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Die Aktion ist fehlgeschlagen.');
  return data;
}
const navigation = [
  { href: '/', id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/fragen', id: 'fragen', label: 'Fragenbibliothek', icon: BookOpen },
  { href: '/messlaeufe', id: 'messlaeufe', label: 'Messläufe', icon: Activity },
  { href: '/kosten', id: 'kosten', label: 'Kosten', icon: Wallet },
  { href: '/auswertung', id: 'auswertung', label: 'Auswertung', icon: MessageSquareText },
];
export function Observatory({
  section,
  profileId,
  profiles,
  member,
}: {
  section: string;
  profileId: string;
  profiles: ProfileSummary[];
  member: Member;
}) {
  const router = useRouter();
  const editor = useRef<EditorHandle>(null);
  const path = section === 'dashboard' ? '/' : '/' + section;
  const href = (url: string) => profileUrl(url, profileId);
  function leave(next: () => void) {
    setMobile(false);
    if (editor.current) editor.current.leave(next);
    else next();
  }
  function navigate(url: string) {
    leave(() => {
      setEditing(null);
      router.push(url);
      window.scrollTo(0, 0);
    });
  }
  function guard(url: string) {
    return (e: { preventDefault: () => void }) => {
      setMobile(false);
      if (editor.current) {
        e.preventDefault();
        navigate(href(url));
      }
    };
  }
  function createProfile() {
    if (editing === -1) {
      setMobile(false);
      return;
    }
    leave(() => editProfile(-1));
  }

  const [data, setData] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  function editProfile(step = 0) {
    setEditing(step);
    setMobile(false);
    window.scrollTo(0, 0);
  }
  const [newRun, setNewRun] = useState(false);
  const [mobile, setMobile] = useState(false);
  const reload = useCallback(async () => {
    const res = await fetch(profileUrl('/api/state', profileId), { cache: 'no-store' });
    if (res.status === 401) window.location.replace('/login');
    const next = await res.json();
    if (!res.ok) throw new Error(next.error ?? 'Daten konnten nicht geladen werden.');
    setData({ ...next, profileId });
    setError('');
  }, [profileId]);
  useEffect(() => {
    reload().catch((e) => setError(e.message));
  }, [reload]);
  useEffect(() => {
    if (
      !data?.runs.some(
        (r) =>
          r.analysis?.status === 'running' ||
          r.analysis?.status === 'queued' ||
          r.status === 'running' ||
          (r.status === 'queued' && r.execution === 'live'),
      )
    )
      return;
    const t = setInterval(() => reload().catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [data, reload]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const current = data?.profile
    ? { ...data.profile, id: profileId }
    : profiles.find((p) => p.id === profileId);
  const choices = current
    ? [...profiles.filter((p) => p.id !== profileId), current].sort((a, b) =>
        a.id === 'main' ? -1 : b.id === 'main' ? 1 : a.name.localeCompare(b.name, 'de'),
      )
    : profiles;
  const creating = editing === -1;
  const title =
    navigation.find((n) => n.id === section)?.label ??
    (section === 'methodik' ? 'Messmethodik' : 'Einstellungen');
  return (
    <div
      className="app-shell"
      style={current ? ({ '--project': current.color } as React.CSSProperties) : undefined}
    >
      <aside className={cn('sidebar', mobile && 'sidebar-mobile')}>
        <Link href={href('/')} onNavigate={guard('/')} className="brand">
          <div className="brand-symbol">
            {current?.logo ? (
              <span
                className="project-logo"
                style={{ backgroundImage: 'url(' + current.logo + ')' }}
              />
            ) : (
              <Activity size={24} strokeWidth={1.6} />
            )}
          </div>
          <div>
            AI VISIBILITY<span>OBSERVATORY</span>
          </div>
        </Link>
        <ProfilePicker
          current={current}
          profiles={choices}
          admin={member.admin}
          onSelect={(id) => navigate(profileUrl(path, id))}
          onManage={() => navigate(href('/einstellungen'))}
          onCreate={createProfile}
        />
        <div className="nav-caption">ANALYSE</div>
        <nav>
          {navigation.map((n) => (
            <Link
              key={n.id}
              className={cn('nav-item', section === n.id && 'active')}
              href={href(n.href)}
              onNavigate={guard(n.href)}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {n.id === 'fragen' && data && (
                <small>{data.prompts.filter((p) => p.active).length}</small>
              )}
            </Link>
          ))}
        </nav>
        <div className="nav-caption nav-caption-second">ARBEITSBEREICH</div>
        <nav>
          <Link
            className={cn('nav-item', section === 'methodik' && 'active')}
            href={href('/methodik')}
            onNavigate={guard('/methodik')}
          >
            <ShieldCheck size={18} />
            Messmethodik
          </Link>
          <Link
            className={cn('nav-item', section === 'einstellungen' && 'active')}
            href={href('/einstellungen')}
            onNavigate={guard('/einstellungen')}
          >
            <Settings2 size={18} />
            Einstellungen
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-orbit">
              <Telescope size={22} />
            </div>
            <strong>Von Antworten zu Erkenntnissen.</strong>
            <p>So entstehen die Kennzahlen zur KI-Sichtbarkeit.</p>
            <Link href={href('/methodik')} onNavigate={guard('/methodik')}>
              So messen wir <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="user-profile">
            <div className="avatar">{member.email.slice(0, 2).toUpperCase()}</div>
            <div className="profile-email" title={member.email}>
              {member.email}
              <small>{member.admin ? 'Admin' : 'Projektteam'}</small>
            </div>
            <span className="online-dot" />
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Menü schließen"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobile(!mobile)}
              aria-label="Navigation öffnen"
            >
              <Menu size={20} />
            </button>
            <span>Arbeitsbereich</span>
            <ChevronRight size={13} />
            <strong>{data && (!data.profile || editing !== null) ? 'Projektprofil' : title}</strong>
          </div>
          <div className="topbar-right">
            <span className="topbar-project">
              <span className="online-dot" /> {current?.name ?? 'Einrichtung'}
            </span>
            <Link
              href={href('/methodik')}
              onNavigate={guard('/methodik')}
              className="icon-button"
              aria-label="Hilfe zur Messmethodik"
            >
              <CircleHelp size={18} />
            </Link>
            <Logout notify={setToast} onLeave={leave} />
          </div>
        </header>
        <main>
          {error ? (
            <div className="empty-state">
              <Database size={30} />
              <h2>Daten nicht erreichbar</h2>
              <p>{error}</p>
              <Button onClick={() => reload().catch((e) => setError(e.message))}>
                Erneut versuchen
              </Button>
            </div>
          ) : !data ? (
            <div className="loading-screen">
              <Loader2 className="spin" size={24} />
              <span>Arbeitsbereich wird geladen …</span>
            </div>
          ) : (
            <Context.Provider
              value={{
                data,
                editProfile,
                createProfile,
                reload,
                notify: setToast,
                openRun: () => setNewRun(true),
              }}
            >
              {!data.profile || editing !== null ? (
                data.user.admin ? (
                  <ProjectSetup
                    key={editing ?? 'new'}
                    ref={editor}
                    profileId={profileId}
                    creating={creating}
                    profiles={choices}
                    initialStep={creating ? 0 : (editing ?? 0)}
                    profile={creating ? undefined : data.profile}
                    prompts={creating ? [] : data.prompts}
                    available={data.connections.providers.some(
                      (x) => x.id === 'anthropic' && x.configured,
                    )}
                    onClose={() => {
                      setEditing(null);
                      window.scrollTo(0, 0);
                    }}
                    onSaved={async (plan, id) => {
                      if (creating) {
                        router.push(profileUrl('/einstellungen', id));
                        return;
                      }
                      router.refresh();
                      await reload();
                      setEditing(null);
                      setToast('Profil gespeichert.');
                      setNewRun(plan);
                      window.scrollTo(0, 0);
                    }}
                  />
                ) : (
                  <NoData label="Die Einrichtung durch das Admin-Konto steht noch aus." />
                )
              ) : section === 'dashboard' ? (
                <Dashboard />
              ) : section === 'fragen' ? (
                <Library />
              ) : section === 'messlaeufe' ? (
                <Runs />
              ) : section === 'auswertung' ? (
                <Results />
              ) : section === 'kosten' ? (
                <>
                  <Heading
                    eyebrow="BUDGET & VERBRAUCH"
                    title="API-Kosten"
                    description="Kosten nach Monat, Jahr und Anbieter. Die Verbrauchsdaten stammen aus den Modellantworten."
                  >
                    <Button onClick={() => setNewRun(true)}>
                      <Plus size={16} />
                      Messlauf planen
                    </Button>
                  </Heading>
                  <Costs rows={data.observations} pricing={data.pricing} />
                </>
              ) : section === 'einstellungen' ? (
                <Settings />
              ) : (
                <Methodology />
              )}
              {newRun && <RunDialog onClose={() => setNewRun(false)} />}
            </Context.Provider>
          )}
        </main>
        <footer>
          <span>
            AI Visibility Observatory <span className="footer-separator">/</span> Ein klarer Blick
            auf KI-Sichtbarkeit.
          </span>
          <span>Version 0.3</span>
        </footer>
      </div>
      {toast && (
        <div role="status" className="toast">
          <Check size={17} />
          {toast}
          <button onClick={() => setToast('')} aria-label="Hinweis schließen">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function Heading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
function Badge({ children, color = 'neutral' }: { children: React.ReactNode; color?: string }) {
  return <span className={`badge badge-${color}`}>{children}</span>;
}
function ProviderMark({ id }: { id: Provider }) {
  return (
    <span className={`provider-mark provider-${id}`}>
      {id === 'openai' ? <Sparkles size={15} /> : id === 'anthropic' ? 'A' : <Sparkles size={16} />}
    </span>
  );
}
function RunSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { data } = useApp();
  return (
    <select aria-label="Messwelle" value={value} onChange={(e) => onChange(e.target.value)}>
      {[...data.runs]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
    </select>
  );
}
function FilterBar({
  runId,
  setRunId,
  filters,
  setFilters,
  extra,
}: {
  runId: string;
  setRunId: (id: string) => void;
  filters: Filters;
  setFilters: (f: Filters) => void;
  extra?: React.ReactNode;
}) {
  const { data } = useApp();
  const panel = data.runs.find((r) => r.id === runId)?.prompts ?? [];
  const panelDescription = [
    ...new Set(panel.map((p) => `${p.market} · ${p.language.toUpperCase()}`)),
  ].join(', ');
  const set = (key: keyof Filters, value: string) => setFilters({ ...filters, [key]: value });
  return (
    <div className="filter-bar">
      <div className="filter-group">
        <RunSelect value={runId} onChange={setRunId} />
        <span className="filter-divider" />
        <select
          aria-label="Modell filtern"
          value={filters.provider ?? ''}
          onChange={(e) => set('provider', e.target.value)}
        >
          <option value="">Alle Modelle</option>
          {providers.map((p) => (
            <option key={p} value={p}>
              {providerNames[p]}
            </option>
          ))}
        </select>
        <select
          aria-label="Messmodus filtern"
          value={filters.mode ?? ''}
          onChange={(e) => set('mode', e.target.value)}
        >
          <option value="">Beide Messmodi</option>
          <option value="knowledge">Ohne Websuche</option>
          <option value="web">Websuche angeboten</option>
        </select>
      </div>
      {extra ?? (
        <div className="filter-note">
          <Globe2 size={14} /> {panelDescription}
        </div>
      )}
    </div>
  );
}
function useSelection() {
  const { data } = useApp();
  const latest = [...data.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const [runId, setRunId] = useState(latest?.id ?? '');
  const [filters, setFilters] = useState<Filters>({});
  const run = data.runs.find((r) => r.id === runId) ?? latest;
  return { run, runId: run?.id ?? '', setRunId, filters, setFilters };
}
function NoData({
  label = 'Für diese Auswahl liegen noch keine Antworten vor.',
}: {
  label?: string;
}) {
  return (
    <div className="empty-state">
      <MessageSquareText size={28} />
      <h3>Noch keine Ergebnisse</h3>
      <p>{label}</p>
    </div>
  );
}

function Dashboard() {
  const { data, openRun } = useApp();
  const s = useSelection();
  const profile = s.run ? (s.run.profile ?? legacyProfile) : data.profile!;
  const topics = panelTopics(profile, s.run?.prompts ?? []);
  if (!s.run && !data.prompts.some((q) => q.active)) {
    return (
      <Heading
        eyebrow="DEIN ÜBERBLICK"
        title={profile.name + ' im Blick der KI.'}
        description="Lege die ersten Fragen für dieses Profil an oder aktiviere vorhandene Fragen."
      >
        <Link className="button button-primary" href={profileUrl('/fragen', data.profileId)}>
          <BookOpen size={16} /> Zur Fragenbibliothek
        </Link>
      </Heading>
    );
  }
  if (!s.run)
    return (
      <>
        <Heading
          eyebrow="DEIN ÜBERBLICK"
          title={profile.name + ' im Blick der KI.'}
          description="Starte eine erste Messung, um deinen Arbeitsbereich zu füllen."
        >
          <Button onClick={openRun}>
            <Plus size={16} />
            Messlauf starten
          </Button>
        </Heading>
        <NoData />
      </>
    );
  const selected = selectObservations(s.run, data.observations, {
    ...s.filters,
    kind: 'discovery',
  });
  const ai = visibility(selected);
  const a = s.run.analysis;
  const history = visibilityHistory(s.run, data.runs, data.observations, s.filters);
  const valid = selected.filter((o) => o.status === 'valid');
  const web = valid.filter((o) => o.mode === 'web');
  const cited = web.filter((o) => o.citations.some((c) => c.native)).length;
  const evidence = (key?: VisibilityKey, filters: Filters = {}) =>
    profileUrl(evidenceUrl(s.runId, { ...s.filters, ...filters }, key), data.profileId);
  const visibilityMetrics = metricsFor(profile);
  const activeTopics = topics.filter((t) =>
    s.run.prompts.some((p) => p.kind === 'discovery' && p.topic === t),
  );
  const subtitle = a
    ? analysisStatuses[a.status]
    : s.run.status === 'running' || s.run.status === 'queued'
      ? 'Messung läuft'
      : 'Noch keine KI-Analyse';
  const icons = { brand: Eye, primary: Target, local: Mountain };
  return (
    <>
      <Heading
        eyebrow="KI-SICHTBARKEIT"
        title={profile.name + ' im Blick der KI.'}
        description={'Wie häufig nennen und empfehlen die Modelle ' + profile.name + '?'}
      >
        <a
          className="button button-outline"
          href={profileUrl(`/api/export?run=${s.runId}`, data.profileId)}
        >
          <ArrowDownToLine size={15} />
          Exportieren
        </a>
        <Button onClick={openRun}>
          <Plus size={17} />
          Neuer Messlauf
        </Button>
      </Heading>
      <FilterBar {...s} />
      <div className="visibility-meta">
        <span>
          <Sparkles size={16} /> KI-Analyse · {subtitle}
        </span>
        <span>
          {ai.questions} offene Fragen · {number(ai.total)} von {number(valid.length)} gültigen
          Antworten ausgewertet
        </span>
      </div>
      <div className={profile.related.length ? 'stats-grid' : 'stats-grid two-metrics'}>
        {visibilityMetrics.map(({ key, label, description, color }) => {
          const Icon = icons[key];
          return (
            <Link
              key={key}
              href={evidence(key)}
              className="stat-card"
              title={description + ' · Belege ansehen'}
            >
              <div className="stat-label">
                <Icon size={18} color={color} />
                {label}
                <ArrowUpRight size={15} />
              </div>
              <div className="stat-value">
                {percent(ai.rates[key])}
                <small>
                  {ai.total ? number(ai.counts[key]) + ' von ' + number(ai.total) : 'Keine Daten'}
                </small>
              </div>
              <div className="progress-track">
                <div style={{ width: (ai.rates[key] ?? 0) + '%', background: color }} />
              </div>
              <div className="stat-detail">{description}</div>
            </Link>
          );
        })}
      </div>
      {(!ai.total || a?.error) && (
        <p className="dashboard-alert">
          {a?.error ??
            (valid.length
              ? 'Die KI-Auswertung für diese Auswahl steht noch aus.'
              : 'Für diese Auswahl liegen keine gültigen Antworten auf offene Fragen vor.')}{' '}
          <Link href={evidence()}>Zur KI-Analyse →</Link>
        </p>
      )}
      <div className="dashboard-main-grid">
        <section className="panel model-panel">
          <div className="panel-heading">
            <div>
              <h2>Die Modelle im Vergleich</h2>
              <p>Alle Modelle im gewählten Messmodus · Anteile je Modell</p>
            </div>
          </div>
          <div className="comparison-scroll">
            <table className="model-comparison">
              <thead>
                <tr>
                  <th>Modell</th>
                  {visibilityMetrics.map((m) => (
                    <th key={m.key} title={m.description}>
                      {m.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.run.providers.map((id) => {
                  const x = visibility(
                    selectObservations(s.run, data.observations, {
                      ...s.filters,
                      kind: 'discovery',
                      provider: id,
                    }),
                  );
                  return (
                    <tr key={id} className={s.filters.provider === id ? 'is-selected' : ''}>
                      <th scope="row">
                        <button
                          onClick={() =>
                            s.setFilters({
                              ...s.filters,
                              provider: s.filters.provider === id ? '' : id,
                            })
                          }
                          aria-pressed={s.filters.provider === id}
                        >
                          <ProviderMark id={id} />
                          <span>
                            {providerNames[id]}
                            <small>{x.total} Antworten</small>
                          </span>
                        </button>
                      </th>
                      {visibilityMetrics.map((m) => (
                        <td key={m.key}>
                          <Link
                            href={evidence(m.key, { provider: id })}
                            aria-label={
                              providerNames[id] + ' · ' + m.label + ' · ' + percent(x.rates[m.key])
                            }
                            title={m.label + ' · ' + x.counts[m.key] + ' von ' + x.total}
                          >
                            {percent(x.rates[m.key])}
                            <span className="progress-track">
                              <span
                                style={{ width: (x.rates[m.key] ?? 0) + '%', background: m.color }}
                              />
                            </span>
                          </Link>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Link className="panel-link" href={evidence()}>
            Antworten und Textbelege ansehen <ArrowRight size={14} />
          </Link>
        </section>
        <section className="panel basis-panel">
          <div className="panel-heading">
            <div>
              <h2>Zur Messung</h2>
              <p>Offene Fragen in der Auswahl</p>
            </div>
            <ShieldCheck size={18} />
          </div>
          <dl>
            <div>
              <dt>Ausgewertete Antworten</dt>
              <dd>{number(ai.total)}</dd>
            </div>
            <div>
              <dt>Mit Prüfhinweis</dt>
              <dd>
                {ai.total
                  ? selected.filter((o) => o.ai?.status === 'ok' && o.ai.flags.length).length
                  : '–'}
              </dd>
            </div>
            <div>
              <dt>Mit Quelle bei angebotener Websuche</dt>
              <dd>{web.length ? cited + ' von ' + web.length : '–'}</dd>
            </div>
            <div>
              <dt>Vergleichbare Messwellen</dt>
              <dd>{history.length}</dd>
            </div>
          </dl>
          <Link href={profileUrl('/methodik', data.profileId)} className="panel-link">
            Zur Messmethodik <ArrowUpRight size={14} />
          </Link>
        </section>
      </div>
      {history.length > 1 && (
        <section className="panel trend-panel">
          <div className="panel-heading">
            <div>
              <h2>Sichtbarkeit im Zeitverlauf</h2>
              <p>
                Vollständig ausgewertete Messwellen mit gleichem Fragenpanel und Bewertungsmodell
              </p>
            </div>
          </div>
          <div className="chart-legend">
            {visibilityMetrics.map((m) => (
              <span key={m.key}>
                <i style={{ background: m.color }} />
                {m.label}
              </span>
            ))}
          </div>
          <VisibilityChart data={history} visibilityMetrics={visibilityMetrics} />
        </section>
      )}
      <div className="dashboard-bottom-grid">
        <section className="panel heatmap-panel">
          <div className="panel-heading">
            <div>
              <h2>Themen im Fokus</h2>
              <p>Kennzahlen nach Thema</p>
            </div>
          </div>
          <div className="heatmap">
            <div className="heatmap-row heatmap-head">
              <span>THEMA</span>
              {visibilityMetrics.map((m) => (
                <span key={m.key} title={m.label}>
                  {m.short}
                </span>
              ))}
            </div>
            {activeTopics.map((topic) => {
              const x = visibility(selectObservations(s.run, selected, { topic }));
              return (
                <div key={topic} className="heatmap-row">
                  <span>
                    <Link href={evidence(undefined, { topic })}>{topic}</Link>
                  </span>
                  {visibilityMetrics.map((m) => {
                    const v = x.rates[m.key];
                    return (
                      <span key={m.key}>
                        <Link
                          href={evidence(m.key, { topic })}
                          aria-label={topic + ' · ' + m.label + ' · ' + percent(v)}
                          title={m.label + ' · ' + x.counts[m.key] + ' von ' + x.total}
                          className={`heat-cell heat-${v === null ? 'none' : v >= 75 ? 'high' : v >= 50 ? 'mid' : 'low'}`}
                        >
                          {percent(v)}
                        </Link>
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="panel-footnote">
            Jede Antwort zählt pro Kennzahl höchstens einmal. Kleine Fallzahlen bitte vorsichtig
            interpretieren.
          </div>
        </section>
        <section className="insight-panel">
          <div className="insight-top">
            <span className="insight-icon">
              <Telescope size={21} />
            </span>
            <Badge color="light">EINORDNUNG</Badge>
          </div>
          <h2>Nennung oder Empfehlung?</h2>
          <p>
            Eine Nennung macht {profile.name} sichtbar. Für eine direkte Empfehlung muss das Modell{' '}
            {profile.name} selbst als passende Wahl vorschlagen.
          </p>
          {ai.total > 0 && profile.related.length > 0 && (
            <p>
              <strong>
                {ai.gap} von {ai.total}
              </strong>{' '}
              Antworten empfehlen ein zugeordnetes Angebot, ohne {profile.name} zu nennen.
            </p>
          )}
          <Link href={evidence()}>
            KI-Analyse öffnen <ArrowUpRight size={16} />
          </Link>
        </section>
      </div>
    </>
  );
}

function Library() {
  const { data, reload, notify, openRun, editProfile } = useApp();
  const profile = data.profile!,
    topics = panelTopics(profile, data.prompts),
    kindNames = questionLabels(profile);
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('');
  const [kind, setKind] = useState('');
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Prompt | 'new' | null>(null);
  const filtered = data.prompts.filter(
    (p) =>
      p.active !== archived &&
      (!search || p.text.toLowerCase().includes(search.toLowerCase())) &&
      (!topic || p.topic === topic) &&
      (!kind || p.kind === kind),
  );
  const toggle = async (p: Prompt) => {
    try {
      await request(data.profileId, `/api/prompts/${p.id}`, 'PATCH', {
        version: p.version,
        active: !p.active,
      });
      await reload();
      notify(
        p.active
          ? 'Frage archiviert. Bestehende Messläufe bleiben unverändert.'
          : 'Frage wieder aktiviert.',
      );
    } catch (e) {
      notify((e as Error).message);
    }
  };
  return (
    <>
      <Heading
        eyebrow="DAS FUNDAMENT DEINER MESSUNG"
        title="Gute Fragen. Klare Erkenntnisse."
        description="Verwalte dein Fragenpanel – nachvollziehbar, versioniert und bereit für den nächsten Messlauf."
      >
        {data.user.admin && (
          <Button variant="outline" onClick={() => editProfile(2)}>
            Fragen importieren
          </Button>
        )}
        {data.user.admin && (
          <Button variant="outline" onClick={() => editProfile()}>
            KI-Assistent
          </Button>
        )}
        <Button onClick={() => setEditing('new')}>
          <Plus size={17} />
          Neue Frage
        </Button>
      </Heading>
      <div className="library-summary">
        <div>
          <span className="summary-icon">
            <BookOpen size={19} />
          </span>
          <strong>{data.prompts.filter((p) => p.active).length}</strong>
          <span>aktive Fragen</span>
        </div>
        {Object.entries(kindNames).map(([k, label]) => (
          <button
            key={k}
            className={cn('summary-type', kind === k && 'selected')}
            onClick={() => setKind(kind === k ? '' : k)}
          >
            <span className={`kind-dot kind-${k}`} />
            {label}
            <strong>{data.prompts.filter((p) => p.active && p.kind === k).length}</strong>
          </button>
        ))}
      </div>
      <section className="panel">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              placeholder="Fragen durchsuchen …"
              aria-label="Fragen durchsuchen"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="toolbar-filters">
            <select
              aria-label="Thema filtern"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            >
              <option value="">Alle Themen</option>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="Fragenstatus"
              value={String(archived)}
              onChange={(e) => setArchived(e.target.value === 'true')}
            >
              <option value="false">Aktive Fragen</option>
              <option value="true">Archivierte Fragen</option>
            </select>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table prompt-table">
            <thead>
              <tr>
                <th>FRAGE</th>
                <th>THEMA</th>
                <th>FRAGETYP</th>
                <th>MARKT</th>
                <th>VERSION</th>
                <th>
                  <span className="sr-only">Aktionen</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td>
                    <button className="question-text" onClick={() => setEditing(p)}>
                      {p.text}
                    </button>
                    <small className="table-subtext">
                      {p.id.startsWith('prompt-')
                        ? p.id.replace('prompt-', general(profile) ? 'Q-' : 'BY-')
                        : `${general(profile) ? 'Q' : 'BY'}-${p.id.slice(0, 5)}`}
                    </small>
                  </td>
                  <td>
                    <Badge>{p.topic}</Badge>
                  </td>
                  <td>
                    <span className="kind-label">
                      <span className={`kind-dot kind-${p.kind}`} />
                      {kindNames[p.kind]}
                    </span>
                  </td>
                  <td>
                    <span className="market-label">
                      {p.market} <span>· {p.language.toUpperCase()}</span>
                    </span>
                  </td>
                  <td>
                    <span className="version-label">v{p.version}</span>
                  </td>
                  <td>
                    <button className="text-link" onClick={() => toggle(p)}>
                      {p.active ? 'Archivieren' : 'Aktivieren'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && <NoData label="Keine Fragen entsprechen deinen Filtern." />}
        <div className="table-footer">
          <span>
            {filtered.length} Fragen {archived ? 'im Archiv' : 'im aktiven Panel'}
          </span>
          <span>
            Änderungen werden versioniert <ShieldCheck size={13} />
          </span>
        </div>
      </section>
      <div className="callout">
        <BookOpen size={19} />
        <div>
          <strong>Ein konstantes Panel macht Veränderungen vergleichbar.</strong>
          <p>
            Bearbeitete Fragen erhalten eine neue Version. Bereits gestartete Messläufe behalten den
            ursprünglichen Wortlaut.
          </p>
        </div>
        <Button variant="outline" onClick={openRun}>
          Messlauf planen <ArrowRight size={15} />
        </Button>
      </div>
      {editing && (
        <PromptDialog
          prompt={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function PromptDialog({ prompt, onClose }: { prompt?: Prompt; onClose: () => void }) {
  const { data, reload, notify } = useApp();
  const profile = data.profile!,
    topics = panelTopics(profile, data.prompts),
    kindNames = questionLabels(profile);
  const [text, setText] = useState(prompt?.text ?? '');
  const [topic, setTopic] = useState(prompt?.topic ?? topics[0]);
  const [kind, setKind] = useState(prompt?.kind ?? 'discovery');
  const [language, setLanguage] = useState(prompt?.language ?? profile.language);
  const [market, setMarket] = useState(prompt?.market ?? profile.market);
  const [warning] = checkQuestions(
    [{ text, topic, kind, language, market }],
    data.prompts.filter((q) => q.id !== prompt?.id),
    profile,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request(
        data.profileId,
        prompt ? `/api/prompts/${prompt.id}` : '/api/prompts',
        prompt ? 'PATCH' : 'POST',
        { text, topic, kind, language, market, ...(prompt ? { version: prompt.version } : {}) },
      );
      await reload();
      notify(prompt ? 'Neue Fragenversion gespeichert.' : 'Frage zur Bibliothek hinzugefügt.');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onOpenChange={(v) => !v && !busy && onClose()}
      title={prompt ? 'Frage bearbeiten' : 'Neue Frage'}
      description="Formuliere so, wie ein Gast fragen würde."
    >
      <form onSubmit={submit}>
        <label className="field-label" htmlFor="question">
          Fragestellung
        </label>
        <textarea
          id="question"
          required
          minLength={15}
          maxLength={2000}
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Welche Regionen eignen sich für …?"
        />
        <div className="form-grid">
          <label>
            Thema
            <select value={topic} onChange={(e) => setTopic(e.target.value)}>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Fragetyp
            <select value={kind} onChange={(e) => setKind(e.target.value as Prompt['kind'])}>
              {Object.entries(kindNames).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sprache
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Prompt['language'])}
            >
              <option value="de">Deutsch</option>
              <option value="en">Englisch</option>
            </select>
          </label>
          <label>
            Quellmarkt
            <select value={market} onChange={(e) => setMarket(e.target.value as Prompt['market'])}>
              {[
                ['DE', 'Deutschland'],
                ['AT', 'Österreich'],
                ['CH', 'Schweiz'],
                ['UK', 'Vereinigtes Königreich'],
                ['US', 'USA'],
              ].map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="form-info">
          <ShieldCheck size={16} />
          <span>
            {kind === 'discovery'
              ? 'Offene Fragen sollten keine beobachteten Namen vorgeben. Sie bilden die Basis der Sichtbarkeitsquote.'
              : 'Profil- und Planungsfragen fließen nicht in die offene Nennquote ein.'}
          </span>
        </div>
        {text && (
          <p>
            {warning.duplicate
              ? 'Frage bereits vorhanden. '
              : warning.similar
                ? 'Ähnliche Frage vorhanden. '
                : ''}
            {warning.named ? 'Diese Frage gibt einen beobachteten Namen vor. ' : ''}
            {warning.leading ? 'Bitte suggestive Formulierung prüfen.' : ''}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button variant="outline" type="button" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button disabled={busy}>
            {busy && <Loader2 className="spin" size={15} />}Frage speichern
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Runs() {
  const { data, openRun } = useApp();
  const router = useRouter();
  return (
    <>
      <Heading
        eyebrow="AUTOMATISIERT. DOKUMENTIERT. VERGLEICHBAR."
        title="Deine Messläufe."
        description="Plane neue Messungen und verfolge den Weg von der Frage zur auswertbaren Antwort."
      >
        <Button onClick={openRun}>
          <Plus size={17} />
          Neuer Messlauf
        </Button>
      </Heading>
      <div className="run-summary">
        <div>
          <span className="tiny-dot dot-green" />
          {data.runs.filter((r) => r.status === 'completed').length} abgeschlossen
        </div>
        <div>
          <span className="tiny-dot dot-blue" />
          {data.runs.filter((r) => ['queued', 'running'].includes(r.status)).length} ausstehend oder
          aktiv
        </div>
        <div>
          <MessageSquareText size={15} />
          {number(data.observations.length)} gespeicherte{' '}
          {data.observations.length === 1 ? 'Antwort' : 'Antworten'}
        </div>
      </div>
      <div className="run-list">
        {[...data.runs]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((run) => {
            const obs = data.observations.filter((o) => o.runId === run.id);
            const valid = obs.filter((o) => o.status === 'valid').length;
            const labels = {
              queued: 'Geplant',
              running: 'Läuft',
              completed: 'Abgeschlossen',
              partial: 'Teilweise abgeschlossen',
              failed: 'Fehlgeschlagen',
            };
            return (
              <section className="panel run-card" key={run.id}>
                <div className="run-card-heading">
                  <div className="run-icon">
                    <Activity size={21} />
                  </div>
                  <div className="run-title">
                    <h2>{run.name}</h2>
                    <p>
                      {date(run.createdAt)} <span>·</span> {run.prompts.length}{' '}
                      {run.prompts.length === 1 ? 'Frage' : 'Fragen'} <span>·</span> {run.repeats}{' '}
                      {run.repeats === 1 ? 'Wiederholung' : 'Wiederholungen'}
                    </p>
                  </div>
                  <Badge
                    color={
                      run.status === 'completed'
                        ? 'green'
                        : run.status === 'failed'
                          ? 'red'
                          : 'amber'
                    }
                  >
                    {run.status === 'completed' && <Check size={12} />}
                    {run.stopped ? 'Gestoppt' : labels[run.status]}
                  </Badge>
                  <Badge color="blue">Live</Badge>
                </div>
                <div className="run-card-body">
                  <div>
                    <span className="mini-label">KI-MODELLE</span>
                    <div className="provider-stack">
                      {run.providers.map((p) => (
                        <span key={p}>
                          <ProviderMark id={p} />
                          {providerNames[p]}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="mini-label">MESSMODI</span>
                    <p>
                      {run.modes.length === 2
                        ? 'Wissen + Websuche angeboten'
                        : run.modes[0] === 'web'
                          ? 'Websuche angeboten'
                          : 'Ohne Websuche'}
                    </p>
                  </div>
                  <div className="run-progress">
                    <div>
                      <span>
                        {number(valid)} / {number(run.expected)} auswertbar
                      </span>
                      <strong>{Math.round((obs.length / run.expected) * 100)} %</strong>
                    </div>
                    <div className="progress-track">
                      <div style={{ width: `${(obs.length / run.expected) * 100}%` }} />
                    </div>
                  </div>
                </div>
                <RunCost run={run} rows={obs} />
                {run.analysis ? (
                  <Link
                    className="run-analysis"
                    href={profileUrl(`/auswertung?run=${run.id}&tab=ai`, data.profileId)}
                  >
                    <Sparkles size={15} />
                    <strong>KI-Analyse · {analysisStatuses[run.analysis.status]}</strong>
                    <span>
                      {run.analysis.processed} / {run.analysis.total} verarbeitet ·{' '}
                      {eur(run.analysis.cost, 4)} von {eur(run.analysis.budget)}
                    </span>
                    <ArrowRight size={14} />
                  </Link>
                ) : (
                  run.analysisBudgetEur && (
                    <p className="run-analysis">
                      <Sparkles size={15} />
                      {run.status === 'failed'
                        ? 'Keine gültigen Antworten für die KI-Analyse.'
                        : `Automatische KI-Analyse nach Messende · Budget ${eur(run.analysisBudgetEur)}`}
                    </p>
                  )
                )}
                {run.analysis?.error && <div className="form-error">{run.analysis.error}</div>}
                {run.error && <div className="form-error">{run.error}</div>}
                <div className="run-card-footer">
                  <span>
                    <ShieldCheck size={13} />
                    {run.method}
                  </span>
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        router.push(profileUrl(`/auswertung?run=${run.id}`, data.profileId))
                      }
                    >
                      Auswertung öffnen <ArrowRight size={14} />
                    </Button>
                  </div>
                </div>
              </section>
            );
          })}
      </div>
      {!data.runs.length && <NoData label="Erstelle deinen ersten Messlauf." />}
    </>
  );
}

function Results() {
  const { data, reload } = useApp();
  const s = useSelection();
  const profile = s.run ? (s.run.profile ?? legacyProfile) : data.profile!;
  const topics = panelTopics(profile, s.run?.prompts ?? []);
  const [tab, setTab] = useState('answers');
  const [metric, setMetric] = useState<VisibilityKey>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Observation | null>(null);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get('tab') === 'ai') setTab('ai');
    if (query.get('run')) s.setRunId(query.get('run')!);
    const provider = providers.find((p) => p === query.get('provider'));
    const topic = query.get('topic') || undefined;
    const mode = ['web', 'knowledge'].find((m) => m === query.get('mode'));
    setMetric(visibilityMetrics.find((m) => m.key === query.get('metric'))?.key);
    if (topic || provider || mode) s.setFilters({ topic, provider, mode });
  }, []); // Initial URL selection; subsequent filters stay local.
  useEffect(() => setPage(0), [s.runId, s.filters, search, tab]);
  if (!s.run) return <NoData />;
  const all = selectObservations(s.run, data.observations, s.filters);
  const rows = all.filter(
    (o) =>
      !search ||
      `${o.text} ${s.run.prompts.find((p) => p.id === o.promptId)?.text ?? ''}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const discovery = all.filter(
    (o) => s.run.prompts.find((p) => p.id === o.promptId)?.kind === 'discovery',
  );
  const m = metrics(discovery, profile);
  const kindNames = questionLabels(profile);
  const sourceMap = new Map<string, { count: number; urls: Set<string> }>();
  for (const o of all.filter((o) => o.status === 'valid'))
    for (const domain of new Set(
      o.citations
        .filter((c) => c.native)
        .flatMap((c) => {
          try {
            return [new URL(c.url).hostname.replace(/^www\./, '')];
          } catch {
            return [];
          }
        }),
    )) {
      const entry = sourceMap.get(domain) ?? { count: 0, urls: new Set<string>() };
      entry.count++;
      for (const c of o.citations) if (c.native && c.url.includes(domain)) entry.urls.add(c.url);
      sourceMap.set(domain, entry);
    }
  const sources = [...sourceMap.entries()].sort((a, b) => b[1].count - a[1].count);
  const validN = all.filter((o) => o.status === 'valid').length;
  return (
    <>
      <Heading
        eyebrow="VON DER KENNZAHL ZUM BELEG"
        title={'Was die KI über ' + profile.name + ' sagt.'}
        description="Vergleiche Originalantworten, untersuche Themen und prüfe die zitierten Quellen."
      >
        <a
          className="button button-outline"
          href={profileUrl(`/api/export?run=${s.runId}`, data.profileId)}
        >
          <ArrowDownToLine size={15} />
          CSV exportieren
        </a>
      </Heading>
      <FilterBar {...s} extra={<Badge color="blue">Anbieterantworten</Badge>} />
      <div className="results-subfilters">
        <select
          aria-label="Auswertungsthema"
          value={s.filters.topic ?? ''}
          onChange={(e) => s.setFilters({ ...s.filters, topic: e.target.value })}
        >
          <option value="">Alle Themen</option>
          {topics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Fragetyp filtern"
          value={s.filters.kind || (tab === 'ai' ? 'discovery' : '')}
          onChange={(e) => s.setFilters({ ...s.filters, kind: e.target.value })}
        >
          {tab !== 'ai' && <option value="">Alle Fragetypen</option>}
          {Object.entries(kindNames).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <select
          aria-label="Quellmarkt filtern"
          value={s.filters.market ?? ''}
          onChange={(e) => s.setFilters({ ...s.filters, market: e.target.value })}
        >
          <option value="">Alle Quellmärkte</option>
          {['DE', 'AT', 'CH', 'UK', 'US'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Sprache filtern"
          value={s.filters.language ?? ''}
          onChange={(e) => s.setFilters({ ...s.filters, language: e.target.value })}
        >
          <option value="">Alle Sprachen</option>
          <option value="de">Deutsch</option>
          <option value="en">Englisch</option>
        </select>
        <span>
          {number(tab === 'ai' && !s.filters.kind ? discovery.length : all.length)} Antworten in der
          Auswahl
        </span>
      </div>
      {tab !== 'ai' && (
        <div className="result-summary">
          <span>
            <Eye size={16} />
            <strong>{percent(m.mention)}</strong> Nennquote
          </span>
          <span>
            <Target size={16} />
            <strong>{percent(m.recommendation)}</strong> Empfehlungsquote
          </span>
          <span className="result-summary-note">
            Basis: {m.questions} offene Fragen · {m.n} auswertbare Antworten · Regelanalyse
          </span>
        </div>
      )}
      <section className="panel">
        <div className="result-tabs" role="tablist" aria-label="Auswertungsansicht">
          {[
            ['ai', 'KI-Analyse', Sparkles],
            ['answers', 'Originalantworten', MessageSquareText],
            ['clusters', 'Themencluster', Sparkles],
            ['sources', 'Quellen', Globe2],
          ].map(([key, title, Icon]) => {
            const I = Icon as typeof Eye;
            return (
              <button
                role="tab"
                aria-selected={tab === key}
                key={key as string}
                className={cn(tab === key && 'selected')}
                onClick={() => setTab(key as string)}
              >
                <I size={16} />
                {title as string}
                {key === 'answers' && tab !== 'ai' && <span>{all.length}</span>}
              </button>
            );
          })}
        </div>
        {tab === 'ai' ? (
          <AiAnalysis
            key={s.runId + JSON.stringify(s.filters)}
            run={s.run}
            all={selectObservations(s.run, data.observations)}
            filtered={all}
            initialMetric={metric}
            kind={s.filters.kind}
            open={setSelected}
            start={async (budget) => {
              await request(data.profileId, '/api/evaluations', 'POST', { runId: s.runId, budget });
              await reload();
            }}
          />
        ) : tab === 'answers' ? (
          <>
            <div className="table-toolbar">
              <div className="search-box">
                <Search size={16} />
                <input
                  placeholder="Antworten und Fragen durchsuchen …"
                  aria-label="Antworten durchsuchen"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <span className="table-hint">Klicke auf eine Antwort für Details.</span>
            </div>
            <div className="table-scroll">
              <table className="data-table answers-table">
                <thead>
                  <tr>
                    <th>FRAGE & ANTWORT</th>
                    <th>MODELL</th>
                    <th>{profile.name}</th>
                    <th>QUELLEN</th>
                    <th>PRÜFUNG</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(page * 15, page * 15 + 15).map((o) => {
                    const p = s.run.prompts.find((p) => p.id === o.promptId)!;
                    const brand = o.mentions.find((m) => m.entityId === targetId(profile));
                    return (
                      <tr key={o.id}>
                        <td>
                          <button className="answer-preview" onClick={() => setSelected(o)}>
                            <strong>{p.text}</strong>
                            <span>{o.text || o.error || 'Keine auswertbare Antwort'}</span>
                            <small>
                              {p.topic} <i>·</i> {kindNames[p.kind]} <i>·</i>{' '}
                              {o.mode === 'web' ? 'Websuche angeboten' : 'Ohne Websuche'} <i>·</i>{' '}
                              Wdh. {o.repeat + 1}
                            </small>
                          </button>
                        </td>
                        <td>
                          <span className="provider-inline">
                            <ProviderMark id={o.provider} />
                            {providerNames[o.provider]}
                          </span>
                        </td>
                        <td>
                          <Badge
                            color={
                              brand?.stance === 'recommended' ? 'green' : brand ? 'blue' : 'neutral'
                            }
                          >
                            {brand?.stance === 'recommended'
                              ? 'Empfohlen'
                              : brand
                                ? 'Genannt'
                                : o.status === 'valid'
                                  ? 'Nicht genannt'
                                  : 'Nicht auswertbar'}
                          </Badge>
                        </td>
                        <td>
                          <span className="source-count">
                            <Globe2 size={13} />
                            {o.citations.filter((c) => c.native).length}
                          </span>
                        </td>
                        <td>
                          <span
                            className={cn(
                              'review-label',
                              o.review?.state === 'confirmed' && 'review-done',
                            )}
                          >
                            {o.review?.state === 'confirmed' ? (
                              <CheckCheck size={14} />
                            ) : (
                              <span className="tiny-dot" />
                            )}
                            {o.review?.state === 'confirmed'
                              ? 'Geprüft'
                              : o.review?.state === 'needs-review'
                                ? 'Prüfbedarf'
                                : 'Offen'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!rows.length && <NoData label="Keine Antworten entsprechen deinen Filtern." />}
            <div className="table-footer">
              <span>
                {rows.length ? page * 15 + 1 : 0}–{Math.min(page * 15 + 15, rows.length)} von{' '}
                {rows.length} Antworten
              </span>
              <div className="pagination">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  Zurück
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={(page + 1) * 15 >= rows.length}
                  onClick={() => setPage(page + 1)}
                >
                  Weiter
                </Button>
              </div>
            </div>
          </>
        ) : tab === 'clusters' ? (
          <div className="cluster-content">
            <div className="form-info">
              <Sparkles size={16} />
              <span>
                Themen werden anhand von Regeln im Antworttext erkannt. Mehrfachzuordnung möglich.
                Semantische Embedding-Cluster sind als Erweiterung vorbereitet, hier noch nicht
                berechnet.
              </span>
            </div>
            <div className="cluster-grid">
              {topics.map((topic) => {
                const matched = all.filter((o) => o.status === 'valid' && o.themes.includes(topic));
                return (
                  <button
                    className="cluster-card"
                    key={topic}
                    disabled={!matched.length}
                    onClick={() => setSelected(matched[0])}
                  >
                    <div>
                      <span className="cluster-orbit">
                        <Sparkles size={17} />
                      </span>
                      <Badge>{matched.length} Antworten</Badge>
                    </div>
                    <h3>{topic}</h3>
                    <div className="progress-track">
                      <div style={{ width: `${validN ? (matched.length / validN) * 100 : 0}%` }} />
                    </div>
                    <p>
                      {percent(validN ? (matched.length / validN) * 100 : null)} der auswertbaren
                      Antworten
                    </p>
                    <span>
                      Originalantwort ansehen <ArrowUpRight size={13} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="sources-content">
            <div className="form-info">
              <Globe2 size={16} />
              <span>
                Native Quellenmetadaten der Anbieter. Eine Zitierung beweist nicht die Richtigkeit
                einer Aussage. Mehrfachzitate derselben Domain zählen pro Antwort einmal.
              </span>
            </div>
            {sources.length ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>DOMAIN</th>
                    <th>ANTWORTEN MIT ZITAT</th>
                    <th>CITATION RATE</th>
                    <th>UNTERSCHIEDLICHE URLS</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map(([domain, v]) => (
                    <tr key={domain}>
                      <td>
                        <a
                          href={safeUrl([...v.urls][0])}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="domain-link"
                        >
                          <span className="domain-icon">
                            <Globe2 size={16} />
                          </span>
                          {domain}
                          {isOwnedDomain(domain, profile) ? ' · Eigene Domain' : ''}
                          <ArrowUpRight size={13} />
                        </a>
                      </td>
                      <td>
                        {v.count} / {validN}
                      </td>
                      <td>
                        <strong>{percent(validN ? (v.count / validN) * 100 : null)}</strong>
                      </td>
                      <td>{v.urls.size}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <NoData label="Für diese Auswahl wurden keine nativen Quellenzitate gespeichert." />
            )}
          </div>
        )}
      </section>
      <div className="data-quality">
        <ShieldCheck size={16} />
        <span>
          Auswertung: {s.run.evaluator} · Nur offene Fragen fließen in die Nennquote ein.
          Fehlgeschlagene Antworten zählen nicht als fehlende Nennung.
        </span>
      </div>
      {selected && (
        <AnswerDialog observation={selected} run={s.run} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
function safeUrl(url?: string) {
  try {
    const u = new URL(url ?? '');
    return ['http:', 'https:'].includes(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}
function AnswerDialog({
  observation: initial,
  run,
  onClose,
}: {
  observation: Observation;
  run: Run;
  onClose: () => void;
}) {
  const { data, reload, notify } = useApp();
  const [state, setState] = useState(initial.review?.state ?? 'confirmed');
  const [note, setNote] = useState(initial.review?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const p = run.prompts.find((p) => p.id === initial.promptId)!;
  const kindNames = questionLabels(run.profile ?? legacyProfile),
    entities = directory(run.profile);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await request(data.profileId, `/api/observations/${initial.id}`, 'PATCH', { state, note });
      await reload();
      notify('Prüfvermerk gespeichert.');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title="Originalantwort & Auswertung"
      description={`${providerNames[initial.provider]} · ${run.models[initial.provider]} · ${initial.mode === 'web' ? 'Websuche angeboten' : 'Ohne Websuche'} · Wiederholung ${initial.repeat + 1}`}
      wide
    >
      <div className="answer-question">
        <Badge>{kindNames[p.kind]}</Badge>
        <h3>{p.text}</h3>
        <span>
          {p.market} · {p.language.toUpperCase()} · Frage v{p.version} · {p.topic}
        </span>
      </div>
      <div className="answer-detail-grid">
        <div>
          <div className="mini-label">UNVERÄNDERTER ANTWORTTEXT</div>
          <div className="raw-answer">{initial.text || initial.error}</div>
          <div className="answer-meta">
            {initial.cost !== null && <>{eur(initial.cost, 5)} geschätzt · </>}
            {initial.usage
              ? initial.usage.input +
                ' Input- und ' +
                initial.usage.output +
                ' Output-Tokens · ' +
                (initial.usage.searches ?? '?') +
                ' Suchen'
              : initial.tokens + ' Tokens'}{' '}
            · {(initial.latency / 1000).toFixed(1)} s · Suchnutzung:{' '}
            {initial.searched === null
              ? 'nicht erkennbar'
              : initial.searched
                ? 'beobachtet'
                : 'nicht beobachtet'}
          </div>
        </div>
        <div>
          <Findings o={initial} />
          <div className="mini-label">REGELANALYSE · ERKANNTE ENTITÄTEN</div>
          <div className="mention-list">
            {initial.mentions.map((m) => (
              <div key={m.entityId}>
                <strong>{entities.find((e) => e.id === m.entityId)?.name}</strong>
                <Badge color={m.stance === 'recommended' ? 'green' : 'neutral'}>
                  {
                    {
                      recommended: 'Empfohlen',
                      described: 'Beschrieben',
                      named: 'Genannt',
                      discouraged: 'Abgeraten',
                    }[m.stance]
                  }
                </Badge>
                <blockquote>{m.quote}</blockquote>
              </div>
            ))}
            {!initial.mentions.length && (
              <p className="muted">Keine bekannten Entitäten erkannt.</p>
            )}
          </div>
          <div className="mini-label">NATIVE QUELLEN</div>
          <div className="citation-list">
            {initial.citations.map((c) => (
              <a key={c.url} href={safeUrl(c.url)} target="_blank" rel="noopener noreferrer">
                <Globe2 size={14} />
                <span>
                  {c.title}
                  <small>{c.url}</small>
                </span>
                <ArrowUpRight size={13} />
              </a>
            ))}
            {!initial.citations.length && (
              <p className="muted">Keine nativen Quellen gespeichert.</p>
            )}
          </div>
        </div>
      </div>
      <form onSubmit={save} className="review-form">
        <div>
          <h3>Fachliche Prüfung</h3>
          <p>
            Prüfvermerke ergänzen die automatische Auswertung. Sie verändern keine Nennungen oder
            Kennzahlen.
          </p>
        </div>
        <div className="form-grid">
          <label>
            Prüfstatus
            <select
              value={state}
              onChange={(e) => setState(e.target.value as 'confirmed' | 'needs-review')}
            >
              <option value="confirmed">Geprüft</option>
              <option value="needs-review">Prüfbedarf</option>
            </select>
          </label>
          <label>
            Notiz
            <input
              aria-label="Prüfnotiz"
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Zuordnung oder Aussage prüfen …"
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button variant="outline" type="button" onClick={onClose}>
            Schließen
          </Button>
          <Button disabled={busy}>
            {busy && <Loader2 className="spin" size={14} />}Prüfung speichern
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Settings() {
  const { data, editProfile, createProfile } = useApp();
  return (
    <>
      <Heading
        eyebrow="DEIN ARBEITSBEREICH"
        title="Einstellungen"
        description="Projektprofil, Zugang, KI-Modelle und Infrastruktur."
      />
      <ProfileCard
        profile={data.profile!}
        prompts={data.prompts}
        admin={data.user.admin}
        spent={allocated(data.runs)}
        onEdit={() => editProfile()}
        onCreate={createProfile}
      />
      {data.user.admin && <Team />}
      <div className="settings-grid">
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div>
              <h2>KI-Anbieter</h2>
              <p>Schlüssel werden ausschließlich serverseitig geladen.</p>
            </div>
            <ShieldCheck size={20} />
          </div>
          {data.connections.providers.map((p) => (
            <div className="connection-row" key={p.id}>
              <ProviderMark id={p.id} />
              <div>
                <h3>{providerNames[p.id]}</h3>
                <code>{p.keyName}</code>
                <small>Modell: {p.model || `über ${p.modelName} festlegen`}</small>
              </div>
              <Badge color={p.configured && p.model ? 'green' : 'neutral'}>
                {p.configured && p.model
                  ? 'Konfiguriert'
                  : p.configured
                    ? 'Modell fehlt'
                    : 'Nicht verbunden'}
              </Badge>
            </div>
          ))}
          <div className="settings-instruction">
            <h3>So hinterlegst du deine Zugänge</h3>
            <p>
              Hinterlege Schlüssel und Modellkennungen in <code>.env.local</code>. Starte nach
              Änderungen Server und Worker neu. Schlüssel bleiben auf dem Server.
            </p>
            <pre>
              {
                'OPENAI_API_KEY=…\nOPENAI_MODEL=…\nANTHROPIC_API_KEY=…\nANTHROPIC_MODEL=…\nGOOGLE_API_KEY=…\nGOOGLE_MODEL=…'
              }
            </pre>
            <p>
              „Konfiguriert“ bedeutet, dass Umgebungsvariablen vorhanden sind. Die Anzeige prüft die
              Erreichbarkeit der Anbieter nicht.
            </p>
          </div>
        </section>
        <div>
          <section className="panel settings-panel">
            <div className="panel-heading">
              <div>
                <h2>Infrastruktur</h2>
                <p>Lokaler Start, später erweiterbar.</p>
              </div>
              <Database size={19} />
            </div>
            <div className="infra-row">
              <span>Datenhaltung</span>
              <Badge color="green">
                {data.connections.storage === 'local' ? 'Lokale Datei aktiv' : 'PostgreSQL'}
              </Badge>
            </div>
            <div className="infra-row">
              <span>Job-Warteschlange</span>
              <Badge color={data.connections.queue ? 'green' : 'neutral'}>
                {data.connections.queue ? 'Redis konfiguriert' : 'Noch nicht eingerichtet'}
              </Badge>
            </div>
            <div className="infra-row">
              <span>Zugriffsschutz</span>
              <Badge color="green">Persönliches Login</Badge>
            </div>
            <div className="settings-instruction">
              <p>
                Für echte Messungen: PostgreSQL und Redis über Docker Compose starten,
                Datenbankschema anlegen und den separaten Worker ausführen. Die README beschreibt
                alle Schritte.
              </p>
              <pre>{'docker compose up -d\nnpm run db:prepare\nnpm run worker'}</pre>
              <p>Für externen Zugriff HTTPS verwenden. Sitzungen laufen nach zwölf Stunden ab.</p>
            </div>
          </section>
          <div className="settings-note">
            <Wallet size={20} />
            <div>
              <strong>Budgets und Verbrauch</strong>
              <p>
                Jeder Messlauf benötigt ein Euro-Budget.{' '}
                <Link href={profileUrl('/kosten', data.profileId)}>Zur Kostenübersicht →</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
function Methodology() {
  return (
    <>
      <Heading
        eyebrow="TRANSPARENZ STATT BLACKBOX"
        title="So entsteht ein Sichtbarkeitswert."
        description="Ein festes Fragenpanel. Dokumentierte Bedingungen. Und jede Antwort als Beleg."
      />
      <div className="method-intro">
        <span className="method-orbit">
          <ShieldCheck size={30} />
        </span>
        <div>
          <Badge color="green">METHODIK V1</Badge>
          <h2>Vergleichbar beginnt bei der Frage.</h2>
          <p>
            Wir messen Antworten unter definierten Bedingungen. Die Ergebnisse gelten für das
            gewählte Panel – sie sind keine repräsentative Messung aller Fragen und kein Nachweis
            zusätzlicher Abschlüsse.
          </p>
        </div>
      </div>
      <div className="method-grid">
        {[
          [
            '01',
            'Offene und gestützte Fragen trennen',
            'Nur Fragen ohne vorgegebenen Namen fließen in die offene Nennquote ein. Profil- und Planungsfragen untersuchen das vermittelte Bild und konkrete Angebote.',
          ],
          [
            '02',
            'Namen und zugeordnete Angebote unterscheiden',
            'Ein empfohlener Eintrag aus der Liste zugeordneter Angebote zählt separat. Rückschlüsse auf eine Empfehlung der übergeordneten Marke erfordern einen eigenen Beleg.',
          ],
          [
            '03',
            'Websuche beobachten',
            'Suche angeboten, Suchnutzung beobachtet und Quelle zitiert sind unterschiedliche Merkmale. Fehlende Metadaten bedeuten „nicht erkennbar“, nicht automatisch „nicht gesucht“.',
          ],
          [
            '04',
            'Kennzahlen nachvollziehbar berechnen',
            'Eine Entität zählt höchstens einmal je Antwort. Das Dashboard zählt gültige KI-Auswertungen. Die Regelanalyse mittelt die Wiederholungen pro Frage, Modell und Modus. Fehler und abgeschnittene Antworten werden aus dem Nenner ausgeschlossen.',
          ],
          [
            '05',
            'Methodenwechsel sichtbar halten',
            'Fragenversion, Wortlaut, Modellkennung, Auswertung und Messmodus werden gespeichert. Die Trendansicht verbindet nur passende Messkonfigurationen.',
          ],
          [
            '06',
            'Automatische Auswertung prüfen',
            'Die Regelanalyse durchsucht das Namensverzeichnis. Die KI bewertet Rollen und Motive mit Claude Haiku 5.5. Für neue Profile erhält sie Namen, Zuordnungen, Themen und Beschreibung des Messlaufs. Jede Einstufung sollte fachlich geprüft werden.',
          ],
          [
            '07',
            'Belege und Grenzen',
            'Die KI erhält Frage und bereinigten Antworttext ohne Anbieterkennung, ohne Suchwerkzeuge und ohne Links. Zitate stammen aus dem Originaltext. Ein Textbeleg bestätigt weder die Bewertung noch die Richtigkeit einer Information. Quellen in einer Passage liefern Hinweise für die Prüfung.',
          ],
          [
            '08',
            'Motive gruppieren',
            'Je Eintrag ordnet das Modell einen Hauptgrund einer festen Kategorie zu. Die häufigsten Kategorien sind nach Anzahl unterschiedlicher Antworten sortiert. Listenplatz und ausdrücklich wertende Rangfolge bleiben getrennt.',
          ],
        ].map(([n, title, text]) => (
          <section key={n} className="panel method-card">
            <span>{n}</span>
            <h3>{title}</h3>
            <p>{text}</p>
          </section>
        ))}
      </div>
      <section className="panel method-definitions">
        <div className="panel-heading">
          <div>
            <h2>Was die Kennzahlen bedeuten</h2>
            <p>Klare Zählregeln für die erste Version.</p>
          </div>
        </div>
        <dl>
          <div>
            <dt>Nennung</dt>
            <dd>
              Anteil der ausgewerteten offenen Antworten, in denen der Name oder eine bestätigte
              Variante sichtbar ist.
            </dd>
          </div>
          <div>
            <dt>Direkte Empfehlung</dt>
            <dd>
              Anteil der ausgewerteten offenen Antworten, die den beobachteten Gegenstand selbst als
              Hauptoption empfehlen.
            </dd>
          </div>
          <div>
            <dt>Empfehlung eines zugeordneten Angebots</dt>
            <dd>
              Mindestens ein zugehöriger Eintrag wird empfohlen. Diese Kennzahl erscheint bei
              Profilen mit Zuordnungen.
            </dd>
          </div>
          <div>
            <dt>Citation Rate</dt>
            <dd>
              In der Quellenansicht: Antworten mit nativem Zitat einer Domain geteilt durch alle
              auswertbaren Antworten der aktuellen Auswahl.
            </dd>
          </div>
        </dl>
      </section>
      <div className="callout">
        <CircleHelp size={20} />
        <div>
          <strong>Was diese erste Version noch nicht behauptet</strong>
          <p>
            Keine statistischen Signifikanznachweise, keine repräsentative Reichweite und keine
            verifizierte Faktentreue. Die KI gruppiert Motive. Ähnliche Begründungen werden über
            ihre Wortwahl verglichen. API-Antworten bilden die öffentlichen Chat- und
            Suchoberflächen nicht identisch ab.
          </p>
        </div>
      </div>
    </>
  );
}

function RunDialog({ onClose }: { onClose: () => void }) {
  const { data, reload, notify } = useApp();
  const profile = data.profile!,
    topics = panelTopics(profile, data.prompts);
  const remaining = profile.monthlyLimit - allocated(data.runs);
  const router = useRouter();
  const [name, setName] = useState(
    `${profile.name.slice(0, 65)} · ${new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(new Date())}`,
  );
  const [chosen, setChosen] = useState<Provider[]>(
    general(profile) && data.connections.providers.some((x) => x.configured)
      ? data.connections.providers.filter((x) => x.configured).map((x) => x.id)
      : [...providers],
  );
  const [modes, setModes] = useState<('knowledge' | 'web')[]>(
    general(profile) ? ['knowledge'] : ['knowledge', 'web'],
  );
  const [repeats, setRepeats] = useState(general(profile) ? 1 : 3);
  const [topic, setTopic] = useState('');
  const [budget, setBudget] = useState(general(profile) ? '1' : '15');
  const [analysisBudget, setAnalysisBudget] = useState(String(defaultAnalysisBudget));
  const [maxRequests, setMaxRequests] = useState(600);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = data.prompts.filter((p) => p.active && (!topic || p.topic === topic));
  const biased = general(profile)
    ? active.filter((q) => q.kind === 'discovery' && subjectMention(q.text, profile))
    : [];
  const expected = active.length * chosen.length * modes.length * repeats;
  const plan = quote(data.pricing, active, chosen, modes, repeats);
  const analysisEstimate = forecastAnalysis(expected);
  const analysisReady = data.connections.providers.some(
    (p) => p.id === 'anthropic' && p.configured,
  );
  const overLimit =
    !!profile.monthlyLimit &&
    Math.round((Number(budget) + Number(analysisBudget)) * 100) > Math.round(remaining * 100);
  const mismatch = chosen.some(
    (id) =>
      (data.connections.providers.find((p) => p.id === id)?.model ||
        data.pricing.rates[id].model) !== data.pricing.rates[id].model,
  );
  const ready =
    data.connections.storage === 'postgres' &&
    data.connections.queue &&
    chosen.every(
      (id) =>
        data.connections.providers.find((p) => p.id === id)?.configured &&
        data.connections.providers.find((p) => p.id === id)?.model,
    );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const run = await request(data.profileId, '/api/runs', 'POST', {
        name,
        profileRevision: profile.revision,
        providers: chosen,
        modes,
        repeats,
        execution: 'live',
        budgetEur: Number(budget),
        analysisBudgetEur: Number(analysisBudget),
        promptIds: active.map((p) => p.id),
        maxRequests,
      });
      await reload();
      notify('Messlauf an die Warteschlange übergeben.');
      onClose();
      router.push(profileUrl('/messlaeufe', data.profileId));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onOpenChange={(v) => !v && !busy && onClose()}
      title="Neuen Messlauf anlegen"
      description="Die ausgewählten Fragen und Modelle werden für diesen Lauf festgeschrieben."
    >
      <form onSubmit={submit}>
        <label className="field-label">
          Name des Messlaufs
          <input
            aria-label="Name des Messlaufs"
            required
            minLength={3}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="field-label">KI-Modelle</div>
        <div className="provider-options">
          {providers.map((p) => (
            <label key={p} className={cn(chosen.includes(p) && 'selected')}>
              <input
                type="checkbox"
                checked={chosen.includes(p)}
                onChange={(e) =>
                  setChosen(e.target.checked ? [...chosen, p] : chosen.filter((x) => x !== p))
                }
              />
              <ProviderMark id={p} />
              <span>{providerNames[p]}</span>
            </label>
          ))}
        </div>
        <div className="form-grid">
          <label>
            Fragenpanel
            <select value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">
                Alle aktiven Fragen ({data.prompts.filter((p) => p.active).length})
              </option>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Wiederholungen
            <select value={repeats} onChange={(e) => setRepeats(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} je Frage
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field-label">Messmodi</div>
        <div className="check-options">
          {[
            ['knowledge', 'Ohne Websuche'],
            ['web', 'Websuche angeboten'],
          ].map(([id, label]) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={modes.includes(id as 'web')}
                onChange={(e) =>
                  setModes(
                    e.target.checked ? [...modes, id as 'web'] : modes.filter((m) => m !== id),
                  )
                }
              />
              {label}
            </label>
          ))}
        </div>
        <div className="form-grid">
          <label>
            Messbudget in Euro
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="100000"
              required
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </label>
          <label>
            Maximale Messanfragen
            <input
              type="number"
              min={1}
              max={6000}
              required
              value={maxRequests}
              onChange={(e) => setMaxRequests(Number(e.target.value))}
            />
          </label>
        </div>
        <div className="automatic-evaluation">
          <div>
            <strong>Automatische KI-Analyse</strong>
            <p>
              Claude Haiku 5.5 bewertet anschließend alle gültigen Antworten. Fragen und
              Antworttexte gehen dafür an Anthropic.{' '}
              {general(profile) &&
                'Für die Bewertung werden auch Beschreibung, Themen und Namenszuordnungen übermittelt.'}{' '}
              Die Analyse hat ein separates Budget.
            </p>
          </div>
          <label>
            Analysebudget in Euro
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="1000"
              required
              value={analysisBudget}
              onChange={(e) => setAnalysisBudget(e.target.value)}
            />
          </label>
        </div>
        <div className="run-estimate">
          <span>
            <strong>{number(expected)}</strong> geplante Antworten
          </span>
          <span>
            {active.length} Fragen × {chosen.length} Modelle × {modes.length} Modi × {repeats}
          </span>
        </div>
        <section className="price-preview" aria-live="polite">
          <h3>Kostenschätzung vor Freikontingenten</h3>
          {!mismatch && (
            <>
              {plan.lines.map((l) => (
                <div key={l.provider}>
                  <span>{providerNames[l.provider]}</span>
                  <span>{eur(l.cost, 3)}</span>
                </div>
              ))}
              <div>
                <span>
                  KI-Analyse · ca. {number(expected)}{' '}
                  {general(profile) ? 'Aufrufe' : 'Erstprüfungen zzgl. Nachprüfungen'}
                </span>
                <span>{eur(analysisEstimate, 3)}</span>
              </div>
              <div>
                <strong>Prognose gesamt netto</strong>
                <strong>{eur(plan.total + analysisEstimate)}</strong>
              </div>
              <div>
                <strong>Beide Budgets zusammen</strong>
                <strong>{eur(Number(budget) + Number(analysisBudget))}</strong>
              </div>
            </>
          )}
          <p>
            Je Antwort ca. 2.000 Output-Tokens. Kalkulierte Websuchen ·{' '}
            {modes.includes('web') ? number(active.length * chosen.length * repeats) : 0}.{' '}
            {!ready && 'Vorschau mit hinterlegten Modellpreisen. '} 1 USD ={' '}
            {eur(data.pricing.eurPerUsd)}. Der Worker reserviert vorab Budget für alle
            gleichzeitigen Aufrufe. Die letzten Antworten können teurer ausfallen. Anbieterlimits
            zusätzlich setzen.
          </p>
          {!!profile.monthlyLimit && (
            <p>
              Frei im UTC-Monat · {eur(Math.max(0, remaining))} von {eur(profile.monthlyLimit)}
            </p>
          )}
          <details>
            <summary>Fragentexte prüfen ({active.length})</summary>
            {active.map((q) => (
              <p key={q.id}>{q.text}</p>
            ))}
          </details>
          {!analysisReady ? (
            <p className="form-error">
              Für die automatische KI-Analyse fehlt der Anthropic-Schlüssel.
            </p>
          ) : Number(analysisBudget) < analysisEstimate ? (
            <p className="form-error">
              Das Analysebudget liegt unter der Prognose von {eur(analysisEstimate)}. Bei zu wenig
              Budget pausiert die Auswertung.
            </p>
          ) : null}
          {!!biased.length && (
            <p className="form-error">
              Bitte in der Bibliothek prüfen. {biased.length} offene Fragen enthalten beobachtete
              Namen, etwa „{biased[0].text}“.
            </p>
          )}
          {overLimit ? (
            <p className="form-error">Die Freigabe übersteigt das Monatslimit.</p>
          ) : !ready ? (
            <p className="form-error">
              Bitte PostgreSQL, Redis und Anbieter in den Einstellungen prüfen.
            </p>
          ) : mismatch ? (
            <p className="form-error">Für ein ausgewähltes Modell fehlt ein Preis.</p>
          ) : !active.length ? (
            <p className="form-error">Keine aktiven Fragen für diese Auswahl.</p>
          ) : expected > maxRequests ? (
            <p className="form-error">Das Aufruflimit ist zu niedrig.</p>
          ) : Number(budget) < plan.minimum ? (
            <p className="form-error">
              Für die Planung und Einzelreserve sind mindestens {eur(plan.minimum)} erforderlich.
            </p>
          ) : null}
        </section>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            disabled={
              busy ||
              !ready ||
              !analysisReady ||
              overLimit ||
              !!biased.length ||
              mismatch ||
              Number(budget) < plan.minimum ||
              !chosen.length ||
              !modes.length ||
              !active.length ||
              expected > maxRequests
            }
          >
            {busy ? <Loader2 className="spin" size={16} /> : <Play size={15} />}
            {busy ? 'Wird übergeben …' : 'Kostenpflichtig starten'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
