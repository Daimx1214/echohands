// DERIVE WORD MEANS + MOTION TEMPLATES from real WLASL data.
// Not part of the shipped suite. Run:
//   npx vitest run --config vitest.realdata-words.config.ts scripts/realdata-words/derive-words.test.ts
// Env: SUBSET=even|all (per-gloss instance parity; 'even' = derivation
// half for the held-out protocol, 'all' = shipping derivation),
//      FRAME_MODE=all|mid|hold (which frames of each instance feed the
//      static means: all valid / middle 50% / lowest-wrist-speed tercile).
//
// Static means follow the letter recipe exactly (see
// scripts/realdata/derive-means.test.ts): landmarks -> app model space
// (shipped flip) -> wrist origin -> mirror if Left (the ANATOMICAL hand
// label, which is what MediaPipe reports in production; per-frame
// chirality inference would flip on palm-in signs) -> palm scale 1 ->
// the same ±30°-clamped in-plane alignment normalize() applies.
// Motion templates are production motionVector() sequences resampled
// to 32 frames, stored verbatim (up to 6 per gloss).
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import signsData from '../../src/data/signs.json';
import { WORD_POSES } from '../../src/lib/avatar/poses';
import { poseToLandmarks } from '../../src/lib/vision/handModel';
import { motionVector, palmScale, resampleSequence } from '../../src/lib/vision/normalize';
import type { Landmark } from '../../src/lib/vision/types';
import { appLabel, loadInstances, primaryHand, SHIPPED_FLIP, applyFlip, type WordInstance } from './common';

const SUBSET = process.env.SUBSET ?? 'all';
const FRAME_MODE = process.env.FRAME_MODE ?? 'all';
/** Temporal prototypes per gloss: the instance's 64 frames are split
 *  into PHASES contiguous buckets (extraction resampled every instance
 *  to 64 frames, so frame index ~ performance phase) and a mean is
 *  derived per bucket. A single mean collapses approach/contact/retreat
 *  into a blur no real frame matches; phase prototypes keep them apart. */
const PHASES = Number(process.env.PHASES ?? '1');
const KIND = new Map((signsData as Array<{ gloss: string; kind: string }>).map((s) => [s.gloss, s.kind]));

function canonicalize(modelLm: Landmark[], handedness: 'Left' | 'Right'): Landmark[] {
  const w = modelLm[0]!;
  let pts = modelLm.map((p) => ({
    x: (p.x - w.x) * (handedness === 'Left' ? -1 : 1),
    y: p.y - w.y,
    z: p.z - w.z,
  }));
  const s = palmScale(pts) || 1;
  pts = pts.map((p) => ({ x: p.x / s, y: p.y / s, z: p.z / s }));
  const v = pts[9]!;
  const maxA = (30 * Math.PI) / 180;
  const ang = Math.max(-maxA, Math.min(maxA, Math.atan2(v.x, v.y)));
  const c = Math.cos(ang);
  const sn = Math.sin(ang);
  return pts.map((p) => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c, z: p.z }));
}

function selectFrames(frames: Array<Landmark[] | null>): Array<{ lm: Landmark[]; idx: number }> {
  const valid = frames.map((f, idx) => (f ? { lm: f, idx } : null)).filter((v): v is { lm: Landmark[]; idx: number } => !!v);
  if (FRAME_MODE === 'all' || valid.length < 8) return valid;
  if (FRAME_MODE === 'mid') {
    const a = Math.floor(valid.length * 0.25);
    const b = Math.ceil(valid.length * 0.75);
    return valid.slice(a, b);
  }
  // 'hold': lowest wrist-speed tercile (the held/contact phase).
  const speeds = valid.map((v, i) => {
    if (i === 0) return 0;
    const p = valid[i - 1]!.lm[0]!;
    const w = v.lm[0]!;
    return Math.hypot(w.x - p.x, w.y - p.y, w.z - p.z);
  });
  const order = valid.map((_, i) => i).sort((a, b) => speeds[a]! - speeds[b]!);
  const keep = new Set(order.slice(0, Math.max(8, Math.floor(valid.length / 3))));
  return valid.filter((_, i) => keep.has(i));
}

