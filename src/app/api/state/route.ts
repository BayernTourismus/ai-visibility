import { profileFromRequest } from '@/lib/profile';
import { priceList } from '@/lib/costs';
import { requireSession } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { readStore } from '@/lib/store';
import { availableProviders } from '@/lib/runner';
import { fail } from '@/lib/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const user = await requireSession(req);
    const store = await readStore(profileFromRequest(req));
    return NextResponse.json(
      {
        ...store,
        pricing: priceList(),
        user,
        observations: store.observations.map(({ raw: _raw, ...o }) => o),
        connections: {
          storage: process.env.DATABASE_URL ? 'postgres' : 'local',
          queue: Boolean(process.env.REDIS_URL),
          providers: await availableProviders(),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return fail(e);
  }
}
