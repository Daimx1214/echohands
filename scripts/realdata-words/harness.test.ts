// REAL WORD-SIGN VALIDATION HARNESS — not part of the shipped suite.
// Run: npx vitest run --config vitest.realdata-words.config.ts
//
// Feeds REAL WLASL signer sequences (MediaPipe Holistic landmarks,
// luciayen/pose-extra-WLASL extraction of WLASL v0.3 — see
// ~/workspace/echohands-realdata-words/SOURCE.md) through the app's
// production word paths, exactly as Converse runs them:
//   static:  transform -> normalize() -> word-only KnnClassifier -> gate()
//            -> TokenSmoother (33 ms/frame) for the per-instance outcome
//   motion:  transform -> motionVector() -> DtwClassifier -> gate()
// The dataset's landmark space is NOT MediaPipe image space (it is a
// metric camera space from a third-party extractor), so a fixed adapter
// mapping (axis permutation + sign flips) is applied first. The mapping
// was chosen by the calibration experiments in calibrate*.test.ts
// against real letter anchors; production code is untouched by it —
// real MediaPipe input needs no adapter, as the ASLNow letter harness
// proved for the shipped transform. Configure via env:
//   WLASL_PERM='0,1,2' WLASL_SIGNS='-1,-1,-1' HARNESS_TAG=before
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMotionGallery, buildStaticGallery } from '../../src/data/gallery';
import { gate } from '../../src/lib/classify/gate';
import { DtwClassifier } from '../../src/lib/classify/motion-dtw';
import { TokenSmoother } from '../../src/lib/classify/smoothing';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { motionVector, normalize, palmScale } from '../../src/lib/vision/normalize';
import { handLocationFromPoints, withLocation } from '../../src/lib/vision/location';
import type { Landmark } from '../../src/lib/vision/types';
import signsData from '../../src/data/signs.json';
import { appLabel, loadInstances, primaryHand, type WordInstance } from './common';

const PERM = (process.env.WLASL_PERM ?? '0,1,2').split(',').map(Number) as [number, number, number];
const SIGNS = (process.env.WLASL_SIGNS ?? '-1,-1,-1').split(',').map(Number) as [number, number, number];
const TAG = process.env.HARNESS_TAG ?? 'run';

function toModel(lm: Landmark[]): Landmark[] {
  return lm.map((p) => {
    const c = [p.x, p.y, p.z];
    return { x: SIGNS[0]! * c[PERM[0]]!, y: SIGNS[1]! * c[PERM[1]]!, z: SIGNS[2]! * c[PERM[2]]! };
  });
}

const KIND = new Map((signsData as Array<{ gloss: string; kind: string }>).map((s) => [s.gloss, s.kind]));

/** Face-relative location ablation: LOC_W>0 appends the location
 *  block (weight LOC_W) to gallery samples and per-frame queries,
 *  exactly as production Converse does; unset/0 = handshape-only
 *  baseline. Face points come from face.json (same holistic
 *  extraction as the hands; see extract_face.py). */
const LOC_W = Number(process.env.LOC_W ?? '0');
type FaceFrames = Record<string, Array<Array<[number, number, number]> | null>>;
const FACE: FaceFrames = LOC_W > 0
  ? (JSON.parse(readFileSync(new URL('../../../echohands-realdata-words/face.json', import.meta.url), 'utf8')) as FaceFrames)
  : {};

function frameLocation(inst: WordInstance, frameIdx: number, frame: Landmark[], handedness: 'Left' | 'Right'): [number, number] | null {
  const ff = FACE[`${inst.gloss}|${inst.videoId}`]?.[frameIdx];
  if (!ff) return null;
  const [nose, fore, chin] = ff.map((p) => toModel([{ x: p[0], y: p[1], z: p[2] }])[0]!) as [Landmark, Landmark, Landmark];
  return handLocationFromPoints(toModel(frame), handedness, nose, fore, chin);
}

interface StaticResult {
  gloss: string;
  instances: number;
  frames: number;
  frameTop1: number;
  frameGatedCorrect: number;
  frameGatedWrong: number;
  frameAbstain: number;
  instCorrect: number;
  instWrong: number;
  instNone: number;
  confusions: Record<string, number>;
}

