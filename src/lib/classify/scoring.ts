// Learn-mode scoring — spec 5.3: an overall 0-100 score plus a per-finger
// breakdown, so the learner hears WHICH finger is wrong and how to fix it,
// not just "wrong". Compares normalized feature vectors finger by finger.
import { cosineSimilarity } from './static-knn';
import { gate } from './gate';
import type { Prediction } from '../vision/types';

export interface FingerScore {
  finger: 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Pinky';
  score: number; // 0..100
  hint: string | null;
}

export interface SignScore {
  overall: number; // 0..100
  fingers: FingerScore[];
  passed: boolean; // spec: pass = score >= 80
}

// Landmark index ranges per finger (MediaPipe ordering).
const FINGER_LANDMARKS: Array<{ name: FingerScore['finger']; from: number; to: number; tipDistIdx: number }> = [
  { name: 'Thumb', from: 1, to: 4, tipDistIdx: 63 },
  { name: 'Index', from: 5, to: 8, tipDistIdx: 64 },
  { name: 'Middle', from: 9, to: 12, tipDistIdx: 65 },
  { name: 'Ring', from: 13, to: 16, tipDistIdx: 66 },
  { name: 'Pinky', from: 17, to: 20, tipDistIdx: 67 },
];

function fingerVector(v: Float32Array, from: number, to: number): Float32Array {
  // Only the finger's own landmarks. The wrist is deliberately NOT
  // prepended: in normalized space the wrist sits at (0,0,0) in both
  // vectors, so a wrist term would be three constant zeros that add
  // nothing to the cosine similarity — position is already encoded by
  // every landmark being wrist-relative.
  const coords: number[] = [];
  for (let i = from; i <= to; i++) {
    coords.push(v[i * 3]!, v[i * 3 + 1]!, v[i * 3 + 2]!);
  }
  return new Float32Array(coords);
}

export function scoreSign(target: Float32Array, actual: Float32Array): SignScore {
  const overallSim = cosineSimilarity(target, actual);
  const overall = Math.round(Math.max(0, Math.min(1, overallSim)) * 100);
  const fingers: FingerScore[] = FINGER_LANDMARKS.map((fg) => {
    const sim = cosineSimilarity(
      fingerVector(target, fg.from, fg.to),
      fingerVector(actual, fg.from, fg.to),
    );
    const score = Math.round(Math.max(0, Math.min(1, sim)) * 100);
    let hint: string | null = null;
    if (score < 90) {
      const targetDist = target[fg.tipDistIdx]!;
      const actualDist = actual[fg.tipDistIdx]!;
      // Fingertip far from the wrist = straighter finger than the target.
      hint =
        actualDist > targetDist + 0.08
          ? `Curl your ${fg.name.toLowerCase()} finger more`
          : actualDist < targetDist - 0.08
            ? `Straighten your ${fg.name.toLowerCase()} finger`
            : `Move your ${fg.name.toLowerCase()} finger closer to the target position`;
    }
    return { finger: fg.name, score, hint };
  });
  return { overall, fingers, passed: overall >= 80 };
}

// ---- Motion-sign scoring (Learn) ----
//
// A motion performance earns its score from the ABSOLUTE DTW distance
// to the target sign's templates, gated by the same decision gate
// Converse uses — never from classifier confidence alone. Confidence
// is a ratio (runner-up distance over the sum of distances), so the
// previous rule (50 + confidence x 50 for a correct label) passed any
// performance with confidence >= 0.6, including sloppy ones whose
// absolute match was poor. That manufactured passes; this replaces it.
//
// Distance scale, measured 2026-12-02 on simulated real-camera
// observations of the pose model (the simulator in
// tests/unit/real-camera.test.ts, probe run against the full motion
// gallery): clean performances land at d = 0.12-0.15, mediocre ones
// (heavy landmark jitter, damped wrist path) at d = 0.26-0.43, and
// wrong signs at d >= 0.6. Full marks at d <= 0.08 (inside the
// templates' own variation), then -1.6 points per 0.01 of distance,
// which puts the 80-point pass line at d ~= 0.21 — between clean and
// mediocre, where it belongs.
const MOTION_FULL_MARK_DISTANCE = 0.08;
const MOTION_POINTS_PER_DISTANCE = 160;
/** A different sign, however cleanly performed, is not this sign. */
const MOTION_WRONG_LABEL_CAP = 40;
/** One point below the pass line: right label, but the gate said no. */
const MOTION_UNGATED_CAP = 79;

export function scoreMotion(
  pred: Prediction | null,
  targetLabel: string,
  targetDist: number | null,
): SignScore {
  if (!pred || targetDist === null) {
    return { overall: 0, fingers: [], passed: false };
  }
  const closeness =
    100 -
    Math.max(0, targetDist - MOTION_FULL_MARK_DISTANCE) * MOTION_POINTS_PER_DISTANCE;
  let overall = Math.round(Math.max(0, closeness));
  if (pred.label !== targetLabel) {
    overall = Math.min(overall, MOTION_WRONG_LABEL_CAP);
  } else if (!gate(pred)) {
    // The right sign, but not convincing enough for Converse to accept
    // it as a token — it cannot be a Learn pass either.
    overall = Math.min(overall, MOTION_UNGATED_CAP);
  }
  return { overall, fingers: [], passed: overall >= 80 };
}
