import { NextResponse } from 'next/server';
import { z } from 'zod';
import { access, type Access, type Account } from '@/lib/access-store';
import {
  admin,
  cookieName,
  digest,
  hashPassword,
  lifetime,
  matches,
  member,
  secret,
  tokenFrom,
} from '@/lib/auth';
import { checkOrigin, fail, HttpError } from '@/lib/http';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email('Bitte eine gültige E-Mail-Adresse eingeben.');
const password = z.string().min(12, 'Mindestens 12 Zeichen verwenden.').max(256);
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('setup'),
    email,
    password,
    setupToken: z.string().max(256).optional(),
  }),
  z.object({ action: z.literal('register'), email, password }),
  z.object({ action: z.literal('login'), email, password: z.string().min(1).max(256) }),
  z.object({ action: z.literal('logout') }),
  z.object({ action: z.literal('invite'), email }),
  z.object({ action: z.literal('activate'), token: z.string().regex(/^[0-9a-f]{64}$/), password }),
  z.object({ action: z.enum(['approve', 'block', 'restore', 'dismiss']), id: z.string().uuid() }),
]);
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(req: Request) {
  try {
    return await access(false, (s) => {
      admin(s, tokenFrom(req));
      return NextResponse.json({ users: s.users.map(member) }, { headers });
    });
  } catch (e) {
    return fail(e);
  }
}
function local(req: Request) {
  const host = req.headers.get('host') ?? new URL(req.url).host;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}
function response(req: Request, token: string) {
  const res = NextResponse.json({ ok: true }, { headers });
  res.cookies.set(cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !local(req) || req.headers.get('x-forwarded-proto') === 'https',
    maxAge: token ? lifetime : 0,
    path: '/',
  });
  return res;
}
function signIn(s: Access, user: Account, req: Request) {
  const token = secret();
  s.sessions.push({
    userId: user.id,
    digest: digest(token),
    expires: Date.now() + lifetime * 1000,
  });
  s.attempts = s.attempts.filter((a) => a.email !== user.email);
  return response(req, token);
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
      throw new HttpError(415, 'JSON erforderlich.');
    const data = input.parse(await req.json());
    const session = tokenFrom(req);
    return await access(true, async (s) => {
      const now = Date.now();
      s.sessions = s.sessions.filter((x) => x.expires > now);
      if (data.action === 'logout') {
        s.sessions = s.sessions.filter((x) => x.digest !== digest(session ?? ''));
        return response(req, '');
      }
      if (data.action === 'invite') {
        admin(s, session);
        let user = s.users.find((u) => u.email === data.email);
        if (user && user.status !== 'invited')
          throw new HttpError(409, 'Diese Adresse ist bereits vergeben.');
        if (!user) {
          user = { id: crypto.randomUUID(), email: data.email, admin: false, status: 'invited' };
          s.users.push(user);
        }
        const token = secret();
        user.invite = { digest: digest(token), expires: now + 86400000 };
        return NextResponse.json({ token }, { headers });
      }
      if ('id' in data) {
        admin(s, session);
        const user = s.users.find((u) => u.id === data.id);
        if (!user || user.admin)
          throw new HttpError(403, 'Dieses Konto kann nicht geändert werden.');
        if (data.action === 'dismiss' && ['pending', 'invited'].includes(user.status)) {
          s.users = s.users.filter((u) => u.id !== user.id);
        } else if (data.action === 'block' && user.status === 'active') {
          user.status = 'blocked';
          s.sessions = s.sessions.filter((x) => x.userId !== user.id);
        } else if (
          (data.action === 'approve' && user.status === 'pending') ||
          (data.action === 'restore' && user.status === 'blocked')
        ) {
          user.status = 'active';
        } else throw new HttpError(409, 'Bitte die Kontoliste aktualisieren.');
        return NextResponse.json({ ok: true }, { headers });
      }
      if (data.action === 'activate') {
        const key = digest(data.token);
        const user = s.users.find(
          (u) => u.status === 'invited' && u.invite?.digest === key && u.invite.expires > now,
        );
        if (!user) throw new HttpError(400, 'Einladung ungültig oder abgelaufen.');
        user.password = await hashPassword(data.password);
        user.status = 'active';
        delete user.invite;
        return signIn(s, user, req);
      }
      const first = s.users.length === 0;
      if (data.action === 'setup') {
        const setup = process.env.SETUP_TOKEN;
        const allowed = setup
          ? setup === data.setupToken
          : process.env.NODE_ENV !== 'production' && local(req);
        if (!first || !allowed)
          throw new HttpError(
            403,
            'Einrichtung gesperrt. Bitte Einrichtungscode und Serverkonfiguration prüfen.',
          );
      } else if (first) throw new HttpError(409, 'Zuerst das Admin-Konto einrichten.');
      const user = s.users.find((u) => u.email === data.email);
      s.attempts = s.attempts.filter((a) => a.time > now - 600000);
      if (s.attempts.length >= 100 || s.attempts.filter((a) => a.email === data.email).length >= 8)
        throw new HttpError(429, 'Zu viele Versuche. Bitte in zehn Minuten erneut versuchen.');
      s.attempts.push({ email: data.email, time: now });
      if (data.action === 'login') {
        if (!(await matches(data.password, user?.password)) || !user || user.status === 'blocked')
          return NextResponse.json(
            { error: 'Zugangsdaten ungültig oder Zugang gesperrt.' },
            { status: 401, headers },
          );
        if (user.status !== 'active')
          return NextResponse.json(
            { error: 'Deine Freischaltung steht noch aus.' },
            { status: 403, headers },
          );
        return signIn(s, user, req);
      }
      if (user)
        return NextResponse.json(
          { error: 'Diese Adresse ist bereits vergeben.' },
          { status: 409, headers },
        );
      const account: Account = {
        id: crypto.randomUUID(),
        email: data.email,
        password: await hashPassword(data.password),
        admin: first,
        status: first ? 'active' : 'pending',
      };
      s.users.push(account);
      return first
        ? signIn(s, account, req)
        : NextResponse.json({ pending: true }, { status: 202, headers });
    });
  } catch (e) {
    return fail(e);
  }
}
