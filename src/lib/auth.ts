import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { access, type Access, type Member, type Account } from './access-store';
import { HttpError } from './http';

export const cookieName = 'bayern_session';
export const lifetime = 12 * 60 * 60;
export const secret = () => randomBytes(32).toString('hex');
export const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export const member = ({ id, email, admin, status }: Account): Member => ({
  id,
  email,
  admin,
  status,
});

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = secret();
  return salt + '.' + (await derive(password, salt)).toString('hex');
}
export async function matches(password: string, stored?: string) {
  const [salt, hash] = stored?.split('.') ?? [secret(), '00'.repeat(64)];
  return timingSafeEqual(await derive(password, salt), Buffer.from(hash, 'hex')) && !!stored;
}
export function tokenFrom(req: Request) {
  return new NextRequest(req.url, { headers: req.headers }).cookies.get(cookieName)?.value;
}
export function current(state: Access, token?: string) {
  if (!token) return;
  const key = digest(token);
  const session = state.sessions.find((s) => s.digest === key && s.expires > Date.now());
  const user = state.users.find((u) => u.id === session?.userId && u.status === 'active');
  return user && member(user);
}
export function admin(state: Access, token?: string) {
  const user = current(state, token);
  if (!user?.admin) throw new HttpError(user ? 403 : 401, 'Admin-Zugriff erforderlich.');
}
export async function requireSession(req: Request) {
  const user = await access(false, (s) => current(s, tokenFrom(req)));
  if (!user) throw new HttpError(401, 'Bitte melde dich an.');
  return user;
}
export async function pageSession() {
  const token = (await cookies()).get(cookieName)?.value;
  return access(false, (s) => ({ user: current(s, token), first: !s.users.length }));
}
export async function protectPage() {
  const { user } = await pageSession();
  if (!user) redirect('/login');
  return user;
}
