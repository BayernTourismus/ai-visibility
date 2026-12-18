import { profileFromRequest } from '@/lib/profile';
import { z } from 'zod';
import { requireSession } from '@/lib/auth';
import { checkOrigin, fail, HttpError } from '@/lib/http';
import { availableProviders, enqueue } from '@/lib/runner';
import { planEvaluation } from '@/lib/evaluation-runner';
import { updateRun } from '@/lib/store';
export async function POST(req: Request) {
  try {
    await requireSession(req);
    checkOrigin(req);
    const { runId, budget } = z
      .object({ runId: z.string().uuid(), budget: z.number().min(0.01).max(1000) })
      .parse(await req.json());
    if (
      !process.env.DATABASE_URL ||
      !process.env.REDIS_URL ||
      !(await availableProviders()).some((p) => p.id === 'anthropic' && p.configured)
    )
      throw new HttpError(
        400,
        'PostgreSQL, Redis und ein Worker mit Anthropic-Schlüssel sind erforderlich.',
      );
    const task = await planEvaluation(runId, budget, profileFromRequest(req));
    try {
      await enqueue(runId, task.id);
    } catch {
      await updateRun(runId, (r) => {
        if (r.analysis?.id === task.id && r.analysis.status === 'queued') {
          r.analysis.status = 'paused';
          r.analysis.error = 'Warteschlange nicht erreichbar.';
        }
      });
      throw new HttpError(503, 'Warteschlange nicht erreichbar.');
    }
    return Response.json(task, { status: 202 });
  } catch (e) {
    return fail(e);
  }
}