function evalStatic(instances: WordInstance[], clf: KnnClassifier): StaticResult[] {
  const byGloss = new Map<string, StaticResult>();
  for (const inst of instances) {
    const label = appLabel(inst.gloss);
    let r = byGloss.get(label);
    if (!r) {
      r = {
        gloss: label, instances: 0, frames: 0, frameTop1: 0, frameGatedCorrect: 0,
        frameGatedWrong: 0, frameAbstain: 0, instCorrect: 0, instWrong: 0, instNone: 0, confusions: {},
      };
      byGloss.set(label, r);
    }
    r.instances++;
    const hand = primaryHand(inst);
    const smoother = new TokenSmoother();
    let committed: string | null = null;
    hand.frames.forEach((frame, i) => {
      const t = i * 33;
      if (!frame) {
        smoother.push(null, t);
        return;
      }
      r.frames++;
      const base = normalize(toModel(frame), hand.handedness);
      const vec = LOC_W > 0
        ? withLocation(base, frameLocation(inst, i, frame, hand.handedness), LOC_W)
        : base;
      const pred = clf.predict(vec);
      if (pred && pred.label === label) r.frameTop1++;
      const gated = gate(pred);
      if (!gated) r.frameAbstain++;
      else if (gated.label === label) r.frameGatedCorrect++;
      else {
        r.frameGatedWrong++;
        r.confusions[gated.label] = (r.confusions[gated.label] ?? 0) + 1;
      }
      const ev = smoother.push(gated?.label ?? null, t);
      if (ev.committed && !committed) committed = ev.committed;
    });
    if (committed === label) r.instCorrect++;
    else if (committed) r.instWrong++;
    else r.instNone++;
  }
  return [...byGloss.values()];
}

interface MotionResult {
  gloss: string;
  instances: number;
  insufficient: number;
  top1: number;
  gatedCorrect: number;
  gatedWrong: number;
  abstain: number;
  confusions: Record<string, number>;
}

function evalMotion(instances: WordInstance[], clf: DtwClassifier): MotionResult[] {
  const byGloss = new Map<string, MotionResult>();
  for (const inst of instances) {
    const label = appLabel(inst.gloss);
    let r = byGloss.get(label);
    if (!r) {
      r = {
        gloss: label, instances: 0, insufficient: 0, top1: 0, gatedCorrect: 0,
        gatedWrong: 0, abstain: 0, confusions: {},
      };
      byGloss.set(label, r);
    }
    r.instances++;
    const hand = primaryHand(inst);
    const valid = hand.frames.filter((f): f is Landmark[] => !!f).map(toModel);
    if (valid.length < 16) { r.insufficient++; continue; }
    const origin = valid[0]![0]!;
    const scale = palmScale(valid[0]!);
    const seq = valid.map((lm) => motionVector(lm, hand.handedness, origin, scale));
    const pred = clf.predict(seq);
    if (pred && pred.label === label) r.top1++;
    const mg = process.env.MOTION_GATE?.split(',').map(Number);
    const gated = mg && mg.length === 2 ? gate(pred, mg[0], mg[1]) : gate(pred);
    if (!gated) r.abstain++;
    else if (gated.label === label) r.gatedCorrect++;
    else {
      r.gatedWrong++;
      r.confusions[gated.label] = (r.confusions[gated.label] ?? 0) + 1;
    }
  }
  return [...byGloss.values()];
}

function pct(x: number, n: number): string {
  return n === 0 ? '—' : `${((100 * x) / n).toFixed(1)}%`;
}

