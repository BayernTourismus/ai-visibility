import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { legacyProfile, type Profile, type ProfileSummary } from './profile';
import { HttpError } from './http';
import { profileRows, observationRows, promptRows, runRows } from '../db/schema';

import type { Run, Observation, Store } from './domain';

const globals = globalThis as unknown as { storeLock?: Promise<unknown>; dbPool?: Pool };
const file = path.join(
  process.env.DATA_DIR ?? path.join(process.cwd(), '.data'),
  'observatory.json',
);
export function db() {
  globals.dbPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 4000,
  });
  return drizzle(globals.dbPool);
}
// Preserve the original JSON document as the default profile, including old IDs.
type LocalFile = Store & { additional?: Record<string, Store> };
async function localRead(): Promise<LocalFile> {
  try {
    const store = JSON.parse(await readFile(file, 'utf8')) as LocalFile;
    if (!store.profile && (store.runs.length || store.prompts.length))
      store.profile = structuredClone(legacyProfile);
    return store;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    const seed: Store = { version: 1, prompts: [], runs: [], observations: [] };
    await localWrite(seed);
    return seed;
  }
}
async function localWrite(store: Store) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(store), { mode: 0o600 });
  await rename(tmp, file);
}

type ProfileRow = { id: string; data: Profile };
type Database = ReturnType<typeof db>;
function localProfiles(file: LocalFile): ProfileRow[] {
  const profiles: ProfileRow[] = file.profile ? [{ id: 'main', data: file.profile }] : [];
  for (const [id, s] of Object.entries(file.additional ?? {}))
    if (s.profile) profiles.push({ id, data: s.profile });
  return profiles;
}
function localScope(file: LocalFile, id: string): Store {
  if (id === 'main') {
    const { additional: _others, ...main } = file;
    return main;
  }
  const selected = file.additional?.[id];
  if (!selected) throw new HttpError(404, 'Profil nicht gefunden.');
  return selected;
}
function summary(rows: ProfileRow[], active: string): ProfileSummary[] {
  return rows
    .map(({ id, data: { name, template, color, revision, logo } }) => ({
      id,
      name,
      template,
      color,
      revision,
      ...(id === active ? { logo } : {}),
    }))
    .sort((a, b) =>
      a.id === 'main' ? -1 : b.id === 'main' ? 1 : a.name.localeCompare(b.name, 'de'),
    );
}
export async function profileMenu(active: string) {
  const rows = process.env.DATABASE_URL
    ? await db().select().from(profileRows)
    : await exclusive(async () => localProfiles(await localRead()));
  return summary(rows, active);
}
async function dbRead(
  database: Database,
  id: string,
  omitRaw: boolean,
  creating = false,
): Promise<Store> {
  const [profile] = await database.select().from(profileRows).where(eq(profileRows.id, id));
  if (!profile && id !== 'main' && !creating) throw new HttpError(404, 'Profil nicht gefunden.');
  // Records written before multiple profiles existed belong to main, unchanged.
  const prompts = await database
    .select()
    .from(promptRows)
    .where(sql`coalesce(${promptRows.data}->>'profileId','main')=${id}`);
  const runs = await database
    .select()
    .from(runRows)
    .where(sql`coalesce(${runRows.data}->>'profileId','main')=${id}`);
  const matches = inArray(
    observationRows.runId,
    runs.map((r) => r.id),
  );
  const observations = omitRaw
    ? await database
        .select({ data: sql<Observation>`${observationRows.data} - 'raw'` })
        .from(observationRows)
        .where(matches)
    : await database.select().from(observationRows).where(matches);
  return {
    version: 1,
    profile:
      profile?.data ??
      (id === 'main' && (prompts.length || runs.length)
        ? structuredClone(legacyProfile)
        : undefined),
    prompts: prompts.map((r) => r.data),
    runs: runs.map((r) => r.data),
    observations: observations.map((r) => r.data),
  };
}
export async function readStore(id = 'main'): Promise<Store> {
  if (!process.env.DATABASE_URL) return exclusive(async () => localScope(await localRead(), id));
  return dbRead(db(), id, true);
}
// Queued jobs only know the immutable run ID, never a browser's selection.
export async function runProfileId(runId: string) {
  if (!process.env.DATABASE_URL)
    return exclusive(async () => {
      const file = await localRead();
      return (
        Object.entries(file.additional ?? {}).find(([, s]) =>
          s.runs.some((r) => r.id === runId),
        )?.[0] ?? 'main'
      );
    });
  const [row] = await db()
    .select({ id: sql<string | null>`${runRows.data}->>'profileId'` })
    .from(runRows)
    .where(eq(runRows.id, runId));
  return row?.id ?? 'main';
}
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const next = (globals.storeLock ?? Promise.resolve()).then(fn, fn);
  globals.storeLock = next.catch(() => {});
  return next;
}

