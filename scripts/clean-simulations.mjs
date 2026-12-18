import { Pool } from 'pg';
import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
// Remove only explicitly marked synthetic runs and the archived development check.
const checkId = '0d5a23f4-9a61-4c4d-a357-08b4b6210191';
if (process.env.DATABASE_URL) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(78192301)');
    const obs = await db.query(
      "DELETE FROM observations WHERE run_id IN (SELECT id FROM measurement_runs WHERE data->>'execution'='demo')",
    );
    const runs = await db.query("DELETE FROM measurement_runs WHERE data->>'execution'='demo'");
    await db.query(
      "DELETE FROM prompts WHERE id=$1 AND data->>'text' LIKE '%[Funktionstest]' AND data->>'active'='false'",
      [checkId],
    );
    await db.query('COMMIT');
    console.log('PostgreSQL: removed', runs.rowCount, 'runs and', obs.rowCount, 'observations');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
    await pool.end();
  }
}
const file = path.join(process.env.DATA_DIR ?? '.data', 'observatory.json');
const local = await readFile(file, 'utf8').catch((e) => {
  if (e.code !== 'ENOENT') throw e;
});
if (local) {
  const store = JSON.parse(local);
  const ids = new Set(store.runs.filter((r) => r.execution === 'demo').map((r) => r.id));
  store.runs = store.runs.filter((r) => !ids.has(r.id));
  store.observations = store.observations.filter((o) => !ids.has(o.runId));
  store.prompts = store.prompts.filter(
    (p) => !(p.id === checkId && !p.active && p.text.endsWith('[Funktionstest]')),
  );
  await writeFile(file + '.clean', JSON.stringify(store), { mode: 0o600, flag: 'wx' });
  await rename(file + '.clean', file);
  console.log(
    'Local remaining',
    store.runs.length,
    store.observations.length,
    store.prompts.length,
  );
}
