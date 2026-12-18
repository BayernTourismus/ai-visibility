import { checkAllocation } from './allocation';
import { randomUUID } from 'node:crypto';
import type { Observation, Prompt } from './domain';
import {
  evaluationQuote,
  evaluationReserve,
  versionFor,
  judgeModel,
  makePlan,
  type Evaluation,
} from './evaluation';
import { assess } from './judge';
import { runProfileId, mutateProfileStore, readStore, updateRun } from './store';
import { HttpError } from './http';

export async function planEvaluation(runId: string, budget: number, profileId = 'main') {
  const store = await readStore(profileId);
  const run = store.runs.find((r) => r.id === runId);
  if (!run) throw new HttpError(404, 'Messlauf nicht gefunden.');
  const rows = store.observations.filter((o) => o.runId === runId && o.status === 'valid');
  if (!rows.length) throw new HttpError(400, 'Keine gültigen Antworten vorhanden.');
  const id = randomUUID();
  return mutateProfileStore(profileId, (s) => {
    const r = s.runs.find((x) => x.id === runId)!;
    const previous = Math.max(r.analysisBudgetEur ?? 0, r.analysis?.budget ?? 0);
    const extra = Math.max(0, budget - previous);
    if (extra > 0) {
      checkAllocation(s, extra);
      r.increases = [...(r.increases ?? []), { date: new Date().toISOString(), amount: extra }];
    }
    if (!['completed', 'partial'].includes(r.status))
      throw new HttpError(409, 'Messlauf ist noch nicht abgeschlossen.');
    const current = r.analysis;
    if (current) {
      if (
        current.status !== 'paused' ||
        current.pending ||
        current.model !== judgeModel ||
        current.version !== versionFor(r.profile)
      )
        throw new HttpError(409, 'Diese Auswertung ist bereits angelegt.');
      if (!current.processed && budget < evaluationQuote(rows, run.profile).cost)
        throw new HttpError(
          400,
          'Das Budget liegt unter der Prognose für die gespeicherten Antworten.',
        );
      if (budget <= current.cost) throw new HttpError(400, 'Bitte das Gesamtbudget erhöhen.');
      r.analysis = { ...current, automatic: false, id, status: 'queued', budget, error: undefined };
    } else {
      if (rows.some((o) => o.ai))
        throw new HttpError(409, 'Bereits vorhandene Bewertungen prüfen.');
      if (budget < evaluationQuote(rows, run.profile).cost)
        throw new HttpError(400, 'Budget liegt unter der Prognose.');
      r.analysis = makePlan(runId, rows, budget, id, r.profile);
    }
    return r.analysis;
  });
}

export async function executeEvaluation(
  runId: string,
  id: string,
  parallel = 1,
  beforeBatch?: () => Promise<void>,
  evaluate?: (o: Observation, q: Prompt) => Promise<Evaluation>,
) {
  const store = await readStore(await runProfileId(runId)),
    run = store.runs.find((r) => r.id === runId);
  const task = run?.analysis;
  if (!run || !task || task.id !== id || !['queued', 'running'].includes(task.status)) return;
  const evaluateRow =
    evaluate ?? ((o: Observation, q: Prompt) => assess(o, q, undefined, run.profile));
  const rows = store.observations.filter((o) => o.runId === runId && o.status === 'valid' && !o.ai);
  const questions = new Map(run.prompts.map((q) => [q.id, q]));
  const initialQuote =
    task.automatic && !task.processed ? evaluationQuote(rows, run.profile).cost : undefined;
  for (;;) {
    await beforeBatch?.();
    const batch = await updateRun(runId, (r) => {
      const a = r.analysis;
      if (!a || a.id !== id || !['queued', 'running'].includes(a.status)) return [];
      if (
        a.pending ||
        a.model !== judgeModel ||
        a.version !== versionFor(r.profile) ||
        a.processed + rows.length !== a.total
      ) {
        a.status = 'stopped';
        a.error = 'Ungeklärter Auftrag oder veränderte Daten. Vor weiteren Kosten manuell prüfen.';
        return [];
      }
      if (!a.processed && initialQuote !== undefined) {
        a.estimate = initialQuote;
        if (a.budget < initialQuote) {
          a.status = 'paused';
          a.error =
            'Die Prognose für die gespeicherten Antworten übersteigt das Analysebudget. Bitte das Budget erhöhen.';
          return [];
        }
      }
      if (!rows.length) {
        a.status = 'completed';
        a.finishedAt = new Date().toISOString();
        return [];
      }
      const batch: Observation[] = [];
      let reserve = 0;
      for (const o of rows.slice(0, parallel)) {
        const q = questions.get(o.promptId);
        if (!q) {
          a.status = 'stopped';
          a.error = 'Frage nicht gefunden.';
          return [];
        }
        let next;
        try {
          next = evaluationReserve(o.text, q.text, run.profile);
        } catch {
          a.status = 'stopped';
          a.error = 'Antwort zu lang für den hinterlegten Tarif.';
          return [];
        }
        if (a.cost + (a.unconfirmedReserve ?? 0) + reserve + next > a.budget) break;
        batch.push(o);
        reserve += next;
      }
      if (!batch.length) {
        a.status = 'paused';
        a.error = 'Budget reicht für die nächste Reserve nicht aus.';
        return [];
      }
      a.pending = { ids: batch.map((o) => o.id), reserve };
      a.status = 'running';
      return batch;
    });
    if (!batch.length) return;
    const results = await Promise.allSettled(
      batch.map(async (o) => ({ id: o.id, ai: await evaluateRow(o, questions.get(o.promptId)!) })),
    );
    const saved = results.flatMap((res) => (res.status === 'fulfilled' ? [res.value] : []));
    const proceed = await updateRun(
      runId,
      (r) => {
        const a = r.analysis;
        if (!a || a.id !== id || !a.pending) throw Error('Auftragsstatus hat sich geändert.');
        for (const { ai } of saved) {
          a.processed++;
          a.requests = (a.requests ?? 0) + (ai.attempts ?? 1);
          a.unconfirmedReserve = (a.unconfirmedReserve ?? 0) + (ai.unconfirmedReserve ?? 0);
          if (ai.status === 'ok') a.valid++;
          a.input += ai.usage.input;
          a.output += ai.usage.output;
          a.cost += ai.cost;
        }
        if (saved.length !== batch.length) {
          const missing = batch.filter((o) => !saved.some((s) => s.id === o.id));
          a.pending = {
            ids: missing.map((o) => o.id),
            reserve: missing.reduce(
              (n, o) => n + evaluationReserve(o.text, questions.get(o.promptId)!.text, run.profile),
              0,
            ),
          };
          a.status = 'stopped';
          a.error = 'Unklarer API-Verbrauch. Offene Anfragen vor einer Wiederholung prüfen.';
          return false;
        }
        delete a.pending;
        if (a.processed === a.total) {
          a.status = 'completed';
          a.finishedAt = new Date().toISOString();
          return false;
        }
        return true;
      },
      [],
      saved,
    );
    if (!proceed) return;
    rows.splice(0, batch.length);
  }
}
