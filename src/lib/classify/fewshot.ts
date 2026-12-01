// Few-shot learning for teach-your-own-sign — spec 7.3: user samples join
// the same kNN gallery instantly (no retraining), stored only on-device.
// Also provides the conflict check used by Teach mode (spec 5.3): warn when
// a new sign is very close to an existing one (mean similarity > 0.9).
import type { Gallery } from '../vision/types';
import { KnnClassifier, cosineSimilarity, type KnnSample } from './static-knn';
import {
  deleteCustomSign,
  loadCustomSigns,
  saveCustomSign,
  type StoredSign,
} from '../storage/db';

export class UserSignGallery implements Gallery {
  private signs = new Map<string, Float32Array[]>();

  async init(): Promise<void> {
    const stored = await loadCustomSigns();
    this.signs.clear();
    for (const s of stored) {
      this.signs.set(
        s.label,
        s.samples.map((v) => new Float32Array(v)),
      );
    }
  }

  async add(label: string, samples: Float32Array[]): Promise<void> {
    const existing = this.signs.get(label) ?? [];
    const merged = [...existing, ...samples];
    this.signs.set(label, merged);
    const record: StoredSign = {
      label,
      samples: merged.map((v) => Array.from(v)),
      createdAt: Date.now(),
    };
    await saveCustomSign(record);
  }

  async remove(label: string): Promise<void> {
    this.signs.delete(label);
    await deleteCustomSign(label);
  }

  list(): { label: string; count: number }[] {
    return [...this.signs.entries()].map(([label, samples]) => ({
      label,
      count: samples.length,
    }));
  }

  samplesOf(label: string): Float32Array[] {
    return this.signs.get(label) ?? [];
  }

  /** A kNN classifier over everything the user has taught so far. */
  classifier(): KnnClassifier {
    const samples: KnnSample[] = [];
    for (const [label, vecs] of this.signs) {
      for (const vector of vecs) samples.push({ label, vector, kind: 'custom' });
    }
    return new KnnClassifier(samples);
  }
}

/**
 * Mean cosine similarity between a candidate sample set and a reference set.
 * Used for the Teach conflict warning and its label-specific threshold
 * (spec 7.3: threshold = 1.3 x intra-class spread).
 */
export function meanSimilarity(a: Float32Array[], b: Float32Array[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  let sum = 0;
  let n = 0;
  for (const x of a) {
    for (const y of b) {
      sum += cosineSimilarity(x, y);
      n++;
    }
  }
  return n === 0 ? 0 : sum / n;
}

/** Average pairwise similarity inside one sample set (its spread proxy). */
export function intraClassSpread(samples: Float32Array[]): number {
  if (samples.length < 2) return 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + 1; j < samples.length; j++) {
      sum += 1 - cosineSimilarity(samples[i]!, samples[j]!);
      n++;
    }
  }
  return n === 0 ? 0 : sum / n;
}
