// Learn motion scoring honesty (FIX PASS 2, 2026-12-02).
//
// The defect: LearnPractice scored a motion performance as
// 50 + confidence x 50 whenever the predicted label matched, with no
// gate. DTW confidence is a ratio — a mediocre match whose runner-up
// is merely worse still reaches confidence 0.6+, so weak performances
// auto-passed at >= 80 and earned mastery dots they did not deserve.
//
// scoreMotion (classify/scoring.ts) replaces that: the prediction must
// survive the SAME gate Converse uses, and the score itself is derived
// from the absolute DTW distance to the target sign's templates.
//
// These tests run the exact Learn path — simulated real-camera
// observation (same conventions as tests/unit/real-camera.test.ts) ->
// toModelLandmarks -> motionVector -> DtwClassifier.predict/distanceTo
// -> scoreMotion — plus unit tests of the scoring caps with synthetic
// predictions. Simulated distances measured when this was written:
// clean d = 0.12-0.15, mediocre d = 0.26-0.43, wrong sign d >= 0.6.
import { describe, expect, it } from 'vitest';
import { buildMotionGallery, mulberry32 } from '../../src/data/gallery';
import { DtwClassifier } from '../../src/lib/classify/motion-dtw';
import { gate } from '../../src/lib/classify/gate';
import { scoreMotion } from '../../src/lib/classify/scoring';
import {
  motionVector,
  palmScale,
} from '../../src/lib/vision/normalize';
import { toModelLandmarks } from '../../src/lib/vision/tracker';
import {
  lerpPose,
  poseToLandmarks,
  type HandPoseSpec,
} from '../../src/lib/vision/handModel';
import { WORD_MOTIONS } from '../../src/lib/avatar/poses';
import type { Landmark, Prediction } from '../../src/lib/vision/types';

/**
 * Simulate a motion-sign observation in MediaPipe image space.
 * `jitter` is per-landmark noise (image units); `damp` scales the
 * wrist path amplitude (1 = full movement, < 1 = a timid, small
 * version of the same sign).
 */
