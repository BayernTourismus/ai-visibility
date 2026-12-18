import { profileFromRequest } from '@/lib/profile';
import { requireSession } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mutateProfileStore } from '@/lib/store';
import { checkOrigin, fail } from '@/lib/http';
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession(req);
    checkOrigin(req);
    const { id } = await params;
    const input = z
      .object({ state: z.enum(['confirmed', 'needs-review']), note: z.string().trim().max(2000) })
      .parse(await req.json());
    const found = await mutateProfileStore(profileFromRequest(req), (s) => {
      const o = s.observations.find((o) => o.id === id);
      if (!o) return false;
      o.review = { ...input, at: new Date().toISOString() };
      return true;
    });
    return found
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'Antwort nicht gefunden.' }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}
