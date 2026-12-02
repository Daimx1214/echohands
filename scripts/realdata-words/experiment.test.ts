// ORACLE EXPERIMENT — what is achievable on held-out word data if the
// gallery is built from REAL FRAMES of the derivation half directly
// (no mean-collapse, no augmentation)? This upper-bounds the
// mean-based gallery and tells us whether the fix is richer prototypes
// or whether the features/data themselves are the ceiling.
import { describe, expect, it } from 'vitest';
import signsData from '../../src/data/signs.json';
import { gate } from '../../src/lib/classify/gate';
import { DtwClassifier } from '../../src/lib/classify/motion-dtw';
import { TokenSmoother } from '../../src/lib/classify/smoothing';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { motionVector, normalize, palmScale } from '../../src/lib/vision/normalize';
import type { Landmark } from '../../src/lib/vision/types';
import { appLabel, loadInstances, primaryHand, SHIPPED_FLIP, applyFlip, type WordInstance } from './common';

const KIND = new Map((signsData as Array<{ gloss: string; kind: string }>).map((s) => [s.gloss, s.kind]));

function splitParity(instances: WordInstance[]): { even: WordInstance[]; odd: WordInstance[] } {
  const byGloss = new Map<string, WordInstance[]>();
  for (const inst of instances) {
    const arr = byGloss.get(inst.gloss) ?? [];
    arr.push(inst);
    byGloss.set(inst.gloss, arr);
  }
  const even: WordInstance[] = [];
  const odd: WordInstance[] = [];
  for (const arr of byGloss.values()) arr.forEach((inst, i) => (i % 2 === 0 ? even : odd).push(inst));
  return { even, odd };
}

describe('oracle: raw real frames as the gallery', () => {
  it('static oracle', () => {
    const { even, odd } = splitParity(loadInstances().filter((i) => KIND.get(appLabel(i.gloss)) === 'static'));
    const samples: Array<{ label: string; vector: Float32Array; kind: 'word' }> = [];
    for (const inst of even) {
      const hand = primaryHand(inst);
      hand.frames.forEach((f, i) => {
        if (f && i % 2 === 0) samples.push({ label: appLabel(inst.gloss), vector: normalize(applyFlip(f, SHIPPED_FLIP), hand.handedness), kind: 'word' });
      });
    }
    const clf = new KnnClassifier(samples);
    let n = 0, top1 = 0, gc = 0, gw = 0;
    let ic = 0, iw = 0, ino = 0;
    const perGloss = new Map<string, { n: number; top1: number }>();
    for (const inst of odd) {
      const label = appLabel(inst.gloss);
      const hand = primaryHand(inst);
      const smoother = new TokenSmoother();
      let committed: string | null = null;
      hand.frames.forEach((f, i) => {
        if (!f) { smoother.push(null, i * 33); return; }
        n++;
        const pg = perGloss.get(label) ?? { n: 0, top1: 0 };
        pg.n++;
        const pred = clf.predict(normalize(applyFlip(f, SHIPPED_FLIP), hand.handedness));
        if (pred?.label === label) { top1++; pg.top1++; }
        perGloss.set(label, pg);
        const g = gate(pred);
        if (!g) { /* abstain */ } else if (g.label === label) gc++; else gw++;
        const ev = smoother.push(g?.label ?? null, i * 33);
        if (ev.committed && !committed) committed = ev.committed;
      });
      if (committed === label) ic++; else if (committed) iw++; else ino++;
    }
    console.log(`ORACLE static: frames ${n} top1 ${(100 * top1 / n).toFixed(1)}% gated-correct ${(100 * gc / n).toFixed(1)}% gated-wrong ${(100 * gw / n).toFixed(1)}% | smoother correct ${ic} wrong ${iw} none ${ino}`);
    for (const [g, r] of [...perGloss.entries()].sort()) console.log(`  ${g.padEnd(10)} ${(100 * r.top1 / r.n).toFixed(0)}% (${r.n})`);
    expect(n).toBeGreaterThan(1000);
  });

  it('motion oracle (raw real sequences, no augmentation)', () => {
    const { even, odd } = splitParity(loadInstances().filter((i) => KIND.get(appLabel(i.gloss)) === 'motion'));
    const templates: Array<{ label: string; kind: 'word'; seq: Float32Array[] }> = [];
    const toSeq = (inst: WordInstance): Float32Array[] | null => {
      const hand = primaryHand(inst);
      const valid = hand.frames.filter((f): f is Landmark[] => !!f).map((f) => applyFlip(f, SHIPPED_FLIP));
      if (valid.length < 16) return null;
      const origin = valid[0]![0]!;
      const scale = palmScale(valid[0]!);
      return valid.map((lm) => motionVector(lm, hand.handedness, origin, scale));
    };
    for (const inst of even) {
      const seq = toSeq(inst);
      if (seq) templates.push({ label: appLabel(inst.gloss), kind: 'word', seq });
    }
    const clf = new DtwClassifier(templates);
    let n = 0, top1 = 0, gc = 0, gw = 0;
    const perGloss = new Map<string, { n: number; top1: number; conf: Record<string, number> }>();
    for (const inst of odd) {
      const label = appLabel(inst.gloss);
      const seq = toSeq(inst);
      if (!seq) continue;
      n++;
      const pg = perGloss.get(label) ?? { n: 0, top1: 0, conf: {} };
      pg.n++;
      const pred = clf.predict(seq);
      if (pred?.label === label) { top1++; pg.top1++; }
      const g = gate(pred);
      if (!g) { /* abstain */ } else if (g.label === label) gc++; else { gw++; pg.conf[g.label] = (pg.conf[g.label] ?? 0) + 1; }
      perGloss.set(label, pg);
    }
    console.log(`ORACLE motion: instances ${n} top1 ${(100 * top1 / n).toFixed(1)}% gated-correct ${gc} wrong ${gw} abstain ${n - gc - gw}`);
    for (const [g, r] of [...perGloss.entries()].sort()) {
      const conf = Object.entries(r.conf).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l, c]) => `${l}:${c}`).join(' ');
      console.log(`  ${g.padEnd(10)} top1 ${(100 * r.top1 / r.n).toFixed(0)}% (${r.n}) conf ${conf}`);
    }
    expect(n).toBeGreaterThan(30);
  });
});
