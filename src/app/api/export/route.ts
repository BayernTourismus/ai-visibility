import { general, targetId, legacyProfile, profileFromRequest } from '@/lib/profile';
import { isFocus } from '@/lib/evaluation';
import { onlyParentheticalBrand, primaryBavaria, regional } from '@/lib/evaluation';
import { requireSession } from '@/lib/auth';
import { readStore } from '@/lib/store';
import { fail } from '@/lib/http';
export const dynamic = 'force-dynamic';
function csvCell(value: unknown) {
  let text = String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export async function GET(req: Request) {
  try {
    await requireSession(req);
    const id = new URL(req.url).searchParams.get('run');
    const s = await readStore(profileFromRequest(req));
    const run = s.runs.find((r) => r.id === id);
    if (!run) return new Response('Messlauf nicht gefunden', { status: 404 });
    const profile = run.profile ?? legacyProfile;
    const generic = general(profile);
    const rows: unknown[][] = [
      [
        'Modus',
        'Messlauf',
        'Modell',
        'Frage',
        'Fragetyp',
        'Thema',
        'Sprache',
        'Quellmarkt',
        'Websuche angeboten',
        'Suchnutzung',
        'Wiederholung',
        'Status',
        'Antwort',
        profile.name + ' genannt',
        profile.name + ' empfohlen',
        'Native Quellen',
        'Auswertung',
        'Prüfstatus',
        'Notiz',
        'Input-Tokens',
        'Cache-Tokens',
        'Output-Tokens',
        'Suchaufrufe',
        'Suchkosten EUR geschätzt',
        'Gesamtkosten EUR geschätzt',
        'Preisliste',
        'EUR je USD',
        'Budget EUR',
        'KI-Lauf',
        'KI-Modell',
        'KI-Version',
        'KI-Status',
        'KI-Text-Hash',
        'KI-Marke sichtbar',
        generic ? 'KI-Direkte Empfehlung' : 'KI-Hauptziel Bayern',
        generic ? 'KI-Angebot empfohlen' : 'KI-Teilziel empfohlen',
        'KI-Prüfhinweise',
        'KI-Aufrufe',
        'KI-Input',
        'KI-Output',
        'KI-Kosten EUR',
        'KI-Reserve ungeklärt EUR',
        'KI-Befunde JSON',
        'KI-Analysebudget EUR',
        'KI-Markenrolle',
        'KI-Marke nur in Klammern',
      ],
    ];
    for (const o of s.observations.filter((o) => o.runId === id)) {
      const p = run.prompts.find((p) => p.id === o.promptId)!;
      rows.push([
        'LIVE',
        run.name,
        run.models[o.provider],
        p.text,
        p.kind,
        p.topic,
        p.language,
        p.market,
        o.mode === 'web',
        o.searched === null ? 'unbekannt' : o.searched,
        o.repeat + 1,
        o.status,
        o.text,
        o.mentions.some((m) => m.entityId === targetId(profile)),
        o.mentions.some((m) => m.entityId === targetId(profile) && m.stance === 'recommended'),
        o.citations
          .filter((c) => c.native)
          .map((c) => c.url)
          .join(' | '),
        run.evaluator,
        o.review?.state ?? 'ungeprüft',
        o.review?.note ?? '',
        o.usage?.input ?? '',
        o.usage?.cached ?? '',
        o.usage?.output ?? '',
        o.usage?.searches ?? 'unbekannt',
        o.searchEur?.toFixed(6).replace('.', ',') ?? '',
        o.cost?.toFixed(8).replace('.', ',') ?? '',
        run.pricing?.version ?? '',
        run.pricing?.eurPerUsd ?? '',
        run.budgetEur ?? '',
        run.analysis?.id,
        o.ai?.model,
        o.ai?.version,
        o.ai?.status,
        o.ai?.sourceHash,
        o.ai?.visibleBrand,
        o.ai?.status === 'ok' ? o.ai.places.some(primaryBavaria) : '',
        profile.related.length && o.ai?.status === 'ok' ? o.ai.places.some(regional) : '',
        o.ai?.flags.join(' | '),
        o.ai ? (o.ai.attempts ?? 1) : '',
        o.ai?.usage.input,
        o.ai?.usage.output,
        o.ai?.cost.toFixed(9).replace('.', ','),
        o.ai?.unconfirmedReserve?.toFixed(9).replace('.', ','),
        o.ai ? JSON.stringify(o.ai.places) : '',
        run.analysis?.budget ?? run.analysisBudgetEur ?? '',
        o.ai?.places.find((p) => isFocus(p))?.role ?? '',
        o.ai?.visibleBrand ? onlyParentheticalBrand(o.text, profile) : '',
      ]);
    }
    return new Response('\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${generic ? 'visibility' : 'bayern'}-${run.execution}-${run.id}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return fail(e);
  }
}
