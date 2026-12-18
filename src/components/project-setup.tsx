'use client';
import { useImperativeHandle, useMemo, useState, type Ref } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  ShieldCheck,
  TriangleAlert,
  FileUp,
  HandHeart,
  Layers,
  MapPin,
  Package,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Modal } from './ui/dialog';
import { Button } from './ui/button';
import { questionLabels, type Prompt } from '@/lib/domain';
import {
  asProfile,
  profileUrl,
  normalize,
  type ProfileSummary,
  blankProfile,
  languages,
  markets,
  profileInput,
  templates,
  type Profile,
  type ProfileInput,
  type Template,
} from '@/lib/profile';
import {
  bundle,
  checkQuestions,
  localSuggestions,
  packageProfile,
  parseRows,
  type Question,
} from '@/lib/panel';
import type { SuggestionResult } from '@/lib/suggestions';

const icons = {
  destination: MapPin,
  company: Building2,
  product: Package,
  organization: HandHeart,
  custom: Layers,
};
const steps = ['Gegenstand', 'Profil', 'Fragen', 'Überblick'];
type List = 'aliases' | 'related' | 'topics' | 'competitors' | 'domains';
function Tags({
  label,
  hint,
  items,
  onChange,
}: {
  label: string;
  hint: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  const [raw, setRaw] = useState(items.join(', '));
  return (
    <label>
      {label}
      <textarea
        rows={2}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          onChange(
            e.target.value
              .split(/[,;\n]/)
              .map((s) => s.trim())
              .filter(Boolean),
          );
        }}
      />
      <small>{hint}</small>
    </label>
  );
}
async function request(url: string, body?: unknown) {
  const r = await fetch(
    url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || 'Bitte Verbindung prüfen.');
  return data;
}
function Upload({
  label,
  accept,
  onFile,
}: {
  label: string;
  accept: string;
  onFile: (f: File) => void;
}) {
  return (
    <label className="button button-outline setup-file">
      <FileUp size={16} />
      {label}
      <input
        type="file"
        accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
    </label>
  );
}

