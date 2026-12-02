// AXIS CALIBRATION — which mapping takes WLASL holistic hand landmarks
// (extracted in a metric camera space by a third-party pipeline) into
// the app's model space? Method, same as the letter pass: let real data
// decide. Anchor signs whose handshape IS a fingerspelling letter
// (WATER=W, TOILET=T, CALL=Y, FAMILY=F, NAME=H, NEED=X, SORRY=A,
// YES=S, MOTHER/FATHER/PLEASE/THANK YOU=flat B-family) are run through
// the production LETTER classifier (built from real ASLNow means)
// under all 8 sign-flip mappings. The shipped production transform
// toModelLandmarks is, up to translation, [-1,-1,-1].
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStaticGallery } from '../../src/data/gallery';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { normalize } from '../../src/lib/vision/normalize';
import { applyFlip, loadInstances, primaryHand, type Flip } from './common';

const ANCHORS: Record<string, string[]> = {
  water: ['W'],
  toilet: ['T'],
  call: ['Y'],
  family: ['F'],
  name: ['H'],
  need: ['X'],
  sorry: ['A'],
  yes: ['S', 'A'], // fist family
  mother: ['B'],
  father: ['B'],
  please: ['B'],
  'thank you': ['B'],
  food: ['O'],
};

const FLIPS: Flip[] = [
  [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
  [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1],
];

describe('WLASL axis calibration against real letter anchors', () => {
  it('scores all 8 flips', () => {
    const letters = buildStaticGallery().filter((s) => s.kind === 'letter');
    const clf = new KnnClassifier(letters.map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const })));
    const instances = loadInstances().filter((i) => i.gloss in ANCHORS);
    const results: Record<string, { hits: number; n: number; perAnchor: Record<string, { hits: number; n: number; topPred: Record<string, number> }> }> = {};
    for (const flip of FLIPS) {
      const key = flip.join(',');
      const agg = { hits: 0, n: 0, perAnchor: {} as Record<string, { hits: number; n: number; topPred: Record<string, number> }> };
      for (const inst of instances) {
        const hand = primaryHand(inst);
        const expected = ANCHORS[inst.gloss]!;
        const pa = (agg.perAnchor[inst.gloss] ??= { hits: 0, n: 0, topPred: {} });
        for (const frame of hand.frames) {
          if (!frame) continue;
          const vec = normalize(applyFlip(frame, flip), hand.handedness);
          const pred = clf.predict(vec);
          agg.n++; pa.n++;
          if (pred) pa.topPred[pred.label] = (pa.topPred[pred.label] ?? 0) + 1;
          if (pred && expected.includes(pred.label)) { agg.hits++; pa.hits++; }
        }
      }
      results[key] = agg;
      console.log(`flip [${key}] anchor top-1: ${((100 * agg.hits) / agg.n).toFixed(1)}% (${agg.hits}/${agg.n})`);
    }
    const shipped = results['-1,-1,-1']!;
    console.log('--- shipped flip per-anchor ---');
    for (const [g, pa] of Object.entries(shipped.perAnchor)) {
      const top = Object.entries(pa.topPred).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l, c]) => `${l}:${c}`).join(' ');
      console.log(`${g}: ${((100 * pa.hits) / pa.n).toFixed(1)}%  top=[${top}]`);
    }
    writeFileSync(new URL('../../../echohands-realdata-words/calibration.json', import.meta.url), JSON.stringify(results, null, 1));
    expect(shipped.n).toBeGreaterThan(1000);
  });
});
