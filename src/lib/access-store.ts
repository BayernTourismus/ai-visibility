import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { accessRows } from '../db/schema';
import { db, exclusive } from './store';

export type Member = {
  id: string;
  email: string;
  admin: boolean;
  status: 'pending' | 'invited' | 'active' | 'blocked';
};
export type Account = Member & {
  password?: string;
  invite?: { digest: string; expires: number };
};
export type Access = {
  users: Account[];
  sessions: { digest: string; userId: string; expires: number }[];
  attempts: { email: string; time: number }[];
};
function empty(): Access {
  return { users: [], sessions: [], attempts: [] };
}
// Keep authentication material separate from the entire measurement/export pipeline.
export async function access<T>(write: boolean, fn: (state: Access) => T | Promise<T>): Promise<T> {
  if (process.env.DATABASE_URL) {
    return db().transaction(async (tx) => {
      if (write) await tx.execute(sql`select pg_advisory_xact_lock(78192302)`);
      const [row] = await tx.select().from(accessRows).where(eq(accessRows.id, 'team'));
      const data = row?.data ?? empty();
      const result = await fn(data);
      if (write)
        await tx
          .insert(accessRows)
          .values({ id: 'team', data })
          .onConflictDoUpdate({ target: accessRows.id, set: { data } });
      return result;
    });
  }
  return exclusive(async () => {
    const dir = process.env.DATA_DIR ?? path.join(process.cwd(), '.data');
    const file = path.join(dir, 'access.json');
    let data: Access;
    try {
      data = JSON.parse(await readFile(file, 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      data = empty();
    }
    const result = await fn(data);
    if (write) {
      await mkdir(dir, { recursive: true });
      const tmp = file + '.' + crypto.randomUUID();
      await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
      await rename(tmp, file);
    }
    return result;
  });
}
