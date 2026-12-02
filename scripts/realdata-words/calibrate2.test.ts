// AXIS CALIBRATION round 2 — sign flips alone found no winner, so sweep
// axis PERMUTATIONS x flips (48 combos), scored two ways:
//  (1) letter anchors through the production letter classifier;
//  (2) real-vs-real: leave-one-instance-out kNN among the anchor frames
//      themselves (measures whether the data is self-consistent in app
//      feature space under the mapping, independent of any gallery).
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStaticGallery } from '../../src/data/gallery';
import { KnnClassifier, cosineSimilarity } from '../../src/lib/classify/static-knn';
import { normalize } from '../../src/lib/vision/normalize';
import type { Landmark } from '../../src/lib/vision/types';
import { loadInstances, primaryHand } from './common';

const ANCHORS: Record<string, string[]> = {
  water: ['W'], toilet: ['T'], call: ['Y'], family: ['F'], name: ['H'],
  need: ['X'], sorry: ['A'], yes: ['S', 'A'], mother: ['B'], father: ['B'],
  please: ['B'], 'thank you': ['B'], food: ['O'],
};

type Perm = [number, number, number];
const PERMS: Perm[] = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
const SIGNS: Array<[number, number, number]> = [
  [1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],[-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1],
];

function xform(lm: Landmark[], perm: Perm, sgn: [number, number, number]): Landmark[] {
  return lm.map((p) => {
    const c = [p.x, p.y, p.z];
    return { x: sgn[0] * c[perm[0]]!, y: sgn[1] * c[perm[1]]!, z: sgn[2] * c[perm[2]]! };
  });
}

describe('WLASL calibration: permutations x flips', () => {
  it('sweeps 48 mappings', () => {
    const letters = buildStaticGallery().filter((s) => s.kind === 'letter');
    const clf = new KnnClassifier(letters.map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const })));
    const instances = loadInstances().filter((i) => i.gloss in ANCHORS);
    // Pre-extract primary-hand frames once.
    const frames: Array<{ gloss: string; inst: number; handedness: 'Left' | 'Right'; lm: Landmark[] }> = [];
    instances.forEach((inst, ii) => {
      const hand = primaryHand(inst);
      for (const f of hand.frames) if (f) frames.push({ gloss: inst.gloss, inst: ii, handedness: hand.handedness, lm: f });
    });
    console.log('anchor frames:', frames.length);
    const rows: Array<{ perm: Perm; sgn: [number, number, number]; letterAcc: number; realRealAcc: number }> = [];
    for (const perm of PERMS) {
      for (const sgn of SIGNS) {
        const vecs = frames.map((f) => normalize(xform(f.lm, perm, sgn), f.handedness));
        // (1) letter anchors
        let hits = 0;
        for (let i = 0; i < vecs.length; i++) {
          const pred = clf.predict(vecs[i]!);
          if (pred && ANCHORS[frames[i]!.gloss]!.includes(pred.label)) hits++;
        }
        // (2) real-vs-real LOO kNN (k=5, subsample gallery to every 3rd frame for speed)
        const galIdx = vecs.map((_, i) => i).filter((i) => i % 3 === 0);
        let rrHits = 0; let rrN = 0;
        for (let i = 0; i < vecs.length; i += 2) {
          const q = vecs[i]!;
          const scored = galIdx.filter((j) => frames[j]!.inst !== frames[i]!.inst)
            .map((j) => ({ gloss: frames[j]!.gloss, sim: cosineSimilarity(q, vecs[j]!) }))
            .sort((a, b) => b.sim - a.sim).slice(0, 5);
          const votes = new Map<string, number>();
          for (const s of scored) votes.set(s.gloss, (votes.get(s.gloss) ?? 0) + Math.max(0, s.sim));
          const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
          rrN++;
          if (best && best[0] === frames[i]!.gloss) rrHits++;
        }
        rows.push({ perm, sgn, letterAcc: hits / vecs.length, realRealAcc: rrHits / rrN });
      }
    }
    rows.sort((a, b) => b.realRealAcc - a.realRealAcc);
    for (const r of rows.slice(0, 10)) {
      console.log(`perm [${r.perm}] signs [${r.sgn}] letter ${(100 * r.letterAcc).toFixed(1)}% real-vs-real ${(100 * r.realRealAcc).toFixed(1)}%`);
    }
    console.log('--- shipped-equivalent (perm 0,1,2 signs -1,-1,-1) ---');
    const sh = rows.find((r) => r.perm.join() === '0,1,2' && r.sgn.join() === '-1,-1,-1')!;
    console.log(`letter ${(100 * sh.letterAcc).toFixed(1)}% real-vs-real ${(100 * sh.realRealAcc).toFixed(1)}%`);
    writeFileSync(new URL('../../../echohands-realdata-words/calibration2.json', import.meta.url), JSON.stringify(rows, null, 1));
    expect(frames.length).toBeGreaterThan(1000);
  });
});
