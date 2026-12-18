import { checkAllocation } from '@/lib/allocation';
import { general, subjectMention, profileFromRequest } from '@/lib/profile';
import { defaultAnalysisBudget } from '@/lib/evaluation';
import { priceList, quote } from '@/lib/costs';
import { requireSession } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { runInput, type Run } from '@/lib/domain';
import { mutateProfileStore } from '@/lib/store';
import { availableProviders } from '@/lib/runner';
import { enqueue } from '@/lib/runner';
import { checkOrigin, fail, HttpError } from '@/lib/http';
export async function POST(req: Request) {
  try {
    await requireSession(req);
    checkOrigin(req);
    const input = runInput.parse(await req.json());
    const statuses = await availableProviders();
    if (
      !process.env.DATABASE_URL ||
      !process.env.REDIS_URL ||
      input.providers.some(
        (id) =>
          !statuses.find((p) => p.id === id)?.configured ||
          !statuses.find((p) => p.id === id)?.model,
      )
    )
      return NextResponse.json(
        {
          error:
            'Echte Messungen benötigen PostgreSQL, Redis, einen laufenden Worker sowie API-Schlüssel und Modellkennungen aller ausgewählten Anbieter.',
        },
        { status: 400 },
      );
    if (!statuses.some((p) => p.id === 'anthropic' && p.configured))
      throw new HttpError(
        400,
        'Für die automatische Auswertung benötigt der Worker einen Anthropic-Schlüssel.',
      );
    const result = await mutateProfileStore(profileFromRequest(req), (s) => {
      const prompts = s.prompts.filter((p) => p.active && input.promptIds.includes(p.id));
      if (prompts.length !== new Set(input.promptIds).size) return null;
      if (
        !s.profile ||
        (input.profileRevision !== undefined && input.profileRevision !== s.profile.revision)
      )
        throw new HttpError(409, 'Bitte das aktuelle Projektprofil laden.');
      if (
        general(s.profile) &&
        prompts.some((q) => q.kind === 'discovery' && subjectMention(q.text, s.profile!))
      )
        throw new HttpError(
          400,
          'Offene Fragen dürfen keine beobachteten Namen vorgeben. Bitte in der Bibliothek prüfen.',
        );
      checkAllocation(s, input.budgetEur + (input.analysisBudgetEur ?? defaultAnalysisBudget));
      const expected = prompts.length * input.providers.length * input.modes.length * input.repeats;
      if (expected > input.maxRequests) return null;
      const pricing = priceList();
      const models = {
        openai: process.env.OPENAI_MODEL ?? '',
        anthropic: process.env.ANTHROPIC_MODEL ?? '',
        google: process.env.GOOGLE_MODEL ?? '',
      };
      if (input.providers.some((p) => models[p] !== pricing.rates[p].model))
        throw new HttpError(400, 'Für ein gewähltes Modell fehlt ein passender Preis.');
      const estimate = quote(pricing, prompts, input.providers, input.modes, input.repeats);
      if (input.budgetEur < estimate.minimum)
        throw new HttpError(
          400,
          'Das Budget reicht für die geplanten Aufrufe und die Einzelreserve nicht aus.',
        );
      const run: Run = {
        ...input,
        analysisBudgetEur: input.analysisBudgetEur ?? defaultAnalysisBudget,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        status: 'queued',
        prompts: structuredClone(prompts),
        expected,
        models,
        pricing,
        estimateEur: estimate.total,
        profile: { ...structuredClone(s.profile), logo: '' },
        method: general(s.profile) ? 'profile-1' : 'bayern-panel-v3-4096-low',
        evaluator: general(s.profile) ? 'profile-rules-1' : 'rules-de-en-v2',
      };
      s.runs.push(run);
      return run;
    });
    if (!result)
      return NextResponse.json(
        { error: 'Bitte aktive Fragen auswählen und das Aufruflimit prüfen.' },
        { status: 400 },
      );
    try {
      await enqueue(result.id);
    } catch {
      await mutateProfileStore(profileFromRequest(req), (s) => {
        const r = s.runs.find((r) => r.id === result.id)!;
        r.status = 'failed';
        r.error = 'Die Warteschlange ist nicht erreichbar. Redis und Worker prüfen.';
      });
      return NextResponse.json(
        {
          error:
            'Warteschlange nicht erreichbar. Der Messlauf wurde als fehlgeschlagen gespeichert.',
        },
        { status: 503 },
      );
    }
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
