import { profileFromRequest } from '@/lib/profile';
import { validateQuestion } from '@/lib/allocation';
import { requireSession } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { promptInput, type Prompt } from '@/lib/domain';
import { mutateProfileStore } from '@/lib/store';
import { checkOrigin, fail } from '@/lib/http';
export async function POST(req: Request) {
  try {
    await requireSession(req);
    checkOrigin(req);
    const input = promptInput.parse(await req.json());
    const now = new Date().toISOString();
    const prompt: Prompt = {
      ...input,
      id: crypto.randomUUID(),
      version: 1,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    await mutateProfileStore(profileFromRequest(req), (s) => {
      validateQuestion(prompt, s);
      s.prompts.push(prompt);
    });
    return NextResponse.json(prompt, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
