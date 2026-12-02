// DERIVE FACE-RELATIVE LOCATION PROTOTYPES for static word signs.
// Not part of the shipped suite. Run:
//   npx vitest run --config vitest.realdata-words.config.ts scripts/realdata-words/derive-loc.test.ts
// Env: SUBSET=even|all (must match the subset the loaded word-means
//      were derived with), OUT=<path> (default: merges into
//      src/data/word-means.json in place).
//
// For every frame derive-words.test.ts used (FRAME_MODE=all, PHASES=3
// — the shipped configuration), compute the signing hand's wrist
// location relative to the face (handLocationFromPoints over the
// adapted/dataset space, face points from
// ~/workspace/echohands-realdata-words/face.json, extracted from the
// same holistic npy files as the hands) and merge per-phase
// locMean/locStd into word-means.json. The hand-pose fields are NOT
// touched — this script only adds location fields, so it can run on
// top of any existing derivation of the same subset.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import signsData from '../../src/data/signs.json';
import { handLocationFromPoints } from '../../src/lib/vision/location';
import type { Landmark } from '../../src/lib/vision/types';
import { appLabel, loadInstances, primaryHand, applyFlip, type WordInstance } from './common';

const SUBSET = process.env.SUBSET ?? 'all';
const PHASES = 3;
const MEANS_URL = new URL('../../src/data/word-means.json', import.meta.url);
const FACE_URL = new URL('../../../echohands-realdata-words/face.json', import.meta.url);
const OUT = process.env.OUT;
const KIND = new Map((signsData as Array<{ gloss: string; kind: string }>).map((s) => [s.gloss, s.kind]));

type FaceFrames = Record<string, Array<Array<[number, number, number]> | null>>;

describe('derive face-relative location prototypes', () => {
  it('merges locMean/locStd into word-means.json', () => {
    const means = JSON.parse(readFileSync(MEANS_URL, 'utf8')) as Record<
      string,
      { instances: number; phases: Array<{ n: number; locMean?: [number, number]; locStd?: [number, number] }> }
    >;
    const face = JSON.parse(readFileSync(FACE_URL, 'utf8')) as FaceFrames;
    const instances = loadInstances();
    const byGloss = new Map<string, WordInstance[]>();
    for (const inst of instances) {
      const label = appLabel(inst.gloss);
      const arr = byGloss.get(label) ?? [];
      arr.push(inst);
      byGloss.set(label, arr);
    }
    for (const [label, arr] of [...byGloss.entries()].sort()) {
      if (KIND.get(label) !== 'static') continue;
      const entry = means[label];
      if (!entry) continue;
      const chosen = SUBSET === 'even' ? arr.filter((_, i) => i % 2 === 0) : arr;
      const byPhase: Array<Array<[number, number]>> = Array.from({ length: PHASES }, () => []);
      let missing = 0;
      for (const inst of chosen) {
        const hand = primaryHand(inst);
        const faceFrames = face[`${inst.gloss}|${inst.videoId}`];
        hand.frames.forEach((frame, idx) => {
          if (!frame) return;
          const ff = faceFrames?.[idx];
          if (!ff) {
            missing++;
            return;
          }
          const adaptedHand = applyFlip(frame, [-1, -1, -1]);
          const [nose, fore, chin] = ff.map((p) => {
            const a = applyFlip([{ x: p[0], y: p[1], z: p[2] }], [-1, -1, -1])[0]!;
            return a as Landmark;
          }) as [Landmark, Landmark, Landmark];
          const loc = handLocationFromPoints(adaptedHand, hand.handedness, nose, fore, chin);
          if (!loc) {
            missing++;
            return;
          }
          byPhase[Math.min(PHASES - 1, Math.floor((idx * PHASES) / 64))]!.push(loc);
        });
      }
      byPhase.forEach((locs, pi) => {
        const phase = entry.phases[pi];
        if (!phase || locs.length === 0) return;
        const mx = locs.reduce((a, l) => a + l[0], 0) / locs.length;
        const my = locs.reduce((a, l) => a + l[1], 0) / locs.length;
        const sx = Math.sqrt(locs.reduce((a, l) => a + (l[0] - mx) ** 2, 0) / locs.length);
        const sy = Math.sqrt(locs.reduce((a, l) => a + (l[1] - my) ** 2, 0) / locs.length);
        phase.locMean = [Math.round(mx * 10000) / 10000, Math.round(my * 10000) / 10000];
        phase.locStd = [Math.round(sx * 10000) / 10000, Math.round(sy * 10000) / 10000];
        console.log(
          `${label.padEnd(10)} phase ${pi}: loc [${mx.toFixed(2)}, ${my.toFixed(2)}] std [${sx.toFixed(2)}, ${sy.toFixed(2)}] n=${locs.length}`,
        );
      });
      if (missing > 0) console.log(`${label}: ${missing} frames without usable face`);
    }
    const outUrl = OUT
      ? OUT.startsWith('/')
        ? new URL(`file://${OUT}`)
        : new URL(OUT, import.meta.url)
      : MEANS_URL;
    writeFileSync(outUrl, JSON.stringify(means));
    console.log(`wrote location prototypes (SUBSET=${SUBSET}) to ${OUT ?? 'src/data/word-means.json'}`);
    expect(means['MOTHER']!.phases[1]!.locMean).toBeDefined();
    expect(means['FATHER']!.phases[1]!.locMean).toBeDefined();
  });
});
