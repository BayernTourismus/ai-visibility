import { Pool } from 'pg';
import { legacyProfile } from '../src/lib/profile';

// Existing data predates custom profiles. Never seed new workspaces implicitly.
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL fehlt.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(78192301)');
  await client.query(
    'CREATE TABLE IF NOT EXISTS app_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const first = await client.query(
    "INSERT INTO app_migrations(version) VALUES ('001-panel') ON CONFLICT DO NOTHING RETURNING version",
  );
  if (first.rowCount) {
    await client.query(`
      CREATE TABLE IF NOT EXISTS prompts(id text PRIMARY KEY, data jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS measurement_runs(id text PRIMARY KEY, data jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS observations(id text PRIMARY KEY,run_id text NOT NULL REFERENCES measurement_runs(id),data jsonb NOT NULL);
      CREATE INDEX IF NOT EXISTS observations_run_idx ON observations(run_id);
      CREATE TABLE IF NOT EXISTS team_access(id text PRIMARY KEY, data jsonb NOT NULL);
    `);
  }
  await client.query(
    'CREATE TABLE IF NOT EXISTS project_profile(id text PRIMARY KEY, data jsonb NOT NULL)',
  );
  await client.query(
    `INSERT INTO project_profile (id,data)
    SELECT 'main',$1::jsonb WHERE EXISTS (SELECT 1 FROM prompts WHERE coalesce(data->>'profileId','main')='main')
    OR EXISTS (SELECT 1 FROM measurement_runs WHERE coalesce(data->>'profileId','main')='main')
    ON CONFLICT DO NOTHING`,
    [legacyProfile],
  );
  await client.query(
    "INSERT INTO app_migrations(version) VALUES ('002-profile') ON CONFLICT DO NOTHING",
  );
  await client.query('COMMIT');
  console.log('Datenbankschema bereit.');
} catch {
  await client.query('ROLLBACK');
  throw new Error('Initialisierung fehlgeschlagen. Datenbankzugang und Schema prüfen.');
} finally {
  client.release();
  await pool.end();
}
