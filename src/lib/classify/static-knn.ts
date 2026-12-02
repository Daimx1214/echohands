// Static classifier — spec 7.3: kNN (k=5) with cosine distance over the
// 68-dim normalized feature vector. confidence = winning vote share,
// margin = best minus second-best class score (both weight-normalised).
import type { Classifier, Prediction } from '../vision/types';

export interface KnnSample {
  label: string;
  vector: Float32Array;
  kind: Prediction['kind'];
}

function unit(v: Float32Array): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i]! * v[i]!;
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / n;
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

export class KnnClassifier implements Classifier {
  private readonly samples: Array<KnnSample & { unit: Float32Array }>;
  private readonly k: number;
  /** Vote weight = max(0, sim)^weightPow. 1 (default) is the historical
   *  linear weighting; higher exponents sharpen the vote toward the
   *  single closest neighbours. Measured 2026-12-02 on the real-letter
   *  harness (scripts/realdata/experiment-knn.test.ts): pow 2..16
   *  changed NO outcome vs pow 1 — neighbour similarities sit too
   *  close together for sharpening to matter — so production keeps
   *  the default everywhere; the knob remains for the experiment. */
  private readonly weightPow: number;

  constructor(samples: KnnSample[], k = 5, weightPow = 1) {
    this.samples = samples.map((s) => ({ ...s, unit: unit(s.vector) }));
    this.k = k;
    this.weightPow = weightPow;
  }

  get size(): number {
    return this.samples.length;
  }

  labels(): string[] {
    return [...new Set(this.samples.map((s) => s.label))];
  }

  predict(x: Float32Array): Prediction | null {
    if (this.samples.length === 0) return null;
    const q = unit(x);
    const scored = this.samples.map((s) => {
      let dot = 0;
      for (let i = 0; i < q.length; i++) dot += q[i]! * s.unit[i]!;
      return { label: s.label, kind: s.kind, sim: dot };
    });
    scored.sort((a, b) => b.sim - a.sim);
    const top = scored.slice(0, this.k);

    const weights = new Map<string, number>();
    let total = 0;
    for (const n of top) {
      // Similarity can be negative for opposite poses; clamp the vote weight.
      const w = Math.pow(Math.max(0, n.sim), this.weightPow);
      weights.set(n.label, (weights.get(n.label) ?? 0) + w);
      total += w;
    }
    if (total <= 0) return null;

    let bestLabel = '';
    let bestKind: Prediction['kind'] = 'letter';
    let best = -1;
    let second = -1;
    for (const [label, w] of weights) {
      if (w > best) {
        second = best;
        best = w;
        bestLabel = label;
        bestKind = top.find((t) => t.label === label)?.kind ?? 'letter';
      } else if (w > second) {
        second = w;
      }
    }
    if (second < 0) second = 0;
    // Best-match similarity of the winning label: `scored` is sorted by
    // similarity descending, so the first entry with the winning label
    // is its closest sample. This is the size-fair closeness measure
    // outranks() compares across galleries.
    const similarity = scored.find((s) => s.label === bestLabel)?.sim ?? 0;
    return {
      label: bestLabel,
      confidence: best / total,
      margin: (best - second) / total,
      kind: bestKind,
      similarity,
    };
  }
}

/**
 * Should `candidate` (from one gallery) override `incumbent` (from
 * another)? The comparison must NOT use `confidence`: that is a kNN
 * vote share, and a small gallery saturates it — a custom sign taught
 * from 3 samples scores confidence 1.00 whenever its own samples fill
 * the top-k, so it used to beat a built-in the hand was actually
 * closer to. Best-match `similarity` measures closeness to the winning
 * class itself and is comparable across gallery sizes. Falls back to
 * confidence only when a prediction carries no similarity (motion
 * predictions never compete in this comparison today).
 */
export function outranks(candidate: Prediction, incumbent: Prediction): boolean {
  const c = candidate.similarity ?? candidate.confidence;
  const i = incumbent.similarity ?? incumbent.confidence;
  return c > i;
}
