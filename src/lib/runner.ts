import { randomUUID } from 'node:crypto';
import { makePlan } from './evaluation';
import { executeEvaluation } from './evaluation-runner';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { analyze, type Observation, type Run } from './domain';
import { charge, forecast, priceList } from './costs';
import { generate, providerStatus } from './providers';
import { updateRun } from './store';

export function redisConnection(maxRetriesPerRequest: number | null = null) {
  const u = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
  const client = new Redis({
    host: u.hostname,
    port: Number(u.port || 6379),
    username: decodeURIComponent(u.username) || undefined,
    password: decodeURIComponent(u.password) || undefined,
    db: Number(u.pathname.slice(1) || 0),
    ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest,
    connectTimeout: 3000,
  });
  client.on('error', () => {});
  return client;
}
const capabilityKey = 'visibility:profile-v1:configured-providers';
export async function announceProviders(connection: Redis) {
  const ids = providerStatus()
    .filter((p) => p.configured)
    .map((p) => p.id);
  await connection.set(capabilityKey, JSON.stringify(ids), 'EX', 60);
}
export async function availableProviders() {
  const list = providerStatus();
  if (process.env.WORKER_MANAGED_KEYS !== 'true') return list;
  const connection = redisConnection(1);
  try {
    const ids: unknown = JSON.parse((await connection.get(capabilityKey)) ?? '[]');
    return list.map((p) => ({ ...p, configured: Array.isArray(ids) && ids.includes(p.id) }));
  } catch {
    return list.map((p) => ({ ...p, configured: false }));
  } finally {
    connection.disconnect();
  }
}
export async function enqueue(runId: string, analysisId?: string) {
  const connection = redisConnection(1);
  const queue = new Queue('bayern-measurements', { connection });
  try {
    await queue.add(
      analysisId ? 'evaluate' : 'measure',
      { runId, analysisId },
      {
        jobId: analysisId ?? runId,
        attempts: 2,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
      },
    );
  } finally {
    await queue.close();
    connection.disconnect();
  }
}
function automaticStep(run: Run) {
  const a = run.analysis;
  if (a?.automatic && (a.status === 'queued' || a.status === 'running'))
    return { analysisId: a.id };
}
function finish(run: Run, error?: string, unsafe = false) {
  const valid = run.progress?.valid ?? 0;
  run.status = error
    ? valid
      ? 'partial'
      : 'failed'
    : valid === run.expected
      ? 'completed'
      : valid
        ? 'partial'
        : 'failed';
  run.error = error;
  run.stopped = !!error;
  run.finishedAt = new Date().toISOString();
  // Persist the hand-off atomically with the final measurement batch. The same
  // BullMQ job can then resume at either stage after a worker restart.
  if (valid && run.analysisBudgetEur && !run.analysis) {
    run.analysis = makePlan(run.id, valid, run.analysisBudgetEur, randomUUID(), run.profile);
    if (unsafe) {
      run.analysis.status = 'paused';
      run.analysis.error = 'Messkosten oder Tarif prüfen, bevor die KI-Analyse freigegeben wird.';
    }
  }
  return automaticStep(run);
}

