import { z } from 'zod';
import { requireSession } from '@/lib/auth';
import { checkOrigin, fail, HttpError } from '@/lib/http';
import { mutateProfileStore } from '@/lib/store';
import { asProfile, profileInput, normalize, profileFromRequest } from '@/lib/profile';
import { promptInput } from '@/lib/domain';
import { checkQuestions } from '@/lib/panel';

const schema = z.object({
  create: z.boolean().default(false),
  revision: z.number().int().nonnegative(),
  profile: profileInput,
  questions: z.array(promptInput).max(500),
});
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    if (!(await requireSession(req)).admin)
      throw new HttpError(403, 'Nur der Admin darf das Profil ändern.');
    const { revision, profile, questions, create } = schema.parse(await req.json());
    const id = create ? crypto.randomUUID() : profileFromRequest(req);
    const saved = await mutateProfileStore(
      id,
      (s, profiles) => {
        if (
          profiles.some(
            (other) => other.id !== id && normalize(other.name) === normalize(profile.name),
          )
        )
          throw new HttpError(
            409,
            'Ein Profil mit diesem Namen existiert bereits. Bitte einen anderen Namen wählen.',
          );
        if ((s.profile?.revision ?? 0) !== revision)
          throw new HttpError(409, 'Das Profil wurde inzwischen geändert. Bitte neu laden.');
        const checks = checkQuestions(questions, s.prompts, profile);
        if (checks.some((x) => x.duplicate || x.named))
          throw new HttpError(
            400,
            'Doppelte Fragen oder vorgegebene Namen in offenen Fragen prüfen.',
          );
        const now = new Date().toISOString();
        const next = asProfile(profile, s.profile);
        if (s.profile && JSON.stringify(profileInput.parse(s.profile)) === JSON.stringify(profile))
          next.revision = revision;
        s.profile = next;
        for (const q of questions)
          s.prompts.push({
            ...q,
            id: crypto.randomUUID(),
            active: true,
            version: 1,
            createdAt: now,
            updatedAt: now,
          });
        return { id, revision: next.revision, added: questions.length };
      },
      create,
    );
    return Response.json(saved);
  } catch (e) {
    return fail(e);
  }
}
