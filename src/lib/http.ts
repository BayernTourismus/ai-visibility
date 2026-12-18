import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
export function fail(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ZodError)
    return NextResponse.json({ error: e.issues.map((i) => i.message).join(' ') }, { status: 400 });
  if (e instanceof SyntaxError)
    return NextResponse.json({ error: 'Ungültige JSON-Daten.' }, { status: 400 });
  console.error('Request failed:', e instanceof Error ? e.name : 'unknown');
  return NextResponse.json(
    {
      error: 'Die Aktion konnte nicht abgeschlossen werden. Bitte Konfiguration und Server prüfen.',
    },
    { status: 500 },
  );
}
export function checkOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (
    req.headers.get('sec-fetch-site') === 'cross-site' ||
    (origin &&
      !['https://', 'http://'].some((scheme) => origin === scheme + req.headers.get('host')))
  )
    throw new HttpError(403, 'Fremder Ursprung ist nicht zulässig.');
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
