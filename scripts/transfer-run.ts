import { isDeepStrictEqual } from 'node:util';
import { Pool } from 'pg';
import { z } from 'zod';
import { legacyProfile, normalize } from '../src/lib/profile';
import type { Run, Observation } from '../src/lib/domain';

class TransferError extends Error {}

// Only use Railway through a loopback SSH tunnel. Preserve verified TLS for Render.
function targetUrl() {
  const target = process.env.TARGET_DATABASE_URL;
  if (!target) throw new TransferError('TARGET_DATABASE_URL fehlt in .env.transfer.local.');
  const url = new URL(target);
  if (!['postgres:', 'postgresql:'].includes(url.protocol))
    throw new TransferError('PostgreSQL-URL erwartet.');
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    if ([...url.searchParams.keys()].some((key) => !['options', 'sslmode'].includes(key)))
      throw new TransferError('Unerwartete Parameter der lokalen Ziel-URL.');
  } else if (url.hostname.endsWith('.render.com')) {
    url.search = '';
    url.searchParams.set('sslmode', 'verify-full');
  } else {
    throw new TransferError(
      'Für Railway die lokale URL von railway connect --tunnel-only verwenden.',
    );
  }
  return url.href;
}

const observations = 'SELECT id,data FROM observations WHERE run_id=$1 ORDER BY id COLLATE "C"';
const measurement = 'SELECT data FROM measurement_runs WHERE id=$1';

async function readRun(source: Pool, runId: string) {
  const reader = await source.connect();
  try {
    await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await reader.query<{ data: Run }>(measurement, [runId]);
    const { rows } = await reader.query<{ id: string; data: Observation }>(observations, [runId]);
    await reader.query('COMMIT');
    return { run: result.rows[0]?.data, rows };
  } finally {
    reader.release(true);
  }
}

// A single, explicit, completed measurement. No auth, queue or billing credentials.
async function transfer() {
  const runId = z.string().uuid().parse(process.argv[2]);
  const mode = z.enum(['--dry-run', '--verify', '--import']).parse(process.argv[3] ?? '--import');
  if (process.argv.length > 4 || !process.env.DATABASE_URL) throw new Error();
  const destination = new Pool({ connectionString: targetUrl(), connectionTimeoutMillis: 10000 });
  const source = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000,
  });
  try {
    const { run, rows } = await readRun(source, runId);
    const valid = rows.filter((o) => o.data.ai?.status === 'ok').length;
    const analyzed = rows.filter((o) => o.data.ai).length;
    const analysis = run?.analysis;
    if (
      !run ||
      run.id !== runId ||
      run.status !== 'completed' ||
      run.execution !== 'live' ||
      run.pendingCall ||
      rows.length !== run.expected ||
      rows.some((o) => o.data.runId !== runId || o.id !== o.data.id || o.data.status !== 'valid')
    )
      throw new TransferError('Der lokale Messlauf fehlt oder ist unvollständig.');
    if (
      analysis
        ? analysis.runId !== runId ||
          analysis.status !== 'completed' ||
          analysis.pending ||
          analysis.total !== rows.length ||
          analysis.processed !== analyzed ||
          analysis.valid !== valid ||
          analyzed !== rows.length
        : analyzed > 0
    )
      throw new TransferError('Die KI-Auswertung ist unvollständig oder inkonsistent.');
    const client = await destination.connect();
    try {
      await client.query(
        mode === '--verify' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN',
      );
      if (mode !== '--verify') {
        await client.query("SET LOCAL lock_timeout = '10s'");
        await client.query('SELECT pg_advisory_xact_lock(78192301)');
        if ((await client.query(measurement, [runId])).rowCount)
          throw new TransferError('Der Lauf existiert im Ziel bereits. Mit --verify vergleichen.');
        const profileId = run.profileId ?? 'main';
        const profile = run.profile ?? legacyProfile;
        const { rows: profiles } = await client.query<{ id: string; name: string }>(
          "SELECT id, data->>'name' AS name FROM project_profile",
        );
        if (profileId !== 'main' && !profiles.some((p) => p.id === 'main'))
          throw new TransferError('Bitte zuerst das Hauptprofil im Ziel einrichten.');
        if (!profiles.some((p) => p.id === profileId)) {
          if (profiles.some((p) => normalize(p.name) === normalize(profile.name)))
            throw new TransferError('Ein anderes Zielprofil verwendet bereits diesen Namen.');
          await client.query('INSERT INTO project_profile(id,data) VALUES ($1,$2)', [
            profileId,
            profile,
          ]);
        }
        await client.query('INSERT INTO measurement_runs(id,data) VALUES ($1,$2)', [runId, run]);
        for (const q of run.prompts)
          await client.query('INSERT INTO prompts(id,data) VALUES ($1,$2) ON CONFLICT DO NOTHING', [
            q.id,
            q,
          ]);
        for (let i = 0; i < rows.length; i += 25) {
          const batch = rows.slice(i, i + 25).map(({ data }) => data);
          await client.query(
            "INSERT INTO observations(id,run_id,data) SELECT obj->>'id',$1,obj FROM jsonb_array_elements($2::jsonb) AS obj",
            [runId, JSON.stringify(batch)],
          );
        }
      }
      const target = await client.query(measurement, [runId]);
      const responses = await client.query(observations, [runId]);
      const prompts = await client.query(
        "SELECT id FROM prompts WHERE id = ANY($1::text[]) AND coalesce(data->>'profileId','main')=$2",
        [run.prompts.map((q) => q.id), run.profileId ?? 'main'],
      );
      if (
        !isDeepStrictEqual(run, target.rows[0]?.data) ||
        !isDeepStrictEqual(rows, responses.rows) ||
        prompts.rowCount !== run.prompts.length
      )
        throw new TransferError(
          'Ziel weicht von der Quelle ab. Messlauf, Fragen und Antworten prüfen.',
        );
      await client.query(mode === '--import' ? 'COMMIT' : 'ROLLBACK');
      const status = {
        '--dry-run': 'Probelauf erfolgreich, vollständig zurückgerollt',
        '--verify': 'Ziel und Quelle stimmen überein',
        '--import': 'Übertragen und geprüft',
      };
      console.log(
        status[mode],
        runId,
        run.prompts.length,
        'Fragen,',
        rows.length,
        'Antworten,',
        valid,
        'gültige KI-Auswertungen.',
      );
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } finally {
    await Promise.all([source.end(), destination.end()]);
  }
}
transfer().catch((e) => {
  console.error(
    e instanceof TransferError
      ? e.message
      : 'Übertragung fehlgeschlagen. Lauf-ID, Parameter, Tunnel, Zugänge und Zielschema prüfen.',
  );
  process.exitCode = 1;
});
