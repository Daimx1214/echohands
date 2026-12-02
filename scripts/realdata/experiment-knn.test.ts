// EXPERIMENT — distance-weighted kNN voting on the letter gallery.
// Not part of the shipped suite. Evaluates the odd (held-out) half of
// the ASLNow samples against the CURRENT src/data/letter-means.json
// gallery (derived from the even half) with vote weight
// max(0, sim)^pow for pow in {1, 2, 4, 8, 16}. pow=1 is production.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStaticGallery } from '../../src/data/gallery';
import { gate } from '../../src/lib/classify/gate';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { normalize } from '../../src/lib/vision/normalize';
import { toModelLandmarks } from '../../src/lib/vision/tracker';
import type { Landmark } from '../../src/lib/vision/types';

interface Sample {
  label: string;
  lm: Landmark[];
}

function inferHandedness(lm: Landmark[]): 'Left' | 'Right' {
  const w = lm[0]!;
  const cz = (lm[5]!.x - w.x) * (lm[17]!.y - w.y) - (lm[5]!.y - w.y) * (lm[17]!.x - w.x);
  return cz > 0 ? 'Right' : 'Left';
}

describe('kNN weight exponent experiment (letters, held-out odd half)', () => {
  it('sweeps weightPow', () => {
    const all = JSON.parse(
      readFileSync(new URL('../../../echohands-realdata/samples.json', import.meta.url), 'utf8'),
    ) as Sample[];
    const byLabel = new Map<string, Sample[]>();
    for (const s of all) {
      if (s.label === 'J' || s.label === 'Z') continue;
      const arr = byLabel.get(s.label) ?? [];
      arr.push(s);
      byLabel.set(s.label, arr);
    }
    const odd = [...byLabel.values()].flatMap((arr) => arr.filter((_, i) => i % 2 === 1));
    const letters = buildStaticGallery().filter((s) => s.kind === 'letter');
    const samples = letters.map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const }));
    const vecs = odd.map((s) => normalize(toModelLandmarks(s.lm), inferHandedness(s.lm)));
    for (const pow of [1, 2, 4, 8, 16]) {
      const clf = new KnnClassifier(samples, 5, pow);
      let top1 = 0;
      let gc = 0;
      let gw = 0;
      odd.forEach((s, i) => {
        const pred = clf.predict(vecs[i]!);
        if (pred && pred.label === s.label) top1++;
        const g = gate(pred);
        if (g) {
          if (g.label === s.label) gc++;
          else gw++;
        }
      });
      const n = odd.length;
      console.log(
        `pow=${pow}: top1 ${(100 * top1 / n).toFixed(1)}% gated-correct ${(100 * gc / n).toFixed(1)}% gated-wrong ${(100 * gw / n).toFixed(1)}% abstain ${(100 * (n - gc - gw) / n).toFixed(1)}%`,
      );
    }
    expect(odd.length).toBe(931);
  });
});