export function mutateStore<T>(mutate: (store: Store) => T) {
  return mutateProfileStore('main', mutate);
}
export async function mutateProfileStore<T>(
  id: string,
  mutate: (store: Store, profiles: ProfileSummary[]) => T,
  creating = false,
): Promise<T> {
  function apply(s: Store, profiles: ProfileRow[]) {
    if (creating && (!profiles.some((r) => r.id === 'main') || profiles.some((r) => r.id === id)))
      throw new HttpError(409, 'Bitte zuerst das Hauptprofil einrichten.');
    const result = mutate(s, summary(profiles, id));
    if (id !== 'main') {
      for (const row of [...s.prompts, ...s.runs]) row.profileId = id;
    }
    return result;
  }
  if (!process.env.DATABASE_URL)
    return exclusive(async () => {
      const file = await localRead();
      const s: Store = creating
        ? { version: 1, prompts: [], runs: [], observations: [] }
        : localScope(file, id);
      const result = apply(s, localProfiles(file));
      if (id === 'main') Object.assign(file, s);
      else (file.additional ??= {})[id] = s;
      await localWrite(file);
      return result;
    });
  const database = db();
  return database.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(78192301)`);
    const store = await dbRead(tx as unknown as Database, id, false, creating);
    const before = new Map(
      [...store.prompts, ...store.runs, ...store.observations].map((x) => [
        x.id,
        JSON.stringify(x),
      ]),
    );
    const previous = JSON.stringify(store.profile);
    const result = apply(store, await tx.select().from(profileRows));
    if (store.profile && previous !== JSON.stringify(store.profile))
      await tx
        .insert(profileRows)
        .values({ id, data: store.profile })
        .onConflictDoUpdate({ target: profileRows.id, set: { data: store.profile } });
    for (const p of store.prompts)
      if (before.get(p.id) !== JSON.stringify(p))
        await tx
          .insert(promptRows)
          .values({ id: p.id, data: p })
          .onConflictDoUpdate({ target: promptRows.id, set: { data: p } });
    for (const r of store.runs)
      if (before.get(r.id) !== JSON.stringify(r))
        await tx
          .insert(runRows)
          .values({ id: r.id, data: r })
          .onConflictDoUpdate({ target: runRows.id, set: { data: r } });
    for (const o of store.observations)
      if (before.get(o.id) !== JSON.stringify(o))
        await tx
          .insert(observationRows)
          .values({ id: o.id, runId: o.runId, data: o })
          .onConflictDoUpdate({ target: observationRows.id, set: { data: o } });
    return result;
  });
}

// Reserve calls and commit each observation atomically without reloading earlier raw responses.
export async function updateRun<T>(
  id: string,
  fn: (run: Run) => T,
  observations: Observation[] = [],
  results: { id: string; ai: NonNullable<Observation['ai']> }[] = [],
) {
  if (!process.env.DATABASE_URL)
    return mutateProfileStore(await runProfileId(id), (s) => {
      const run = s.runs.find((r) => r.id === id);
      if (!run) throw new Error('Messlauf fehlt.');
      const result = fn(run);
      s.observations.push(...observations);
      for (const row of results) {
        const o = s.observations.find((o) => o.runId === id && o.id === row.id);
        if (!o || o.ai) throw Error('Antwort nicht verfügbar.');
        o.ai = row.ai;
      }
      return result;
    });
  return db().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(78192301)`);
    const [row] = await tx.select().from(runRows).where(eq(runRows.id, id));
    if (!row) throw new Error('Messlauf fehlt.');
    const result = fn(row.data);
    for (const entry of results) {
      const changed = await tx
        .update(observationRows)
        .set({
          data: sql`jsonb_set(${observationRows.data}, '{ai}', ${JSON.stringify(entry.ai)}::jsonb)`,
        })
        .where(
          and(
            eq(observationRows.id, entry.id),
            eq(observationRows.runId, id),
            sql`${observationRows.data}->'ai' IS NULL`,
          ),
        )
        .returning({ id: observationRows.id });
      if (!changed.length) throw Error('Antwort nicht verfügbar.');
    }
    await tx.update(runRows).set({ data: row.data }).where(eq(runRows.id, id));
    if (observations.length)
      await tx
        .insert(observationRows)
        .values(observations.map((data) => ({ id: data.id, runId: id, data })));
    return result;
  });
}
