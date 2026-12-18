import type { Store } from './domain';
import { checkQuestions, type Question } from './panel';
import { allocated, general } from './profile';
import { HttpError } from './http';
export function validateQuestion(q: Question, s: Store, id?: string) {
  if (!s.profile) throw new HttpError(409, 'Bitte zuerst das Profil einrichten.');
  const [result] = checkQuestions(
    [q],
    s.prompts.filter((p) => p.id !== id),
    s.profile,
  );
  if (result.duplicate || (general(s.profile) && result.named))
    throw new HttpError(
      400,
      result.duplicate
        ? 'Diese Frage existiert bereits.'
        : 'Bitte offene Fragen ohne beobachtete Namen formulieren.',
    );
}
export function checkAllocation(s: Store, amount: number) {
  if (!s.profile?.monthlyLimit) return;
  const used = allocated(s.runs);
  if (Math.round((used + amount) * 100) > Math.round(s.profile.monthlyLimit * 100))
    throw new HttpError(400, 'Das Monatslimit reicht für diese Budgets nicht aus.');
}
