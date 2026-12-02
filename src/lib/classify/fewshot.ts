// Few-shot learning for teach-your-own-sign — spec 7.3: user samples join
// the same kNN gallery instantly (no retraining), stored only on-device.
// Also provides the conflict check used by Teach mode (spec 5.3): warn when
// a new sign is as close to an existing one as that sign's own samples are
// to each other (see signConflict — the threshold is 1.3x the existing
// sign's intra-class spread, never an absolute similarity line).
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

  /**
   * Adds samples in memory and persists them. Returns saveCustomSign's
   * result: false means the sign lives only until the page closes, and
   * the caller MUST tell the user it was not saved on this device
   * (an earlier version ignored the false and announced success).
   */
  async add(label: string, samples: Float32Array[]): Promise<boolean> {
    const existing = this.signs.get(label) ?? [];
    const merged = [...existing, ...samples];
    this.signs.set(label, merged);
    const record: StoredSign = {
      label,
      samples: merged.map((v) => Array.from(v)),
      createdAt: Date.now(),
    };
    return saveCustomSign(record);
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

/**
 * Teach conflict test (spec 7.3): a candidate sign conflicts with a
 * reference sign when the mean distance between the two sample sets is
 * within 1.3x the reference set's OWN intra-class spread — i.e. the
 * candidate is as close to the reference as the reference's own samples
 * are to each other. The threshold is calibrated per class because an
 * absolute line (the old mean-similarity > 0.9) misfires both ways
 * against the synthetic starter gallery: its classes are extremely tight
 * (spread ~0.002-0.005), so cross-set distances for the SAME sign land
 * ~0.001-0.003 while genuinely different signs land ~0.15 — the spread
 * rule separates those by orders of magnitude, the absolute rule cannot.
 * A reference with fewer than 2 samples has no measurable spread, so no
 * conflict can be claimed for it.
 */
export function signConflict(
  candidate: Float32Array[],
  reference: Float32Array[],
): boolean {
  if (candidate.length === 0 || reference.length < 2) return false;
  const spread = intraClassSpread(reference);
  if (spread <= 0) return false;
  return 1 - meanSimilarity(candidate, reference) < 1.3 * spread;
}

/** Serialise a gallery's signs in the backup format Teach/Settings export. */
export function signsToJson(gallery: UserSignGallery): string {
  const data = gallery.list().map(({ label }) => ({
    label,
    kind: 'custom',
    samples: gallery.samplesOf(label).map((v) => Array.from(v)),
  }));
  return JSON.stringify(data, null, 2);
}

/** Download the user's taught signs as a JSON backup file. */
export function downloadSignsBackup(gallery: UserSignGallery): void {
  const blob = new Blob([signsToJson(gallery)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'echohands-my-signs.json';
  a.click();
  URL.revokeObjectURL(url);
}
