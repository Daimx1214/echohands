// Regression tests for the camera/model coordinate-space fix
// (FIX PASS 1, 2026-12-02).
//
// The defect: the gallery, avatar and Learn targets live in the app's
// model space (fingers +y up, palm side +z, right-hand thumb side -x),
// while MediaPipe delivers image space (x right, y DOWN, z negative
// toward the camera). Nothing reconciled them, so on a real camera every
// word sign matched nothing and letters were confidently misread as the
// downward-pointing family (B -> P, L -> Q, W -> P). The tracker now
// converts every frame with toModelLandmarks() (tracker.ts).
//
// These tests simulate real camera observations from the app's
// canonical poses using MediaPipe's documented conventions — a right
// hand palm-facing the camera maps model -> image as (x, y, z) ->
// (-x, -y, -z) wrist-relative (a left hand is its mirror image,
// (+x, -y, -z)) — with landmark jitter ±0.02 (image units), in-plane
// rotation ±10°, both hands, several seeds, and then run the exact app
// pipeline: toModelLandmarks -> normalize/motionVector -> classifier
// -> gate. Canonical poses: WORD signs still come from the parametric
// pose model; LETTERS come from letter-means.json, the per-letter
// means measured from real hands (see src/data/gallery.ts) — the
// recognizer's letter gallery is built from those means, so simulating
// letters from the old authored poses would test poses the recognizer
// no longer claims to know.
//
// What this proves: the coordinate reconciliation is correct and the
// pipeline recognises its canonical poses as a real camera would
// deliver them, robustly under jitter. What it does NOT prove:
// accuracy on real human hands — that is measured separately against
// 2,122 real MediaPipe samples by the harness in scripts/realdata/
// (held-out top-1 78.6%, gated-wrong 17.6% at the time of writing);
// the owner's real-device pass remains the final word.
import { describe, expect, it } from 'vitest';
import {
  buildMotionGallery,
  buildStaticGallery,
  mulberry32,
} from '../../src/data/gallery';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { DtwClassifier } from '../../src/lib/classify/motion-dtw';
import { gate } from '../../src/lib/classify/gate';
import { scoreSign } from '../../src/lib/classify/scoring';
import {
  motionVector,
  normalize,
  palmScale,
} from '../../src/lib/vision/normalize';
import { toModelLandmarks } from '../../src/lib/vision/tracker';
import {
  lerpPose,
  poseToLandmarks,
  type HandPoseSpec,
} from '../../src/lib/vision/handModel';
import {
  LETTER_MOTIONS,
  LETTER_POSES,
  WORD_MOTIONS,
  WORD_POSES,
} from '../../src/lib/avatar/poses';
import letterMeansData from '../../src/data/letter-means.json';
import type { Landmark } from '../../src/lib/vision/types';

/** Simulate one MediaPipe image-space observation of a model pose. */
function simulateObservation(
  spec: HandPoseSpec,
  opts: {
    seed: number;
    jitter?: number;
    rotDeg?: number;
    hand?: 'Left' | 'Right';
    upsideDown?: boolean;
  },
): { lm: Landmark[]; handedness: 'Left' | 'Right' } {
  return simulateFromLandmarks(poseToLandmarks(spec), opts);
}

function simulateFromLandmarks(
  model: Landmark[],
  opts: {
    seed: number;
    jitter?: number;
    rotDeg?: number;
    hand?: 'Left' | 'Right';
    upsideDown?: boolean;
  },
): { lm: Landmark[]; handedness: 'Left' | 'Right' } {
  const { seed, jitter = 0.02, rotDeg = 10, hand = 'Right', upsideDown = false } = opts;
  const rng = mulberry32(seed);
  // Model -> image (wrist-relative): y flips (image y is down), z flips
  // (MediaPipe z is negative toward the camera; model +z is the palm
  // side, facing the camera), x flips for a right hand (its thumb sits
  // at larger image x than the pinky; at -x in model space). A left
  // hand is the mirror image. upsideDown drops the y flip: the hand
  // points down in the image, a genuinely different sign orientation.
  let pts = model.map((p) => ({
    x: hand === 'Right' ? -p.x : p.x,
    y: upsideDown ? p.y : -p.y,
    z: -p.z,
  }));
  const a = ((rng() * 2 - 1) * rotDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  pts = pts.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c, z: p.z }));
  const scale = 0.3;
  return {
    lm: pts.map((p) => ({
      x: 0.5 + p.x * scale + (rng() * 2 - 1) * jitter,
      y: 0.55 + p.y * scale + (rng() * 2 - 1) * jitter,
      z: p.z * scale + (rng() * 2 - 1) * jitter,
    })),
    handedness: hand,
  };
}