function simulateMotion(
  def: { poses: HandPoseSpec[]; wristPath: Array<[number, number, number]> },
  opts: { seed: number; jitter?: number; damp?: number },
): Float32Array[] {
  const { seed, jitter = 0.01, damp = 1 } = opts;
  const rng = mulberry32(seed);
  const FRAMES = 24;
  const scale = 0.3;
  const frames: Landmark[][] = [];
  const start = def.wristPath[0]!;
  for (let i = 0; i < FRAMES; i++) {
    const t = i / (FRAMES - 1);
    const pos = t * (def.poses.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(def.poses.length - 1, lo + 1);
    const pose = lerpPose(def.poses[lo]!, def.poses[hi]!, pos - lo);
    const wp = def.wristPath;
    const pp = t * (wp.length - 1);
    const l = Math.floor(pp);
    const h = Math.min(wp.length - 1, l + 1);
    const f = pp - l;
    const wpos: [number, number, number] =
      wp.length === 1
        ? wp[0]!
        : [
            wp[l]![0] + (wp[h]![0] - wp[l]![0]) * f,
            wp[l]![1] + (wp[h]![1] - wp[l]![1]) * f,
            wp[l]![2] + (wp[h]![2] - wp[l]![2]) * f,
          ];
    const damped: [number, number, number] = [
      start[0] + (wpos[0] - start[0]) * damp,
      start[1] + (wpos[1] - start[1]) * damp,
      start[2] + (wpos[2] - start[2]) * damp,
    ];
    const wristImg = {
      x: 0.5 - scale * damped[0],
      y: 0.55 - scale * damped[1],
      z: -damped[2] * scale,
    };
    frames.push(
      poseToLandmarks(pose).map((p) => ({
        x: wristImg.x + scale * -p.x + (rng() * 2 - 1) * jitter,
        y: wristImg.y + scale * -p.y + (rng() * 2 - 1) * jitter,
        z: wristImg.z + scale * -p.z + (rng() * 2 - 1) * jitter,
      })),
    );
  }
  const fixed = frames.map(toModelLandmarks);
  const first = fixed[0]!;
  return fixed.map((lm) => motionVector(lm, 'Right', first[0]!, palmScale(first)));
}

const clf = new DtwClassifier(
  buildMotionGallery().map((s) => ({ label: s.label, kind: s.kind, seq: s.seq })),
);

/** The exact calls LearnPractice makes for a motion performance. */
function learnScore(seq: Float32Array[], targetLabel: string) {
  const pred = clf.predict(seq);
  return { pred, score: scoreMotion(pred, targetLabel, clf.distanceTo(seq, targetLabel)) };
}

describe('Learn motion scoring: simulated performances', () => {
  it('a correct HELLO performance passes', () => {
    const seq = simulateMotion(WORD_MOTIONS['hello']!, { seed: 11000 });
    const { pred, score } = learnScore(seq, 'HELLO');
    expect(pred?.label).toBe('HELLO');
    expect(score.passed).toBe(true);
    expect(score.overall).toBeGreaterThanOrEqual(80);
  });

  it('a correct THANK YOU performance passes', () => {
    const seq = simulateMotion(WORD_MOTIONS['thank_you']!, { seed: 23000 });
    const { pred, score } = learnScore(seq, 'THANK YOU');
    expect(pred?.label).toBe('THANK YOU');
    expect(score.passed).toBe(true);
    expect(score.overall).toBeGreaterThanOrEqual(80);
  });

  it('a WRONG sign does not pass as the target', () => {
    // Perform THANK YOU while the target is HELLO: cleanly performed,
    // confidently classified — as the wrong sign. Under the old rule
    // any correct-label confusion here was impossible to detect; the
    // score must stay at partial-credit level, never a pass.
    const seq = simulateMotion(WORD_MOTIONS['thank_you']!, { seed: 9190 });
    const { pred, score } = learnScore(seq, 'HELLO');
    expect(pred?.label).toBe('THANK YOU');
    expect(score.passed).toBe(false);
    expect(score.overall).toBeLessThanOrEqual(40);
  });

  it('a weak correct-label performance that fails the gate does not pass', () => {
    // Heavy landmark jitter: the classifier still ranks HELLO first,
    // but below the gate Converse requires (confidence < 0.65). Under
    // the old rule this scored 50 + 0.64 x 50 = 82 — an automatic pass.
    const seq = simulateMotion(WORD_MOTIONS['hello']!, { seed: 5150, jitter: 0.03 });
    const { pred, score } = learnScore(seq, 'HELLO');
    expect(pred?.label).toBe('HELLO');
    expect(gate(pred)).toBeNull();
    expect(score.passed).toBe(false);
    expect(score.overall).toBeLessThan(80);
  });

  it('a gated but mediocre performance does not pass on distance', () => {
    // A timid YES (wrist path at 15% amplitude): passes the gate with
    // the right label, but its absolute DTW distance to the YES
    // templates is mediocre (measured d ~= 0.26), so the distance —
    // not the label — keeps it below the pass line.
    const seq = simulateMotion(WORD_MOTIONS['yes']!, { seed: 8180, damp: 0.15 });
    const { pred, score } = learnScore(seq, 'YES');
    expect(pred?.label).toBe('YES');
    expect(gate(pred)).not.toBeNull();
    expect(score.passed).toBe(false);
    expect(score.overall).toBeLessThan(80);
  });
});

describe('scoreMotion: the caps hold for synthetic predictions', () => {
  const pred = (over: Partial<Prediction>): Prediction => ({
    label: 'HELLO',
    confidence: 0.9,
    margin: 0.8,
    kind: 'word',
    ...over,
  });

  it('gated + correct label + genuinely close distance passes', () => {
    const s = scoreMotion(pred({}), 'HELLO', 0.1);
    expect(s.overall).toBe(97);
    expect(s.passed).toBe(true);
  });

  it('gated + correct label + mediocre distance does not pass', () => {
    // Confidence is high, but the absolute match is poor (d = 0.5):
    // the distance decides, not the ratio.
    const s = scoreMotion(pred({}), 'HELLO', 0.5);
    expect(s.overall).toBe(33);
    expect(s.passed).toBe(false);
  });

  it('ungated correct label cannot pass even at a tiny distance', () => {
    const s = scoreMotion(pred({ confidence: 0.5, margin: 0.1 }), 'HELLO', 0.05);
    expect(s.overall).toBe(79);
    expect(s.passed).toBe(false);
  });

  it('a wrong label is capped at partial credit even at a tiny distance', () => {
    const s = scoreMotion(pred({ label: 'PLEASE' }), 'HELLO', 0.05);
    expect(s.overall).toBe(40);
    expect(s.passed).toBe(false);
  });

  it('no prediction scores zero', () => {
    expect(scoreMotion(null, 'HELLO', 0.1)).toEqual({
      overall: 0,
      fingers: [],
      passed: false,
    });
    expect(scoreMotion(pred({}), 'HELLO', null).overall).toBe(0);
  });
});
