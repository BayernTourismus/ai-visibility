'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileJson,
  FolderPlus,
  MapPin,
  Pencil,
  Plus,
  Settings2,
  Target,
} from 'lucide-react';
import { type Profile, type ProfileSummary, templates } from '@/lib/profile';
import { type Prompt } from '@/lib/domain';
import { packageProfile } from '@/lib/panel';
import { Button } from './ui/button';
import { eur } from '@/lib/costs';

export function ProfilePicker({
  current,
  profiles,
  admin,
  onSelect,
  onManage,
  onCreate,
}: {
  current?: ProfileSummary;
  profiles: ProfileSummary[];
  admin: boolean;
  onSelect: (id: string) => void;
  onManage: () => void;
  onCreate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function away(e: Event) {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
    };
  }, [open]);
  function choose(fn: () => void) {
    setOpen(false);
    trigger.current?.focus();
    fn();
  }
  return (
    <div
      ref={container}
      className="profile-picker"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.preventDefault();
          choose(() => {});
        }
      }}
    >
      <button
        ref={trigger}
        className="workspace-switch"
        disabled={!current}
        aria-label={
          current ? 'Profil wechseln, aktiv ist ' + current.name : 'Arbeitsbereich einrichten'
        }
        aria-expanded={open}
        aria-controls={open ? 'profile-popover' : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className="workspace-icon">
          {current?.template === 'destination' ? <MapPin size={16} /> : <Target size={16} />}
        </span>
        <span>
          {current?.name ?? 'Einrichtung'}
          <small>{current ? templates[current.template].label : 'Erstes Profil anlegen'}</small>
        </span>
        {current && <ChevronDown size={16} />}
      </button>
      {open && current && (
        <div id="profile-popover" className="profile-popover">
          <p>Profile im Team</p>
          <div className="profile-list">
            {profiles.map((p) => (
              <button
                key={p.id}
                aria-current={p.id === current.id ? 'true' : undefined}
                onClick={() =>
                  choose(() => {
                    if (p.id !== current.id) onSelect(p.id);
                  })
                }
              >
                <span className="profile-dot" style={{ background: p.color }} />
                <span>
                  {p.name}
                  <small>{templates[p.template].label}</small>
                </span>
                {p.id === current.id && <Check size={16} aria-label="Aktiv" />}
              </button>
            ))}
          </div>
          <div className="profile-commands">
            <button onClick={() => choose(onManage)}>
              <Settings2 size={15} />
              Profil ansehen
            </button>
            {admin && (
              <button onClick={() => choose(onCreate)}>
                <Plus size={16} />
                Profil anlegen
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
function ProfileDownload({ profile, prompts }: { profile: Profile; prompts: Prompt[] }) {
  const [error, setError] = useState('');
  function download() {
    try {
      const contents = JSON.stringify(packageProfile(profile, prompts), null, 2);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      a.download =
        'ai-visibility-' + profile.name.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, '-') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setError('');
    } catch {
      setError(
        'Export fehlgeschlagen. Prüfe die aktiven Fragen. Ein Paket unterstützt bis zu 500 Fragen.',
      );
    }
  }
  return (
    <div className="profile-export">
      <FileJson size={22} aria-hidden />
      <div>
        <h3>Profilpaket</h3>
        <p>
          Enthält Profileinstellungen und aktive Fragen. Messdaten, Konten und API-Schlüssel bleiben
          hier.
        </p>
        {error && <p role="alert">{error}</p>}
      </div>
      <Button variant="outline" onClick={download}>
        <Download size={15} />
        Als JSON exportieren
      </Button>
    </div>
  );
}
export function ProfileCard({
  profile: p,
  prompts,
  admin,
  spent,
  onEdit,
  onCreate,
}: {
  profile: Profile;
  prompts: Prompt[];
  admin: boolean;
  spent: number;
  onEdit: () => void;
  onCreate: () => void;
}) {
  const t = templates[p.template];
  const active = prompts.filter((q) => q.active).length;
  const details = [
    ['Zielgruppe', p.audience],
    ['Beschreibung', p.brief],
    ['Themen', p.topics.join(', ')],
    ['Weitere Schreibweisen', p.aliases.join(', ')],
    [t.related, p.related.join(', ')],
    ['Wettbewerber', p.competitors.join(', ')],
    ['Eigene Domains', p.domains.join(', ')],
    [
      'Monatslimit',
      p.monthlyLimit
        ? eur(spent) + ' von ' + eur(p.monthlyLimit) + ' freigegeben (UTC)'
        : 'Kein Limit',
    ],
  ];
  return (
    <section className="panel project-settings" aria-label="Aktives Profil">
      <div className="profile-overview">
        <div className="profile-heading">
          <div className="profile-emblem">
            {p.logo ? (
              <span className="project-logo" style={{ backgroundImage: 'url(' + p.logo + ')' }} />
            ) : p.template === 'destination' ? (
              <MapPin size={24} />
            ) : (
              <Target size={24} />
            )}
          </div>
          <div className="profile-identity">
            <div>
              <h2>{p.name}</h2>
              <span>Aktiv</span>
            </div>
            <p>
              {t.label} · {p.market} · {p.language === 'de' ? 'Deutsch' : 'Englisch'} · Version{' '}
              {p.revision}
            </p>
          </div>
          {admin && (
            <div className="profile-buttons">
              <Button variant="outline" onClick={onCreate}>
                <FolderPlus size={15} />
                Profil anlegen
              </Button>
              <Button onClick={onEdit}>
                <Pencil size={14} />
                Profil bearbeiten
              </Button>
            </div>
          )}
        </div>
        <details className="profile-detail">
          <summary>
            <ChevronRight size={16} />
            <span>Profildetails</span>
            <small>
              {p.topics.length} {p.topics.length === 1 ? 'Thema' : 'Themen'} · {active} aktive{' '}
              {active === 1 ? 'Frage' : 'Fragen'}
            </small>
          </summary>
          <dl>
            {details
              .filter(([, v]) => v)
              .map(([label, v]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
        </details>
      </div>
      {admin && <ProfileDownload profile={p} prompts={prompts} />}
    </section>
  );
}
