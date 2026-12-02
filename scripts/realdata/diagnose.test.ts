// DIAGNOSTIC — not part of the shipped suite.
// Run: npx vitest run --config vitest.realdata.config.ts scripts/realdata/diagnose.test.ts
//
// The BEFORE harness showed every transform combination scoring badly
// against the authored gallery. That convicts "something" but not what:
// orientation, features, or the authored poses themselves. This file
// isolates the variables:
//
// 1. Split-half nearest-centroid on REAL data only (per letter: centroid
//    from half the samples, classify the other half, both directions).
//    If real hands are separable with the app's own features under a
//    given transform, the features + that transform are fine and the
//    authored gallery is the problem.
// 2. Authored-vs-real centroid distance per letter under the shipped
//    transform: how far each authored pose sits from the real mean of
//    its own letter, and which authored letter the real mean is
//    actually closest to.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStaticGallery } from '../../src/data/gallery';
import { cosineSimilarity } from '../../src/lib/classify/static-knn';
import { normalize } from '../../src/lib/vision/normalize';
import type { Landmark } from '../../src/lib/vision/types';

interface Sample {
  label: string;
  lm: Landmark[];
}

const DATA_URL = new URL('../../../echohands-realdata/samples.json', import.meta.url);

function inferHandedness(lm: Landmark[]): 'Left' | 'Right' {
  const w = lm[0]!;
  const cz = (lm[5]!.x - w.x) * (lm[17]!.y - w.y) - (lm[5]!.y - w.y) * (lm[17]!.x - w.x);
  return cz > 0 ? 'Right' : 'Left';
}

function makeTransform(flipX: boolean, flipY: boolean) {
  return (lm: Landmark[]): Landmark[] =>
    lm.map((p) => ({ x: flipX ? 1 - p.x : p.x, y: flipY ? 1 - p.y : p.y, z: -p.z }));
}

function centroid(vecs: Float32Array[]): Float32Array {
  const out = new Float32Array(vecs[0]!.length);
  for (const v of vecs) for (let i = 0; i < out.length; i++) out[i] += v[i]!;
  for (let i = 0; i < out.length; i++) out[i] /= vecs.length;
  return out;
}

describe('diagnostics', () => {
  it('isolates orientation vs features vs authored poses', () => {
    const all = JSON.parse(readFileSync(DATA_URL, 'utf8')) as Sample[];
    const statik = all.filter((s) => s.label !== 'J' && s.label !== 'Z');
    const letters = [...new Set(statik.map((s) => s.label))].sort();

    // ---- 1. split-half real-vs-real nearest centroid, per flip combo ----
    for (const fx of [true, false]) {
      for (const fy of [true, false]) {
        const t = makeTransform(fx, fy);
        const feats = statik.map((s) => normalize(t(s.lm), inferHandedness(s.lm)));
        let correct = 0;
        let total = 0;
        for (const dir of [0, 1]) {
          const cents = new Map<string, Float32Array>();
          for (const L of letters) {
            const idx = statik
              .map((s, i) => (s.label === L && i % 2 === dir ? i : -1))
              .filter((i) => i >= 0);
            cents.set(L, centroid(idx.map((i) => feats[i]!)));
          }
          statik.forEach((s, i) => {
            if (i % 2 !== 1 - dir) return;
            total++;
            let best = '';
            let bestSim = -Infinity;
            for (const L of letters) {
              const sim = cosineSimilarity(feats[i]!, cents.get(L)!);
              if (sim > bestSim) {
                bestSim = sim;
                best = L;
              }
            }
            if (best === s.label) correct++;
          });
        }
        console.log(
          `split-half real-vs-real centroid: flipX=${fx} flipY=${fy} -> ${((100 * correct) / total).toFixed(1)}% (${correct}/${total})`,
        );
      }
    }

    // ---- 2. authored centroids vs real centroids (shipped transform) ----
    const t = makeTransform(true, true);
    const gallery = buildStaticGallery().filter((s) => s.kind === 'letter');
    const authoredCents = new Map<string, Float32Array>();
    for (const L of letters) {
      authoredCents.set(L, centroid(gallery.filter((s) => s.label === L).map((s) => s.vector)));
    }
    console.log('\nletter | cos(realMean, authored SAME) | closest authored | cos');
    const rows: Array<{ L: string; same: number; closest: string; closestSim: number }> = [];
    for (const L of letters) {
      const realCent = centroid(
        statik.filter((s) => s.label === L).map((s) => normalize(t(s.lm), inferHandedness(s.lm))),
      );
      const same = cosineSimilarity(realCent, authoredCents.get(L)!);
      let closest = '';
      let closestSim = -Infinity;
      for (const M of letters) {
        const sim = cosineSimilarity(realCent, authoredCents.get(M)!);
        if (sim > closestSim) {
          closestSim = sim;
          closest = M;
        }
      }
      rows.push({ L, same, closest, closestSim });
      console.log(
        `  ${L}   | ${same.toFixed(3)} | ${closest}${closest === L ? ' (self)' : ' <-- MISMATCH'} | ${closestSim.toFixed(3)}`,
      );
    }
    const mismatches = rows.filter((r) => r.closest !== r.L);
    console.log(
      `authored pose is the closest match for its own letter in ${rows.length - mismatches.length}/${rows.length} letters`,
    );
    expect(rows.length).toBe(letters.length);
  });
});
