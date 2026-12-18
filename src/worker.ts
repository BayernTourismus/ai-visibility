import { assistantQueue, suggest } from './lib/suggestions';
import { executeEvaluation } from './lib/evaluation-runner';
import { DelayedError, Worker } from 'bullmq';
import { announceProviders, executeRun, redisConnection } from './lib/runner';
if (!process.env.DATABASE_URL || !process.env.REDIS_URL)
  throw new Error('Worker benötigt DATABASE_URL und REDIS_URL.');
const connection = redisConnection();
const parallel = Number(process.env.MEASUREMENT_PARALLELISM ?? 1);
if (!Number.isInteger(parallel) || parallel < 1 || parallel > 36)
  throw new Error('Ungültige Parallelität.');
let draining = false;
function announce() {
  void announceProviders(connection).catch(() => console.warn('Worker-Status nicht verfügbar.'));
}
const heartbeat = setInterval(announce, 20000);
const worker = new Worker(
  'bayern-measurements',
  async (job, token) => {
    const checkpoint = async () => {
      if (!draining) return;
      await job.moveToDelayed(Date.now() + 5000, token);
      throw new DelayedError();
    };
    if (job.name === 'evaluate')
      return executeEvaluation(job.data.runId, job.data.analysisId, parallel, checkpoint);
    if (job.name !== 'measure') throw Error('Unbekannter Auftrag');
    return executeRun(job.data.runId, parallel, checkpoint);
  },
  {
    connection,
    concurrency: 1,
    lockDuration: 120000,
  },
);
const assistant = new Worker(
  assistantQueue,
  async (job) => {
    if (job.name !== 'profile' || Date.now() - job.data.created > 30000)
      throw Error('Auftrag abgelaufen');
    return suggest(job.data.input);
  },
  { connection, concurrency: 1, maxStalledCount: 0, lockDuration: 120000 },
);
assistant.on('error', () => console.error('Verbindung zum Assistenten unterbrochen.'));
worker.on('ready', announce);
worker.on('completed', (job) => console.info('Auftrag abgeschlossen:', job.id));
worker.on('failed', (job) => console.error('Auftrag unterbrochen:', job?.id));
worker.on('error', () => console.error('Worker-Verbindung unterbrochen.'));
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    if (draining) return;
    draining = true;
    clearInterval(heartbeat);
    await Promise.all([worker.close(), assistant.close()]);
    connection.disconnect();
    process.exit(0);
  });