export type EditorHandle = { leave: (next: () => void) => void };
type Decision = { kind: 'generate' | 'discard' | 'import'; accept: () => void; name?: string };
function Confirmation({ decision, close }: { decision: Decision; close: () => void }) {
  const ai = decision.kind === 'generate',
    discard = decision.kind === 'discard';
  const Icon = ai ? Sparkles : discard ? TriangleAlert : FileUp;
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={
        ai ? 'KI-Vorschläge erstellen?' : discard ? 'Entwurf verwerfen?' : 'Profilpaket übernehmen?'
      }
      description={
        ai
          ? 'Claude Haiku schlägt eine Zielgruppe, Themen, Namen und Fragen vor.'
          : discard
            ? 'Beim Verlassen gehen deine ungespeicherten Eingaben verloren.'
            : 'Das Paket „' +
              decision.name +
              '“ ersetzt die Angaben und neuen Fragen in diesem Entwurf.'
      }
    >
      <div className="profile-confirm">
        {ai && (
          <div className="confirm-price">
            <Icon size={21} />
            <div>
              <strong>Voraussichtlich unter 0,01 €</strong>
              <p>Eine Anfrage an Anthropic, separat vom Messbudget.</p>
            </div>
          </div>
        )}
        {ai && (
          <>
            <h3>Was wird übermittelt?</h3>
            <p>
              Name, Vorlage, Beschreibung, Zielgruppe, Markt, Sprache, Themen, Namensvarianten,
              zugehörige Angebote, Wettbewerber und Domains.
            </p>
            <h3>Was ändert sich?</h3>
            <p>
              Die Vorschläge ersetzen Themen und Zielgruppe im Entwurf. Neue Fragen und Namen kommen
              hinzu. Du kannst alles vor dem Speichern prüfen.
            </p>
          </>
        )}
        <div className="confirm-info">
          <ShieldCheck size={17} />
          <span>
            {discard
              ? 'Gespeicherte Profile, Fragen und Messdaten bleiben erhalten.'
              : ai
                ? 'Dein aktives Profil bleibt bis zum Speichern unverändert.'
                : 'Du kannst alle Angaben vor dem Speichern prüfen. Gespeicherte Fragen und Messdaten bleiben erhalten.'}
          </span>
        </div>
        <div className="dialog-actions">
          <Button variant="outline" onClick={close}>
            {discard ? 'Weiter bearbeiten' : 'Abbrechen'}
          </Button>
          <Button
            onClick={() => {
              close();
              decision.accept();
            }}
          >
            <Icon size={15} />
            {ai ? 'Kostenpflichtig erstellen' : discard ? 'Entwurf verwerfen' : 'In Entwurf laden'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
function differences(original: Profile | undefined, p: ProfileInput) {
  if (!original) return [];
  const labels: Record<keyof ProfileInput, string> = {
    name: 'Name',
    template: 'Vorlage',
    brief: 'Beschreibung',
    audience: 'Zielgruppe',
    topics: 'Themen',
    aliases: 'Weitere Schreibweisen',
    related: templates[p.template].related,
    competitors: 'Wettbewerber',
    domains: 'Domains',
    market: 'Markt',
    language: 'Sprache',
    logo: 'Logo',
    color: 'Farbe',
    monthlyLimit: 'Monatslimit',
  };
  const current = profileInput.safeParse(p).data ?? p;
  function format(x: ProfileInput, key: keyof ProfileInput) {
    const value = x[key];
    if (key === 'logo') return value ? 'Eigenes Logo' : 'Standard';
    if (key === 'template') return templates[x.template].label;
    if (key === 'monthlyLimit') return value ? value + ' €' : 'Kein Limit';
    return (Array.isArray(value) ? value.join(', ') : String(value)) || 'Keine Angabe';
  }
  return (Object.keys(labels) as (keyof ProfileInput)[])
    .filter((k) => JSON.stringify(current[k]) !== JSON.stringify(original[k]))
    .map((k) => ({ label: labels[k], old: format(original, k), next: format(current, k) }));
}
export function ProjectSetup({
  ref,
  creating,
  profiles,
  profileId,
  profile,
  prompts,
  available,
  initialStep,
  onClose,
  onSaved,
}: {
  ref: Ref<EditorHandle>;
  creating: boolean;
  profiles: ProfileSummary[];
  profileId: string;
  profile?: Profile;
  prompts: Prompt[];
  available: boolean;
  initialStep: number;
  onClose: () => void;
  onSaved: (plan: boolean, id: string) => Promise<void>;
}) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [original] = useState(profile);
  const [p, setP] = useState<ProfileInput>(() =>
    original ? profileInput.parse(original) : blankProfile(),
  );
  const [questions, setQuestions] = useState<Question[]>([]);
  const [step, setStep] = useState(initialStep);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [suggested, setSuggested] = useState(false);
  const [generation, setGeneration] = useState(0);
  const template = templates[p.template],
    labels = questionLabels(p);
  const checks = useMemo(() => checkQuestions(questions, prompts, p), [questions, prompts, p]);
  const blocked = checks.filter((c) => c.invalid || c.duplicate || c.named).length;
  const active = prompts.filter((q) => q.active).length;
  const changes = useMemo(() => differences(original, p), [original, p]);
  const changed =
    !!questions.length ||
    !!changes.length ||
    (!original && JSON.stringify(p) !== JSON.stringify(blankProfile()));
  const nameTaken = profiles.some(
    (item) => (creating || item.id !== profileId) && normalize(item.name) === normalize(p.name),
  );
  function leave(next: () => void) {
    if (busy) {
      setError('Bitte warte, bis der Vorgang abgeschlossen ist.');
      return;
    }
    if (!changed) next();
    else setDecision({ kind: 'discard', accept: next });
  }
  useImperativeHandle(ref, () => ({ leave }));
  function patch(change: Partial<ProfileInput>) {
    setP((prev) => ({ ...prev, ...change }));
    setError('');
  }
  function go(next: number) {
    setStep(next);
    setError('');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function update(i: number, change: Partial<Question>) {
    setQuestions(questions.map((q, j) => (i === j ? { ...q, ...change } : q)));
  }
  function append(rows: Question[]) {
    if (questions.length + rows.length > 500)
      throw Error('Pro Import sind maximal 500 Fragen möglich.');
    setQuestions([...questions, ...rows]);
  }
  function check() {
    if (nameTaken)
      throw Error(
        'Dieser Profilname ist bereits vergeben. Bitte im ersten Schritt einen anderen Namen eingeben.',
      );
    const result = profileInput.safeParse(p);
    if (!result.success) {
      const problem = result.error.issues[0];
      throw Error(
        !p.name
          ? 'Bitte einen Namen eingeben.'
          : !p.topics.length
            ? 'Bitte ein Thema ergänzen.'
            : problem.message + ' ' + problem.path.join(' '),
      );
    }
    return result.data;
  }
  async function action(label: string, fn: () => Promise<void>) {
    setError('');
    setBusy(label);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function generate() {
    const input = check();
    const id = crypto.randomUUID();
    let result = await request('/api/profile/suggest', { confirmed: true, id, input });
    for (let i = 0; !result.draft && i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await request('/api/profile/suggest?id=' + id);
    }
    if (!result.draft)
      throw Error('Zeitlimit erreicht. Bitte vor einem neuen Versuch den Verbrauch prüfen.');
    const { draft, cost } = result as SuggestionResult;
    const merge = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
    append(draft.questions.map((q) => ({ ...q, market: p.market, language: p.language })));
    patch({
      topics: draft.topics,
      audience: draft.audience,
      aliases: merge(p.aliases, draft.aliases),
      related: merge(p.related, draft.related),
      competitors: merge(p.competitors, draft.competitors),
    });
    setSuggested(true);
    setGeneration(generation + 1);
    setNotice(
      'KI-Entwurf mit ' +
        draft.questions.length +
        ' Fragen · ca. ' +
        cost.toLocaleString('de-DE', { minimumFractionDigits: 4, maximumFractionDigits: 5 }) +
        ' €. Bitte alle Zuordnungen prüfen.',
    );
    go(1);
  }
  async function importFile(file: File) {
    if (file.size > 2_000_000) throw Error('Datei zu groß. Bitte maximal 2 MB verwenden.');
    if (/\.json$/i.test(file.name)) {
      const parsed = bundle.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) throw Error('Dieses Profilpaket ist ungültig.');
      function applyPackage() {
        if (!parsed.success) return;
        const checks = checkQuestions(parsed.data.questions, prompts, parsed.data.profile);
        const added = parsed.data.questions.filter((_, i) => !checks[i].duplicate);
        setSuggested(false);
        setP(parsed.data.profile);
        setQuestions(added);
        setGeneration(generation + 1);
        setNotice(
          added.length +
            ' neue Fragen · ' +
            (checks.length - added.length) +
            ' Duplikate übersprungen.',
        );
        go(0);
      }
      if (original || changed)
        setDecision({ kind: 'import', name: parsed.data.profile.name, accept: applyPackage });
      else applyPackage();
      return;
    }
    let rows: unknown[][];
    if (/\.xlsx$/i.test(file.name)) {
      const { readSheet } = await import('read-excel-file/browser');
      rows = await readSheet(file);
    } else {
      const { default: Papa } = await import('papaparse');
      const raw = await file.text();
      const first = raw.trim().split(/\r?\n/)[0];
      const csv = Papa.parse<string[]>(raw, {
        delimiter:
          /^(frage|question|text|prompt|fragetext|topic|thema|typ|kind|sprache|markt)["]?[;,\t]/i.test(
            first.replace(/^"/, ''),
          )
            ? ''
            : '\t',
        skipEmptyLines: 'greedy',
      });
      if (csv.errors.some((e) => e.type === 'Quotes'))
        throw Error('Bitte die Anführungszeichen in der CSV prüfen.');
      rows = csv.data;
    }
    append(parseRows(rows, p));
  }
  function file(f: File) {
    void action('Datei wird gelesen …', () => importFile(f));
  }
  function logo(f: File) {
    void action('Logo wird geladen …', async () => {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 64000)
        throw Error('Logo als PNG, JPEG oder WebP mit höchstens 64 KB auswählen.');
      const reader = new FileReader();
      reader.onload = () => patch({ logo: String(reader.result) });
      reader.readAsDataURL(f);
    });
  }
  function tags(key: List, label: string, hint: string) {
    return (
      <Tags
        key={key + generation}
        label={label}
        hint={hint}
        items={p[key]}
        onChange={(items) => patch({ [key]: items })}
      />
    );
  }
  function save(plan: boolean) {
    void action('Profil wird gespeichert …', async () => {
      const input = check();
      if (blocked) throw Error('Bitte die markierten Fragen prüfen.');
      const saved = await request(profileUrl('/api/profile', profileId), {
        create: creating,
        revision: original?.revision ?? 0,
        profile: input,
        questions,
      });
      await onSaved(plan, saved.id);
    });
  }
  const legacyChange =
    original?.engine === 'bayern-v1' && asProfile(p, original).engine !== 'bayern-v1';
  return (
    <section className="setup">
      <div className="setup-top">
        <div>
          <span className="setup-kicker">
            {original ? 'PROFIL BEARBEITEN' : creating ? 'NEUES PROFIL' : 'ERSTE SCHRITTE'}
          </span>
          <h1>
            {original ? original.name : creating ? 'Profil anlegen' : 'Arbeitsbereich einrichten'}
          </h1>
        </div>
        {(original || creating) && (
          <Button disabled={!!busy} variant="outline" onClick={() => leave(onClose)}>
            Abbrechen
          </Button>
        )}
      </div>
      <div className="draft-context">
        <span>{changed ? 'Ungespeicherter Entwurf' : 'Entwurf'}</span>
        <p>
          {original
            ? 'Erst beim Speichern gelten Änderungen für das Team. Bisherige Messläufe behalten ihren Profilstand.'
            : creating
              ? 'Das neue Profil hat eigene Fragen, Messläufe und Budgets. Alle im Team können es nach dem Anlegen auswählen.'
              : 'Du kannst alle Angaben prüfen, bevor du das Profil speicherst.'}
        </p>
      </div>
      <ol>
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={step === i ? 'step' : undefined}
            className={i < step ? 'done' : ''}
          >
            <span>{i < step ? <Check size={16} /> : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <fieldset disabled={!!busy} className="setup-card">
        {step === 0 && (
          <>
            <h2>{original ? 'Grunddaten des Profils' : 'Was möchtest du beobachten?'}</h2>
            {notice && <p className="setup-note">{notice}</p>}
            <p>
              Die Vorlage schlägt passende Themen und Begriffe vor. Alle Angaben lassen sich
              anpassen.
            </p>
            <div className="setup-choices">
              {(Object.keys(templates) as Template[]).map((t) => {
                const Icon = icons[t];
                return (
                  <button
                    key={t}
                    aria-pressed={p.template === t}
                    onClick={() => {
                      if (t !== p.template) {
                        const defaults =
                          !original && JSON.stringify(p.topics) === JSON.stringify(template.topics);
                        patch({
                          template: t,
                          ...(defaults ? { topics: templates[t].topics } : {}),
                        });
                      }
                    }}
                  >
                    <Icon size={22} />
                    {templates[t].label}
                  </button>
                );
              })}
            </div>
            <div className="setup-grid">
              <label className="wide">
                Name
                <input
                  value={p.name}
                  maxLength={80}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder={'z. B. ' + template.example}
                />
                {nameTaken && <small role="alert">Dieser Profilname ist bereits vergeben.</small>}
              </label>
              <label className="wide">
                Was sucht deine Zielgruppe?
                <textarea
                  value={p.brief}
                  rows={3}
                  maxLength={1200}
                  onChange={(e) => patch({ brief: e.target.value })}
                  placeholder="Beschreibe dein Angebot und eine typische Entscheidungssituation. Bitte keine persönlichen Daten eingeben."
                />
              </label>
              <label>
                Markt
                <select
                  value={p.market}
                  onChange={(e) => patch({ market: e.target.value as ProfileInput['market'] })}
                >
                  {markets.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                Fragensprache
                <select
                  value={p.language}
                  onChange={(e) => patch({ language: e.target.value as ProfileInput['language'] })}
                >
                  <option value="de">Deutsch</option>
                  <option value="en">Englisch</option>
                </select>
              </label>
            </div>
            <div className="setup-tip">
              <Sparkles size={20} />
              <div>
                <strong>Entwurf mit Claude Haiku</strong>
                <p>
                  {available
                    ? 'Anthropic erhält deine Profilangaben ohne Logo, Farbe und Budget. Eine Anfrage für Themen, Namen und acht Fragen kostet voraussichtlich unter 0,01 €.'
                    : 'Für KI-Vorschläge fehlt ein Anthropic-Zugang. Du kannst alle Felder selbst ausfüllen und kostenlose Vorlagen nutzen.'}
                </p>
                <Button
                  disabled={!available || !p.name.trim()}
                  onClick={() =>
                    action('', async () => {
                      check();
                      setDecision({
                        kind: 'generate',
                        accept: () => void action('Claude entwirft dein Profil …', generate),
                      });
                    })
                  }
                >
                  KI-Vorschläge erstellen
                </Button>
              </div>
            </div>
            <Upload label="Profilpaket laden" accept=".json" onFile={file} />
          </>
        )}
        {step === 1 && (
          <>
            <h2>Woran erkennen wir {p.name}?</h2>
            <p>
              Trenne mehrere Einträge durch Komma oder Zeilenumbruch. Nur der Name und mindestens
              ein Thema sind erforderlich.
            </p>
            {notice && <p className="setup-note">{notice}</p>}
            <div className="setup-grid">
              <label className="wide">
                Zielgruppe
                <input
                  value={p.audience}
                  onChange={(e) => patch({ audience: e.target.value })}
                  maxLength={180}
                  placeholder={template.audience}
                />
              </label>
              {tags('topics', 'Themen', 'Grundlage für Fragen und die Gruppierung der Antworten.')}
              {tags(
                'aliases',
                'Weitere Schreibweisen',
                'Diese Namen zählen als Nennung. Mehrdeutige Kürzel vermeiden.',
              )}
              {tags(
                'related',
                template.related,
                'Nur eindeutig zugehörige Einträge. Ohne Einträge entfällt die dritte Kennzahl.',
              )}
              {tags('competitors', 'Wettbewerber', 'Diese Namen werden getrennt ausgewertet.')}
              {tags(
                'domains',
                'Eigene Domains',
                'Ohne https:// angeben. Eigene Zitate werden markiert.',
              )}
              <label>
                Monatslimit in €
                <input
                  value={p.monthlyLimit || ''}
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Kein Limit"
                  onChange={(e) => patch({ monthlyLimit: Number(e.target.value) })}
                />
                <small>
                  Gilt für alle Mess- und Analysebudgets dieses Profils im UTC-Monat. Null bedeutet
                  unbegrenzt.
                </small>
              </label>
            </div>
            <details>
              <summary>Farbe und Logo</summary>
              <div className="setup-actions">
                <label>
                  Akzentfarbe{' '}
                  <input
                    type="color"
                    value={p.color}
                    onChange={(e) => patch({ color: e.target.value })}
                  />
                </label>
                <Upload
                  label="Logo auswählen"
                  accept="image/png,image/jpeg,image/webp"
                  onFile={logo}
                />
                {p.logo && (
                  <>
                    <span
                      className="project-logo"
                      style={{ backgroundImage: 'url(' + p.logo + ')' }}
                    />
                    <Button variant="ghost" onClick={() => patch({ logo: '' })}>
                      Entfernen
                    </Button>
                  </>
                )}
              </div>
            </details>
          </>
        )}
        {step === 2 && (
          <>
            <h2>Welche Fragen sollen die Modelle beantworten?</h2>
            <p>
              {active === 1
                ? 'Eine aktive Frage bleibt erhalten. '
                : active
                  ? active + ' aktive Fragen bleiben erhalten. '
                  : ''}
              Ergänze Vorschläge oder importiere eine CSV- oder Excel-Datei mit den Spalten Frage,
              Thema, Typ, Sprache und Markt. Eine einzelne Fragenspalte reicht aus.
            </p>
            <div className="setup-actions">
              <Button
                variant="outline"
                onClick={() => action('', async () => append(localSuggestions(p)))}
              >
                <Layers size={15} />
                Vorlagen ergänzen
              </Button>
              <Upload label="CSV / Excel importieren" accept=".csv,.xlsx" onFile={file} />
              <Button
                variant="outline"
                onClick={() =>
                  action('', async () =>
                    append([
                      {
                        text: '',
                        topic: p.topics[0],
                        kind: 'discovery',
                        language: p.language,
                        market: p.market,
                      },
                    ]),
                  )
                }
              >
                <Plus size={16} />
                Eigene Frage
              </Button>
            </div>
            <datalist id="topics">
              {p.topics.map((t) => (
                <option value={t} key={t} />
              ))}
            </datalist>
            {questions.map((q, i) => {
              const c = checks[i];
              return (
                <article key={i}>
                  <div className="setup-line">
                    <strong>Frage {i + 1}</strong>
                    <button
                      aria-label={'Frage ' + (i + 1) + ' entfernen'}
                      onClick={() => setQuestions(questions.filter((_, j) => i !== j))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    aria-label={'Frage ' + (i + 1)}
                    value={q.text}
                    onChange={(e) => update(i, { text: e.target.value })}
                  />
                  <div className="setup-fields">
                    <input
                      aria-label="Thema"
                      placeholder="Thema"
                      value={q.topic}
                      list="topics"
                      onChange={(e) => update(i, { topic: e.target.value })}
                    />
                    <select
                      aria-label="Fragetyp"
                      value={q.kind}
                      onChange={(e) => update(i, { kind: e.target.value as Question['kind'] })}
                    >
                      {Object.entries(labels).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Sprache"
                      value={q.language}
                      onChange={(e) =>
                        update(i, { language: e.target.value as Question['language'] })
                      }
                    >
                      {languages.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Markt"
                      value={q.market}
                      onChange={(e) => update(i, { market: e.target.value as Question['market'] })}
                    >
                      {markets.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  {(c.duplicate || c.invalid || c.named) && (
                    <p role="alert">
                      {c.duplicate
                        ? 'Frage bereits vorhanden.'
                        : c.named
                          ? 'Name vorgegeben. Bitte neutral formulieren oder Fragetyp ändern.'
                          : 'Bitte Thema und Fragetext mit 15–2.000 Zeichen prüfen.'}
                    </p>
                  )}
                  {(c.similar || c.leading) && (
                    <small>
                      {c.similar ? 'Ähnliche Frage vorhanden. ' : ''}
                      {c.leading ? 'Möglicherweise suggestiv formuliert.' : ''}
                    </small>
                  )}
                </article>
              );
            })}
            {!questions.length && (
              <p className="setup-note">
                Du kannst das Profil auch ohne neue Fragen speichern und die Bibliothek später
                ergänzen.
              </p>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <h2>
              {p.name} · {template.label}
            </h2>
            <p>
              {p.audience || 'Alle Zielgruppen'} · {p.market} · {p.language.toUpperCase()}
            </p>
            <div className="setup-review">
              {[
                [p.topics.length, 'Themen'],
                [questions.length, 'Neue Fragen'],
                [active + questions.length, 'Aktive Fragen'],
              ].map(([n, l]) => (
                <div key={l}>
                  <strong>{n}</strong>
                  {l}
                </div>
              ))}
            </div>
            {original && (
              <div className="change-summary">
                <h3>{changed ? 'Änderungen beim Speichern' : 'Keine Änderungen'}</h3>
                {changes.length > 0 && (
                  <>
                    <p>
                      Version {original.revision} wird zu Version {original.revision + 1}. Neue
                      Messungen beginnen eine eigene Vergleichsreihe.
                    </p>
                    <dl>
                      {changes.map((change) => (
                        <div key={change.label}>
                          <dt>{change.label}</dt>
                          <dd>
                            <span>{change.old}</span> <ArrowRight size={14} />{' '}
                            <strong>{change.next}</strong>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                {questions.length > 0 && (
                  <p>
                    {questions.length} neue Fragen werden der Bibliothek hinzugefügt. Die bisherigen
                    Fragen bleiben erhalten.
                  </p>
                )}
              </div>
            )}
            <h3>Kennzahlen</h3>
            <p>Nennung · Direkte Empfehlung{p.related.length ? ' · ' + template.metric : ''}</p>
            <p>
              {questions.filter((q) => q.kind === 'discovery').length +
                prompts.filter((q) => q.active && q.kind === 'discovery').length}{' '}
              offene Fragen liefern die Grundlage für die spontane Sichtbarkeit.
            </p>
            {legacyChange && (
              <p className="setup-note">
                Neue Messungen verwenden die konfigurierbare Auswertung. Die bisherige
                Bayern-Methodik bleibt für alle bisherigen Läufe erhalten. Die Zeitreihe beginnt
                neu.
              </p>
            )}
            <div className="setup-tip">
              <Check size={20} />
              <div>
                <strong>Speichern startet keine Messung.</strong>
                <p>
                  Im Messplan wählst du Anbieter, Suchmodus und Wiederholungen. Du siehst vor dem
                  Start die Anzahl der Anfragen, die Kostenprognose und beide Budgets. Bisherige
                  Messdaten bleiben unverändert.
                </p>
              </div>
            </div>
          </>
        )}
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="setup-footer">
          {step > 0 && (
            <Button variant="ghost" onClick={() => go(step - 1)}>
              Zurück
            </Button>
          )}
          {step < 3 ? (
            <Button
              onClick={() =>
                action('', async () => {
                  if (step === 0 && nameTaken)
                    throw Error('Bitte wähle einen eindeutigen Profilnamen.');
                  if (step === 0 && !p.name.trim()) throw Error('Bitte einen Namen eingeben.');
                  if (step === 1) check();
                  if (step === 2 && blocked)
                    throw Error(blocked + ' Fragen benötigen eine Korrektur.');
                  go(step + 1);
                })
              }
            >
              {step === 2
                ? 'Entwurf prüfen'
                : step === 0 && !original && !suggested
                  ? 'Ohne KI weiter'
                  : 'Weiter'}
              <ArrowRight size={16} />
            </Button>
          ) : (
            <>
              {!creating && !!(active + questions.length) && (!original || changed) && (
                <Button variant="outline" onClick={() => save(true)}>
                  Speichern und Messlauf planen
                </Button>
              )}
              {original && !changed ? (
                <Button onClick={onClose}>Zurück zum Arbeitsbereich</Button>
              ) : (
                <Button onClick={() => save(false)}>
                  {creating
                    ? 'Profil anlegen'
                    : original
                      ? 'Änderungen speichern'
                      : 'Profil speichern'}
                </Button>
              )}
            </>
          )}
        </div>
      </fieldset>
      {decision && <Confirmation decision={decision} close={() => setDecision(null)} />}
    </section>
  );
}
