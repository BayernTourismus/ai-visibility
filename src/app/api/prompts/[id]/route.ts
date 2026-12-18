import { profileFromRequest } from '@/lib/profile';
import { validateQuestion } from '@/lib/allocation';
import { requireSession } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { promptInput } from '@/lib/domain';
import { mutateProfileStore } from '@/lib/store';
import { checkOrigin, fail } from '@/lib/http';
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession(req);
    checkOrigin(req);
    const { id } = await params;
    const input = promptInput
      .partial()
      .extend({ active: z.boolean().optional(), version: z.number().int() })
      .parse(await req.json());
    const result = await mutateProfileStore(profileFromRequest(req), (s) => {
      const p = s.prompts.find((p) => p.id === id);
      if (!p) return null;
      if (p.version !== input.version) return 'conflict';
      if (input.active !== false && (p.active || input.active))
        validateQuestion({ ...p, ...input }, s, id);
      Object.assign(p, input, { version: p.version + 1, updatedAt: new Date().toISOString() });
      return p;
    });
    if (result === 'conflict')
      return NextResponse.json(
        { error: 'Die Frage wurde zwischenzeitlich geändert. Bitte neu laden.' },
        { status: 409 },
      );
    return result
      ? NextResponse.json(result)
      : NextResponse.json({ error: 'Frage nicht gefunden.' }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}
