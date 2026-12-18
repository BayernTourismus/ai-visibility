import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

// macOS setup helper. Never print secrets or copy the local DB/Redis URLs.
const service = process.argv[2];
if (!['web', 'worker'].includes(service)) throw new Error('Dienst web oder worker angeben.');
const variables = {
  DATABASE_URL: '${{Postgres.DATABASE_URL}}',
  REDIS_URL: '${{Redis.REDIS_URL}}',
};
const field = service === 'web' ? 'MODEL' : 'API_KEY';
for (const provider of ['OPENAI', 'ANTHROPIC', 'GOOGLE']) {
  const name = provider + '_' + field;
  const value = process.env[name];
  if (!value || !/^[a-zA-Z0-9._:/+=-]+$/.test(value))
    throw new Error(name + ' fehlt oder enthält Sonderzeichen. Bitte manuell konfigurieren.');
  variables[name] = value;
}
if (service === 'web') {
  variables.WORKER_MANAGED_KEYS = 'true';
  variables.SETUP_TOKEN = randomBytes(32).toString('hex');
} else {
  variables.MEASUREMENT_PARALLELISM = '6';
}
const input = Object.entries(variables)
  .map(([key, value]) => key + '=' + value)
  .join('\n');
execFileSync('/usr/bin/pbcopy', { input });
console.log('Railway-Variablen für', service, 'kopiert. Nur in dessen RAW Editor einfügen.');
