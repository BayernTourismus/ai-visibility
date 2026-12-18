import { sql } from 'drizzle-orm';
import { db } from '@/lib/store';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    if (!process.env.DATABASE_URL || !process.env.REDIS_URL) throw new Error();
    await db().execute(
      sql`SELECT 1 FROM project_profile,team_access, prompts, measurement_runs, observations LIMIT 0`,
    );
    return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new Response('unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