export async function executeRun(runId: string, parallel = 1, beforeBatch?: () => Promise<void>) {
  if (!Number.isInteger(parallel) || parallel < 1 || parallel > 36)
    throw new Error('Ungültige Parallelität.');
  while (true) {
    await beforeBatch?.();
    const call = await updateRun(runId, (run) => {
      if (!['queued', 'running'].includes(run.status)) return automaticStep(run);
      const progress = (run.progress ??= { cursor: 0, spent: 0, valid: 0 });
      if (run.pendingCall)
        return finish(
          run,
          'Unterbrochener Aufruf mit ungeklärten Kosten. Bitte die Anbieterabrechnung prüfen.',
          true,
        );
      if (
        run.execution !== 'live' ||
        !run.pricing ||
        !Number.isFinite(run.budgetEur) ||
        run.budgetEur <= 0
      )
        return finish(run, 'Es fehlt eine gültige Kostenplanung.', true);
      if (progress.cursor >= run.expected) return finish(run);
      if (progress.cursor >= run.maxRequests) return finish(run, 'Aufruflimit erreicht.');
      const calls = [];
      let reserve = 0;
      const limit = Math.min(run.expected, run.maxRequests, progress.cursor + parallel);
      for (let index = progress.cursor; index < limit; index++) {
        let i = index;
        const repeat = i % run.repeats;
        i = Math.floor(i / run.repeats);
        const mode = run.modes[i % run.modes.length];
        i = Math.floor(i / run.modes.length);
        const provider = run.providers[i % run.providers.length];
        const prompt = run.prompts[Math.floor(i / run.providers.length)];
        const model = run.models[provider];
        if (
          run.pricing.rates[provider]?.model !== model ||
          run.pricing.version !== priceList().version
        )
          return finish(run, 'Die Preisliste hat sich geändert. Bitte neu kalkulieren.', true);
        const extra = forecast(run.pricing, provider, mode, prompt.text, true);
        if (progress.spent + reserve + extra > run.budgetEur) break;
        const id = [runId, prompt.id, provider, mode, repeat].join('_');
        calls.push({ id, provider, model, mode, prompt, repeat, pricing: run.pricing });
        reserve += extra;
      }
      if (!calls.length)
        return finish(
          run,
          'Budgetstopp. Für den nächsten Aufruf reicht die verbleibende Reserve nicht aus.',
        );
      const id = calls[0].id;
      run.pendingCall = { id, reserve };
      run.status = 'running';
      return { id, calls, profile: run.profile };
    });
    if (!call) return;
    if ('analysisId' in call)
      return executeEvaluation(runId, call.analysisId, parallel, beforeBatch);
    const rows = await Promise.all(
      call.calls.map(async ({ id, provider, model, mode, prompt, repeat, pricing }) => {
        const base = {
          id,
          provider,
          mode,
          repeat,
          promptId: prompt.id,
          runId,
          createdAt: new Date().toISOString(),
        };
        let row: Observation;
        try {
          const { truncated, refused, ...result } = await generate(
            provider,
            model,
            prompt.text,
            mode,
          );
          const usage = result.usage;
          const priced =
            usage &&
            [usage.input, usage.output, usage.cached, usage.searches ?? 0].every(
              (n) => Number.isSafeInteger(n) && n >= 0,
            ) &&
            usage.cached <= usage.input &&
            result.tokens > 0
              ? charge(pricing, provider, usage)
              : { cost: null };
          row = {
            ...base,
            ...result,
            ...priced,
            ...analyze(result.text, call.profile),
            status: refused ? 'refused' : truncated ? 'truncated' : result.text ? 'valid' : 'error',
          };
        } catch (e) {
          const httpStatus = (e as { status?: number })?.status;
          console.warn(
            'Anbieterfehler',
            provider,
            mode,
            typeof httpStatus === 'number' ? httpStatus : 'Verbindung',
          );
          row = {
            ...base,
            status: 'error',
            text: '',
            citations: [],
            mentions: [],
            themes: [],
            searched: null,
            latency: 0,
            tokens: 0,
            cost: null,
            error: 'Anbieteranfrage fehlgeschlagen. Zugang, Modellkennung und Kontingent prüfen.',
          };
        }
        return row;
      }),
    );
    await updateRun(
      runId,
      (run) => {
        const progress = run.progress!;
        if (run.pendingCall?.id !== call.id) throw new Error('Reservierung fehlt.');
        delete run.pendingCall;
        for (const row of rows) {
          progress.cursor++;
          if (row.status === 'valid') progress.valid++;
          progress.spent += row.cost ?? 0;
        }
        if (rows.some((row) => row.cost === null))
          finish(
            run,
            'Kosten unklar. Lauf zur Sicherheit gestoppt. Anbieterabrechnung prüfen.',
            true,
          );
        else if (progress.spent > run.budgetEur)
          finish(
            run,
            'Budget durch die letzten Aufrufe überschritten. Weitere Aufrufe gestoppt.',
            true,
          );
        else if (progress.cursor === run.expected) finish(run);
      },
      rows,
    );
  }
}
