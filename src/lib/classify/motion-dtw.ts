// Motion classifier — spec 7.3: band-limited DTW over 32-frame resampled
// sequences of motion vectors (normalized features + wrist trajectory).
import { resampleSequence } from '../vision/normalize';
import type { MotionClassifier, Prediction } from '../vision/types';

export interface DtwTemplate {
  label: string;
  kind: Prediction['kind'];
  seq: Float32Array[]; // resampled to SEQUENCE_LENGTH frames
}

export const SEQUENCE_LENGTH = 32;

function frameDistance(a: Float32Array, b: Float32Array): number {
  // Deliberate guard: vectors of different lengths are incomparable.
  // Every motion vector is FEATURE_LENGTH + 3 by construction (see
  // motionVector), so a length mismatch means corrupt input — returning
  // Infinity makes DTW treat the pairing as maximally distant instead of
  // silently comparing only the shared prefix and inventing a match.
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  const n = a.length;
  for (let i = 0; i < n; i++) {
    const d = a[i]! - b[i]!;
    // Motion vectors append the wrist trajectory at dims 68..70. It is only
    // 3 of 71 dims but it is what separates motion signs that share a hand
    // shape (HELLO vs PLEASE vs THANK YOU), so it carries extra weight.
    const w = i >= 68 ? WRIST_WEIGHT : 1;
    sum += w * d * d;
  }
  return Math.sqrt(sum);
}

const WRIST_WEIGHT = 16;

/** Band-limited (Sakoe-Chiba) DTW distance between two frame sequences. */
export function dtwDistance(
  a: Float32Array[],
  b: Float32Array[],
  band = 8,
): number {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return Number.POSITIVE_INFINITY;
  const INF = Number.POSITIVE_INFINITY;
  let prev = new Float64Array(m).fill(INF);
  let cur = new Float64Array(m).fill(INF);
  for (let i = 0; i < n; i++) {
    const jLo = Math.max(0, i - band);
    const jHi = Math.min(m - 1, i + band);
    for (let j = jLo; j <= jHi; j++) {
      const cost = frameDistance(a[i]!, b[j]!);
      if (i === 0 && j === 0) {
        cur[j] = cost;
      } else {
        const up = i > 0 ? prev[j]! : INF;
        const left = j > 0 ? cur[j - 1]! : INF;
        const diag = i > 0 && j > 0 ? prev[j - 1]! : INF;
        cur[j] = cost + Math.min(up, left, diag);
      }
    }
    [prev, cur] = [cur, prev];
    cur.fill(INF);
  }
  // Normalise by path length so distances are comparable across templates.
  return prev[m - 1]! / (n + m);
}

export interface RankedClass {
  label: string;
  kind: Prediction['kind'];
  /** Mean DTW distance to the class's 3 closest templates (lower = closer). */
  dist: number;
}

export class DtwClassifier implements MotionClassifier {
  private readonly templates: DtwTemplate[];
  private readonly band: number;
  // Memo of the last ranking, keyed by the caller's sequence reference:
  // predict() followed by distanceTo() on the same sequence (the Learn
  // scoring path) costs one ranking, not two. Callers always pass a
  // freshly built sequence, so the reference cannot go stale.
  private rankCache: { seq: Float32Array[]; ranked: RankedClass[] } | null = null;

  constructor(templates: DtwTemplate[], band = 8) {
    this.templates = templates.map((t) => ({
      ...t,
      seq: resampleSequence(t.seq, SEQUENCE_LENGTH),
    }));
    this.band = band;
  }

  get size(): number {
    return this.templates.length;
  }

  /** Per-class distances for a sequence, closest class first. */
  private ranked(seq: Float32Array[]): RankedClass[] {
    if (this.rankCache && this.rankCache.seq === seq) return this.rankCache.ranked;
    const input = resampleSequence(seq, SEQUENCE_LENGTH);
    // Per class: mean of the 3 closest templates (robust to one bad template).
    const perClass = new Map<string, { kind: Prediction['kind']; dists: number[] }>();
    for (const t of this.templates) {
      const d = dtwDistance(input, t.seq, this.band);
      const entry = perClass.get(t.label) ?? { kind: t.kind, dists: [] };
      entry.dists.push(d);
      perClass.set(t.label, entry);
    }
    const ranked = [...perClass.entries()]
      .map(([label, e]) => {
        const sorted = e.dists.sort((x, y) => x - y);
        const best3 = sorted.slice(0, 3);
        return {
          label,
          kind: e.kind,
          dist: best3.reduce((s, v) => s + v, 0) / best3.length,
        };
      })
      .sort((a, b) => a.dist - b.dist);
    this.rankCache = { seq, ranked };
    return ranked;
  }

  predict(seq: Float32Array[]): Prediction | null {
    if (this.templates.length === 0 || seq.length < 6) return null;
    const ranked = this.ranked(seq);

    const best = ranked[0];
    if (!best) return null;
    const second = ranked[1];
    if (!second) {
      return { label: best.label, confidence: 1, margin: 1, kind: best.kind };
    }
    const d1 = best.dist;
    const d2 = second.dist;
    return {
      label: best.label,
      confidence: d2 / (d1 + d2),
      margin: (d2 - d1) / Math.max(d2, 1e-9),
      kind: best.kind,
    };
  }

  /**
   * The DTW distance from a sequence to one class — the same number
   * predict() ranks by — or null when the class is unknown or the
   * sequence is too short to judge. Learn scoring uses this so a score
   * can reflect how close the match actually was, not just that the
   * class ranked first.
   */
  distanceTo(seq: Float32Array[], label: string): number | null {
    if (this.templates.length === 0 || seq.length < 6) return null;
    return this.ranked(seq).find((r) => r.label === label)?.dist ?? null;
  }
}
