import { Queue } from 'bullmq';
import { z } from 'zod';
import { requireSession } from '@/lib/auth';
import { checkOrigin, fail, HttpError } from '@/lib/http';
import { availableProviders, redisConnection } from '@/lib/runner';
import { assistantInput, assistantQueue, suggest } from '@/lib/suggestions';

async function admin(req: Request) {
  if (!(await requireSession(req)).admin) throw new HttpError(403, 'Admin-Zugriff erforderlich.');
}
async function withQueue(fn: (q: Queue) => Promise<Response>) {
  const connection = redisConnection(1);
  const queue = new Queue(assistantQueue, { connection });
  try {
    return await fn(queue);
  } finally {
    await queue.close();
    connection.disconnect();
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    await admin(req);
    const { input, id } = z
      .object({ input: assistantInput, id: z.string().uuid(), confirmed: z.literal(true) })
      .parse(await req.json());
    if (Buffer.byteLength(JSON.stringify(input)) > 16000)
      throw new HttpError(400, 'Bitte das Profil kürzen.');
    if (!(await availableProviders()).some((p) => p.id === 'anthropic' && p.configured))
      throw new HttpError(409, 'Kein Anthropic-Zugang verfügbar.');
    if (process.env.WORKER_MANAGED_KEYS !== 'true' && process.env.ANTHROPIC_API_KEY) {
      try {
        return Response.json(await suggest(input));
      } catch {
        throw new HttpError(
          502,
          'KI-Vorschlag fehlgeschlagen. Vor einem neuen Versuch den Verbrauch prüfen.',
        );
      }
    }
    if (!process.env.REDIS_URL) throw new HttpError(409, 'Worker nicht verbunden.');
    return await withQueue(async (queue) => {
      await queue.add(
        'profile',
        { input, created: Date.now() },
        {
          jobId: id,
          attempts: 1,
          removeOnComplete: { age: 900, count: 10 },
          removeOnFail: { age: 900, count: 10 },
        },
      );
      return Response.json({ id }, { status: 202 });
    });
  } catch (e) {
    return fail(e);
  }
}
export async function GET(req: Request) {
  try {
    await admin(req);
    const id = z.string().uuid().parse(new URL(req.url).searchParams.get('id'));
    return await withQueue(async (queue) => {
      const job = await queue.getJob(id);
      if (!job || Date.now() - job.data.created > 180000)
        throw new HttpError(404, 'Vorschlag abgelaufen.');
      const state = await job.getState();
      if (state === 'failed')
        throw new HttpError(
          502,
          'Kein gültiger Entwurf. Bitte vor erneutem Start den Verbrauch prüfen.',
        );
      return Response.json(state === 'completed' ? job.returnvalue : { id }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    });
  } catch (e) {
    return fail(e);
  }
}
