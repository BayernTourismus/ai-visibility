'use client';
import { useState, useEffect, type FormEvent } from 'react';
import { LogOut, Activity, Users, Copy, RefreshCw } from 'lucide-react';
import type { Member } from '@/lib/access-store';
import { Button } from './ui/button';

async function auth(data?: object) {
  const res = await fetch(
    '/api/auth',
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      : { cache: 'no-store' },
  );
  const result = await res.json();
  if (!res.ok) {
    if (res.status === 401 && location.pathname !== '/login') location.replace('/login');
    throw new Error(result.error ?? 'Aktion fehlgeschlagen.');
  }
  return result;
}
const titles = {
  setup: 'Admin-Konto einrichten',
  login: 'Anmelden',
  register: 'Zugang anfragen',
  activate: 'Einladung annehmen',
};
export function Login({ first, codeRequired }: { first: boolean; codeRequired: boolean }) {
  const [action, setAction] = useState<keyof typeof titles>(first ? 'setup' : 'login');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const invite = location.hash.slice(1);
    if (!first && invite) {
      setToken(invite);
      setAction('activate');
      history.replaceState(null, '', '/login');
    }
  }, [first]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setPending(false);
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      const result = await auth({ ...data, action, token });
      if (result.pending) {
        setAction('login');
        setPending(true);
      } else location.replace('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="panel login-panel">
        <div className="brand">
          <div className="brand-symbol">
            <Activity size={24} />
          </div>
          <div>
            AI VISIBILITY<span>OBSERVATORY</span>
          </div>
        </div>
        <form className="login-form" key={action} onSubmit={submit}>
          <h1>{titles[action]}</h1>
          {pending && (
            <p role="status">
              Anfrage gesendet. Sobald dich der Admin freigeschaltet hat, kannst du dich anmelden.
            </p>
          )}
          {first && <p>Das erste Konto verwaltet den Zugang zum Arbeitsbereich.</p>}
          {action === 'register' && (
            <p>Der Admin prüft deine Anfrage und schaltet dein Konto frei.</p>
          )}
          {action !== 'activate' && (
            <label>
              E-Mail-Adresse
              <input required name="email" type="email" autoComplete="username" maxLength={254} />
            </label>
          )}
          <label>
            {action === 'activate' ? 'Passwort festlegen' : 'Passwort'}
            <input
              name="password"
              required
              type="password"
              minLength={action === 'login' ? 1 : 12}
              maxLength={256}
              autoComplete={action === 'login' ? 'current-password' : 'new-password'}
            />
            {action !== 'login' && <small>Mindestens 12 Zeichen</small>}
          </label>
          {first && codeRequired && (
            <label>
              Einrichtungscode
              <input type="password" name="setupToken" required autoComplete="off" />
              <small>Wert von SETUP_TOKEN auf dem Server</small>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={busy}>
            {busy ? 'Bitte warten …' : titles[action]}
          </Button>
          {!first && (
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              onClick={() => {
                setAction(action === 'login' ? 'register' : 'login');
                setError('');
                setPending(false);
              }}
            >
              {action === 'login' ? 'Zugang anfragen' : 'Zur Anmeldung'}
            </Button>
          )}
        </form>
      </section>
    </main>
  );
}

export function Logout({
  notify,
  onLeave,
}: {
  onLeave: (action: () => void) => void;
  notify: (message: string) => void;
}) {
  return (
    <button
      className="icon-button"
      title="Abmelden"
      aria-label="Abmelden"
      onClick={() =>
        onLeave(async () => {
          try {
            await auth({ action: 'logout' });
            location.replace('/login');
          } catch {
            notify('Abmelden fehlgeschlagen. Bitte erneut versuchen.');
          }
        })
      }
    >
      <LogOut size={18} />
    </button>
  );
}

const labels = {
  pending: 'Wartet auf Freigabe',
  active: 'Aktiv',
  blocked: 'Gesperrt',
  invited: 'Eingeladen',
};
export function Team() {
  const [users, setUsers] = useState<Member[]>([]);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function update(data?: object) {
    setBusy(true);
    setError('');
    try {
      if (data) {
        const result = await auth(data);
        setLink(result.token ? location.origin + '/login#' + result.token : '');
        setCopied(false);
        if (result.token) setEmail('');
      }
      setUsers((await auth()).users);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void update();
  }, []);
  return (
    <section className="panel team-panel">
      <div className="panel-heading">
        <div>
          <h2>Nutzerverwaltung</h2>
          <p>
            Alle aktiven Konten können Messläufe starten. Prüfe vor der Freigabe, wer die Anfrage
            gestellt hat. E-Mail-Adressen werden nicht automatisch verifiziert.
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="Konten aktualisieren"
          disabled={busy}
          onClick={() => update()}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <form
        className="team-row"
        onSubmit={(e) => {
          e.preventDefault();
          void update({ action: 'invite', email });
        }}
      >
        <input
          type="email"
          required
          aria-label="Neue E-Mail-Adresse"
          placeholder="E-Mail-Adresse"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button disabled={busy} type="submit">
          <Users size={15} />
          Nutzer anlegen
        </Button>
      </form>
      {link && (
        <div className="team-row invite-link">
          <p>
            Diesen Einmallink vertraulich weitergeben. Er gilt 24 Stunden. Es wird keine E-Mail
            versendet.
          </p>
          <input
            aria-label="Einladungslink"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {
                setError('Bitte Link im Feld auswählen und kopieren.');
              }
            }}
          >
            <Copy size={14} />
            {copied ? 'Kopiert' : 'Link kopieren'}
          </Button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {users.map((u) => (
        <div key={u.id} className="team-row">
          <div>
            <strong>{u.email}</strong>
            <small>{u.admin ? 'Admin' : labels[u.status]}</small>
          </div>
          {!u.admin && (
            <>
              {u.status === 'pending' && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => update({ action: 'approve', id: u.id })}
                >
                  Freischalten
                </Button>
              )}
              {u.status === 'invited' && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => update({ action: 'invite', email: u.email })}
                >
                  Neuer Link
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  update({
                    action:
                      u.status === 'active'
                        ? 'block'
                        : u.status === 'blocked'
                          ? 'restore'
                          : 'dismiss',
                    id: u.id,
                  })
                }
              >
                {
                  {
                    active: 'Sperren',
                    blocked: 'Entsperren',
                    pending: 'Ablehnen',
                    invited: 'Zurückziehen',
                  }[u.status]
                }
              </Button>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
