import type { Observation } from './domain';
import { isBavarian, type Place } from './evaluation';

// Group similar reason phrases within the model's semantic categories.
// TF-IDF + cosine against fixed exemplars. Stable ordering avoids chaining
// and keeps the representative phrase auditable in the original findings.
const stop = new Set(
  'mit und oder auch für zum zur aus auf den dem die der des das ein eine einem einer eines einen über von bei als nach gut gute viele sehr sind durch rund ohne'.split(
    ' ',
  ),
);
function terms(text: string) {
  return new Set(
    (text.toLocaleLowerCase('de').match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((t) => !stop.has(t)),
  );
}
export function clusterReasons(rows: Observation[]) {
  const docs = rows
    .flatMap((o) =>
      o.ai?.status === 'ok'
        ? o.ai.places
            .filter(
              (p) =>
                isBavarian(p) &&
                p.role !== 'Ortszusatz' &&
                p.role !== 'Unklar' &&
                p.reason &&
                p.support,
            )
            .map((p) => ({ p, words: terms(p.reason) }))
        : [],
    )
    .filter((d) => d.words.size);
  const df = new Map<string, number>();
  const labels = new Map<Place, string>();
  for (const { words } of docs) for (const w of words) df.set(w, (df.get(w) ?? 0) + 1);
  const vectors = docs
    .map(({ p, words }) => {
      const vector = new Map(
        [...words].map((w) => [w, 1 + Math.log((1 + docs.length) / (1 + df.get(w)!))]),
      );
      const norm = Math.hypot(...vector.values());
      for (const [w, v] of vector) vector.set(w, v / norm);
      return { p, vector };
    })
    .sort((a, b) => a.vector.size - b.vector.size || a.p.reason.localeCompare(b.p.reason, 'de'));
  type Seed = (typeof vectors)[number];
  const inverted = new Map<string, Seed[]>();
  for (const item of vectors) {
    const scores = new Map<Seed, number>();
    for (const [w, v] of item.vector) {
      for (const seed of inverted.get(w) ?? []) {
        if (seed.p.motive === item.p.motive)
          scores.set(seed, (scores.get(seed) ?? 0) + v * seed.vector.get(w)!);
      }
    }
    let best = item,
      similarity = 0.51;
    for (const [seed, score] of scores)
      if (score > similarity) {
        best = seed;
        similarity = score;
      }
    if (best === item)
      for (const w of item.vector.keys()) {
        if (!inverted.has(w)) inverted.set(w, []);
        inverted.get(w)!.push(item);
      }
    labels.set(item.p, best.p.motive + ' · ' + best.p.reason);
  }
  return labels;
}