function meanStd(canon: Landmark[][]): { n: number; mean: number[][]; std: number[][] } {
  const mean: number[][] = [];
  const std: number[][] = [];
  for (let i = 0; i < 21; i++) {
    const m = [0, 1, 2].map((ax) => canon.reduce((a, c) => a + c[i]![['x', 'y', 'z'][ax] as 'x'], 0) / canon.length);
    const sd = [0, 1, 2].map((ax) => {
      const k = ['x', 'y', 'z'][ax] as 'x';
      return Math.sqrt(canon.reduce((a, c) => a + (c[i]![k] - m[ax]!) ** 2, 0) / canon.length);
    });
    mean.push(m.map((v) => Math.round(v * 10000) / 10000));
    std.push(sd.map((v) => Math.round(v * 10000) / 10000));
  }
  return { n: canon.length, mean, std };
}

function fingerProfile(canon: Landmark[][]): number[] {
  // Mean fingertip-to-wrist distance per finger (palm units): thumb,
  // index, middle, ring, pinky. ~>1.15 extended, ~<0.85 curled.
  const tips = [4, 8, 12, 16, 20];
  return tips.map((t) => canon.reduce((acc, c) => acc + Math.hypot(c[t]!.x, c[t]!.y, c[t]!.z), 0) / canon.length);
}

describe('derive word means + motion templates from real WLASL data', () => {
  it('writes src/data/word-means.json and src/data/word-templates.json', () => {
    const instances = loadInstances();
    const byGloss = new Map<string, WordInstance[]>();
    for (const inst of instances) {
      const label = appLabel(inst.gloss);
      const arr = byGloss.get(label) ?? [];
      arr.push(inst);
      byGloss.set(label, arr);
    }
    const means: Record<string, { instances: number; phases: Array<{ n: number; mean: number[][]; std: number[][] }> }> = {};
    const templates: Record<string, { n: number; templates: number[][][] }> = {};
    for (const [label, arr] of [...byGloss.entries()].sort()) {
      const chosen = SUBSET === 'even' ? arr.filter((_, i) => i % 2 === 0) : arr;
      if (KIND.get(label) === 'static') {
        const byPhase: Landmark[][][] = Array.from({ length: PHASES }, () => []);
        const canonAll: Landmark[][] = [];
        for (const inst of chosen) {
          const hand = primaryHand(inst);
          for (const { lm, idx } of selectFrames(hand.frames)) {
            const c = canonicalize(applyFlip(lm, SHIPPED_FLIP), hand.handedness);
            canonAll.push(c);
            byPhase[Math.min(PHASES - 1, Math.floor((idx * PHASES) / 64))]!.push(c);
          }
        }
        const phases = byPhase.filter((b) => b.length > 0).map((b) => meanStd(b));
        means[label] = { instances: chosen.length, phases };
        const canon = canonAll;
        // Diagnostic: real vs authored finger-extension profile.
        const id = label.toLowerCase().replace(/ /g, '_');
        const authored = canonicalize(poseToLandmarks(WORD_POSES[id]!), 'Right');
        console.log(`${label.padEnd(10)} frames ${canon.length} | real fingers [${fingerProfile(canon).map((v) => v.toFixed(2)).join(' ')}] authored [${fingerProfile([authored]).map((v) => v.toFixed(2)).join(' ')}]`);
      } else {
        const seqs: number[][][] = [];
        for (const inst of chosen.slice(0, 6)) {
          const hand = primaryHand(inst);
          const valid = hand.frames.filter((f): f is Landmark[] => !!f).map((f) => applyFlip(f, SHIPPED_FLIP));
          if (valid.length < 16) continue;
          const origin = valid[0]![0]!;
          const scale = palmScale(valid[0]!);
          const seq = valid.map((lm) => motionVector(lm, hand.handedness, origin, scale));
          seqs.push(resampleSequence(seq, 32).map((f) => [...f].map((v) => Math.round(v * 10000) / 10000)));
        }
        templates[label] = { n: chosen.length, templates: seqs };
        console.log(`${label.padEnd(10)} motion templates ${seqs.length} from ${chosen.length} instances`);
      }
    }
    writeFileSync(new URL('../../src/data/word-means.json', import.meta.url), JSON.stringify(means));
    writeFileSync(new URL('../../src/data/word-templates.json', import.meta.url), JSON.stringify(templates));
    console.log(`SUBSET=${SUBSET} FRAME_MODE=${FRAME_MODE} PHASES=${PHASES}: ${Object.keys(means).length} static means, ${Object.keys(templates).length} motion template sets`);
    // 18 of 19 static glosses have WLASL coverage; HOW MUCH is not a
    // WLASL gloss at all, so it keeps its authored pose (documented gap).
    expect(Object.keys(means).length).toBe(18);
    expect(means['HOW MUCH']).toBeUndefined();
    expect(Object.keys(templates).length).toBe(11);
  });
});
