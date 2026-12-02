// GATE DUMP — records (confidence, margin, correct) for every held-out
// prediction so word-specific gate thresholds can be chosen from data
// (scripts/realdata-words/ only; not shipped). Static predictions come
// from the CURRENT shipped gallery (buildStaticGallery); motion from
// the current shipped motion gallery. EVAL is always the odd instances.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import signsData from '../../src/data/signs.json';
import { buildMotionGallery, buildStaticGallery } from '../../src/data/gallery';
import { DtwClassifier } from '../../src/lib/classify/motion-dtw';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { motionVector, normalize, palmScale } from '../../src/lib/vision/normalize';
import type { Landmark } from '../../src/lib/vision/types';
import { appLabel, loadInstances, primaryHand, SHIPPED_FLIP, applyFlip, type WordInstance } from './common';

const KIND = new Map((signsData as Array<{ gloss: string; kind: string }>).map((s) => [s.gloss, s.kind]));

function oddOnly(instances: WordInstance[]): WordInstance[] {
  const byGloss = new Map<string, WordInstance[]>();
  for (const inst of instances) {
    const arr = byGloss.get(inst.gloss) ?? [];
    arr.push(inst);
    byGloss.set(inst.gloss, arr);
  }
  return [...byGloss.values()].flatMap((arr) => arr.filter((_, i) => i % 2 === 1));
}

describe('gate dump', () => {
  it('dumps static + motion prediction quality', () => {
    const statics = oddOnly(loadInstances().filter((i) => KIND.get(appLabel(i.gloss)) === 'static'));
    const wordClf = new KnnClassifier(buildStaticGallery().filter((s) => s.kind === 'word').map((s) => ({ label: s.label, vector: s.vector, kind: 'word' as const })));
    const sRows: Array<{ conf: number; margin: number; correct: boolean; gloss: string }> = [];
    for (const inst of statics) {
      const hand = primaryHand(inst);
      for (const f of hand.frames) {
        if (!f) continue;
        const pred = wordClf.predict(normalize(applyFlip(f, SHIPPED_FLIP), hand.handedness));
        if (pred) sRows.push({ conf: pred.confidence, margin: pred.margin, correct: pred.label === appLabel(inst.gloss), gloss: appLabel(inst.gloss) });
      }
    }
    const motions = oddOnly(loadInstances().filter((i) => KIND.get(appLabel(i.gloss)) === 'motion'));
    const dtw = new DtwClassifier(buildMotionGallery().map((s) => ({ label: s.label, kind: s.kind, seq: s.seq })));
    const mRows: Array<{ conf: number; margin: number; correct: boolean; gloss: string }> = [];
    for (const inst of motions) {
      const hand = primaryHand(inst);
      const valid = hand.frames.filter((f): f is Landmark[] => !!f).map((f) => applyFlip(f, SHIPPED_FLIP));
      if (valid.length < 16) continue;
      const origin = valid[0]![0]!;
      const scale = palmScale(valid[0]!);
      const seq = valid.map((lm) => motionVector(lm, hand.handedness, origin, scale));
      const pred = dtw.predict(seq);
      if (pred) mRows.push({ conf: pred.confidence, margin: pred.margin, correct: pred.label === appLabel(inst.gloss), gloss: appLabel(inst.gloss) });
    }
    writeFileSync(new URL('../../../echohands-realdata-words/gatedump.json', import.meta.url), JSON.stringify({ statics: sRows, motions: mRows }));
    console.log(`dumped ${sRows.length} static, ${mRows.length} motion predictions`);
    expect(sRows.length).toBeGreaterThan(1000);
  });
});