/** Simulate a full motion-sign observation (24 frames, image space). */
function simulateMotionObservation(
  def: { poses: HandPoseSpec[]; wristPath: Array<[number, number, number]> },
  seed: number,
): Float32Array[] {
  const rng = mulberry32(seed);
  const FRAMES = 24;
  const scale = 0.3;
  const frames: Landmark[][] = [];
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
    const wristImg = { x: 0.5 - scale * wpos[0], y: 0.55 - scale * wpos[1], z: -wpos[2] * scale };
    frames.push(
      poseToLandmarks(pose).map((p) => ({
        x: wristImg.x + scale * -p.x + (rng() * 2 - 1) * 0.01,
        y: wristImg.y + scale * -p.y + (rng() * 2 - 1) * 0.01,
        z: wristImg.z + scale * -p.z + (rng() * 2 - 1) * 0.01,
      })),
    );
  }
  // The app path: tracker conversion first, then motion features.
  const fixed = frames.map(toModelLandmarks);
  const first = fixed[0]!;
  return fixed.map((lm) => motionVector(lm, 'Right', first[0]!, palmScale(first)));
}

const gallery = buildStaticGallery();
const letterClf = new KnnClassifier(
  gallery
    .filter((s) => s.kind === 'letter')
    .map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const })),
);
const wordClf = new KnnClassifier(
  gallery
    .filter((s) => s.kind === 'word')
    .map((s) => ({ label: s.label, vector: s.vector, kind: 'word' as const })),
);
const poseOf = (label: string) => WORD_POSES[label.toLowerCase().replace(/ /g, '_')]!;

/** The canonical letter poses the recognizer actually uses: per-letter
 *  means measured from real hands (src/data/letter-means.json). */
function letterMeanLandmarks(label: string): Landmark[] {
  const entry = (letterMeansData as Record<string, { mean: number[][] }>)[label]!;
  return entry.mean.map((m) => ({ x: m[0]!, y: m[1]!, z: m[2]! }));
}

function gatedStatic(
  kind: 'letter' | 'word',
  label: string,
  seed: number,
  hand: 'Left' | 'Right',
  extra: { upsideDown?: boolean; jitter?: number; rotDeg?: number } = {},
) {
  const { lm, handedness } =
    kind === 'letter'
      ? simulateFromLandmarks(letterMeanLandmarks(label), { seed, hand, ...extra })
      : simulateObservation(poseOf(label), { seed, hand, ...extra });
  const clf = kind === 'letter' ? letterClf : wordClf;
  return gate(clf.predict(normalize(toModelLandmarks(lm), handedness)));
}

describe('toModelLandmarks (tracker coordinate conversion)', () => {
  it('flips x and y position-preservingly and negates z', () => {
    // Dyadic values so the arithmetic is exact in floating point.
    expect(toModelLandmarks([{ x: 0.25, y: 0.375, z: 0.5 }])).toEqual([
      { x: 0.75, y: 0.625, z: -0.5 },
    ]);
    expect(toModelLandmarks([{ x: 0.875, y: 0.0625, z: -0.25 }])).toEqual([
      { x: 0.125, y: 0.9375, z: 0.25 },
    ]);
  });
});