describe('WLASL real word-sign validation', () => {
  it('runs static and motion production paths over real signers', () => {
    let instances = loadInstances();
    // EVAL_SUBSET=odd: held-out half of the letter-pass protocol — the
    // derivation used the even-indexed instances of each gloss, so the
    // honest generalisation estimate comes from the odd-indexed ones.
    if (process.env.EVAL_SUBSET === 'odd') {
      const byGloss = new Map<string, WordInstance[]>();
      for (const inst of instances) {
        const arr = byGloss.get(inst.gloss) ?? [];
        arr.push(inst);
        byGloss.set(inst.gloss, arr);
      }
      instances = [...byGloss.values()].flatMap((arr) => arr.filter((_, i) => i % 2 === 1));
    }
    const staticInst = instances.filter((i) => KIND.get(appLabel(i.gloss)) === 'static');
    const motionInst = instances.filter((i) => KIND.get(appLabel(i.gloss)) === 'motion');

    const wordSamples = buildStaticGallery().filter((s) => s.kind === 'word');
    const wordPool = wordSamples.map((s) => ({
      label: s.label,
      vector: LOC_W > 0 ? withLocation(s.vector, s.loc ?? null, LOC_W) : s.vector,
      kind: 'word' as const,
    }));
    // STATIC_MIX=1: add the pre-fix synthetic (authored-pose) word
    // samples back in (experiment: real means + authored samples).
    if (process.env.STATIC_MIX === '1') {
      const snap = JSON.parse(readFileSync(new URL('../../../echohands-realdata-words/synthetic-static-snapshot.json', import.meta.url), 'utf8')) as Array<{ label: string; vector: number[] }>;
      for (const s of snap) wordPool.push({ label: s.label, vector: LOC_W > 0 ? withLocation(Float32Array.from(s.vector), null, LOC_W) : Float32Array.from(s.vector), kind: 'word' as const });
    }
    const wordClf = new KnnClassifier(wordPool);
    const motionTemplates = buildMotionGallery().map((s) => ({ label: s.label, kind: s.kind, seq: s.seq }));
    // MOTION_MIX=1: add the pre-fix synthetic word templates back in
    // (experiment: does mixing authored templates with real ones help?)
    if (process.env.MOTION_MIX === '1') {
      const snap = JSON.parse(readFileSync(new URL('../../../echohands-realdata-words/synthetic-motion-snapshot.json', import.meta.url), 'utf8')) as Array<{ label: string; seq: number[][] }>;
      for (const s of snap) motionTemplates.push({ label: s.label, kind: 'word' as const, seq: s.seq.map((f) => Float32Array.from(f)) });
    }
    const motionClf = new DtwClassifier(motionTemplates);

    const statics = evalStatic(staticInst, wordClf);
    const motions = evalMotion(motionInst, motionClf);

    console.log(`\n== STATIC (perm ${PERM} signs ${SIGNS}) ==`);
    let tf = 0, tt = 0, tc = 0, tw = 0, ti = 0, tic = 0, tiw = 0, tin = 0;
    for (const r of statics.sort((a, b) => a.gloss.localeCompare(b.gloss))) {
      const conf = Object.entries(r.confusions).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l, c]) => `${l}:${c}`).join(' ');
      console.log(`${r.gloss.padEnd(10)} inst ${r.instances} | frame top1 ${pct(r.frameTop1, r.frames)} gated ✓${pct(r.frameGatedCorrect, r.frames)} ✗${pct(r.frameGatedWrong, r.frames)} | smoother ✓${r.instCorrect} ✗${r.instWrong} none ${r.instNone} | conf ${conf}`);
      tf += r.frames; tt += r.frameTop1; tc += r.frameGatedCorrect; tw += r.frameGatedWrong;
      ti += r.instances; tic += r.instCorrect; tiw += r.instWrong; tin += r.instNone;
    }
    console.log(`TOTAL static: frames ${tf} top1 ${pct(tt, tf)} gated-correct ${pct(tc, tf)} gated-wrong ${pct(tw, tf)} | instances ${ti} smoother-correct ${tic} wrong ${tiw} none ${tin}`);

    console.log(`\n== MOTION ==`);
    let mi = 0, mtop = 0, mc = 0, mw = 0, ma = 0, mins = 0;
    for (const r of motions.sort((a, b) => a.gloss.localeCompare(b.gloss))) {
      const conf = Object.entries(r.confusions).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l, c]) => `${l}:${c}`).join(' ');
      console.log(`${r.gloss.padEnd(10)} inst ${r.instances} insuf ${r.insufficient} | top1 ${pct(r.top1, r.instances - r.insufficient)} gated ✓${r.gatedCorrect} ✗${r.gatedWrong} abstain ${r.abstain} | conf ${conf}`);
      mi += r.instances; mins += r.insufficient; mtop += r.top1; mc += r.gatedCorrect; mw += r.gatedWrong; ma += r.abstain;
    }
    console.log(`TOTAL motion: instances ${mi} (insufficient ${mins}) top1 ${pct(mtop, mi - mins)} gated-correct ${mc} wrong ${mw} abstain ${ma}`);

    writeFileSync(
      new URL(`../../../echohands-realdata-words/results-words-${TAG}.json`, import.meta.url),
      JSON.stringify({ perm: PERM, signs: SIGNS, statics, motions }, null, 1),
    );
    expect(statics.length + motions.length).toBeGreaterThan(20);
  });
});