describe('real-camera simulation: static signs (jitter ±0.02, rotation ±10°, both hands)', () => {
  const LETTERS = ['A', 'B', 'C', 'D', 'F', 'H', 'I', 'K', 'L', 'R', 'S', 'V', 'W', 'Y'];
  const WORDS = [
    'EMERGENCY', 'DOCTOR', 'MEDICINE', 'WATER', 'FOOD',
    'TOILET', 'MOTHER', 'FATHER', 'NAME', 'YOU',
  ];
  // Thresholds validated across four independent seed bases before this
  // test was written: overall gated-correct 0.986-1.000, worst class
  // 5/6, gated-wrong 0-0.012 per kind subset. Assertions sit at or below
  // every measurement (before the fix, gated-wrong for letters was
  // ~0.5 and gated-correct for words was 0).
  for (const [kind, labels] of [
    ['letter', LETTERS],
    ['word', WORDS],
  ] as const) {
    it(`${kind}s are recognised through the gate`, () => {
      let ok = 0;
      let wrong = 0;
      let total = 0;
      for (const label of labels) {
        let classOk = 0;
        let classN = 0;
        for (const seedOff of [1, 2, 3]) {
          for (const hand of ['Right', 'Left'] as const) {
            const seed =
              100 + seedOff * 7919 + label.charCodeAt(0) * 104729 + (hand === 'Left' ? 31 : 0);
            const g = gatedStatic(kind, label, seed, hand);
            total++;
            classN++;
            if (g?.label === label) {
              ok++;
              classOk++;
            } else if (g) {
              wrong++;
            }
          }
        }
        expect(
          classOk,
          `${kind} ${label}: only ${classOk}/${classN} gated correct`,
        ).toBeGreaterThanOrEqual(5);
      }
      expect(ok / total).toBeGreaterThanOrEqual(0.97);
      expect(wrong / total).toBeLessThanOrEqual(0.02);
    });
  }
});

describe('real-camera simulation: Learn scoring', () => {
  // A perfect simulated performance of a still sign must reach the
  // pass threshold (scoreSign pass = >= 80). Before the fix it scored 0.
  for (const [kind, label] of [
    ['letter', 'B'],
    ['word', 'DOCTOR'],
    ['word', 'WATER'],
  ] as const) {
    it(`perfect ${label} passes (>= 80) with either hand`, () => {
      // Learn targets are the AUTHORED poses the avatar teaches (the
      // recognizer's gallery is a separate matter), so this section
      // still simulates from poses.ts for both kinds.
      const pose = kind === 'letter' ? LETTER_POSES[label]! : poseOf(label);
      const target = normalize(poseToLandmarks(pose), 'Right');
      for (const hand of ['Right', 'Left'] as const) {
        const { lm, handedness } = simulateObservation(pose, {
          seed: 4242 + label.length,
          jitter: 0.015,
          rotDeg: 8,
          hand,
        });
        const sc = scoreSign(target, normalize(toModelLandmarks(lm), handedness));
        expect(sc.overall).toBeGreaterThanOrEqual(80);
        expect(sc.passed).toBe(true);
      }
    });
  }
});

describe('real-camera simulation: negatives are rejected', () => {
  it('an upside-down hand is not accepted as the upright sign', () => {
    // Orientation is a meaning cue in ASL: an upside-down B reads as
    // the downward family (P/Q), never as B.
    for (const letter of ['B', 'L', 'W']) {
      const g = gatedStatic('letter', letter, 777, 'Right', {
        upsideDown: true,
        jitter: 0.01,
        rotDeg: 0,
      });
      expect(g?.label).not.toBe(letter);
    }
    const a = gatedStatic('letter', 'A', 777, 'Right', {
      upsideDown: true,
      jitter: 0.01,
      rotDeg: 0,
    });
    // Against the authored gallery this abstained; against the real
    // gallery an upside-down A — a downward fist — is read as P, the
    // downward fist-family letter. The invariant this test guards is
    // that orientation is never ignored (it must not read as A); which
    // downward letter it lands on is the real data's call.
    expect(a?.label).not.toBe('A');
  });

  it('a wrong sign is not accepted as another sign', () => {
    const doctor = gatedStatic('word', 'DOCTOR', 99, 'Right', { jitter: 0.01 });
    expect(doctor?.label).toBe('DOCTOR');
    expect(doctor?.label).not.toBe('WATER');
    const a = gatedStatic('letter', 'A', 99, 'Right', { jitter: 0.01 });
    expect(a?.label).toBe('A');
    expect(a?.label).not.toBe('B');
  });
});

describe('real-camera simulation: motion signs (DTW)', () => {
  const dtw = new DtwClassifier(
    buildMotionGallery().map((s) => ({ label: s.label, kind: s.kind, seq: s.seq })),
  );
  for (const [label, def] of [
    ['HELLO', WORD_MOTIONS['hello']!],
    ['THANK YOU', WORD_MOTIONS['thank_you']!],
    ['J', LETTER_MOTIONS['J']!],
    ['Z', LETTER_MOTIONS['Z']!],
  ] as const) {
    it(`${label} is recognised through the gate`, () => {
      for (const seed of [11000, 23000]) {
        const pred = dtw.predict(simulateMotionObservation(def, seed + label.length));
        expect(gate(pred)?.label).toBe(label);
      }
    });
  }
});
