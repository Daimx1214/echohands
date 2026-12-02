// Starter gallery generator.
//
// LETTERS are built from REAL data since 2026-12-02: the canonical pose
// of each letter is the per-letter mean of 53-155 real MediaPipe
// HandLandmarker samples (ASLNow fingerspelling dataset, MIT — see
// src/data/letter-means.json and scripts/realdata/derive-means.test.ts),
// varied with the augmentation recipe from spec 9.2 (mirror, ±10°
// rotation, ±8% scale, landmark jitter shaped by the real per-landmark
// std) and split into 4 "sessions" with different jitter profiles so
// the benchmark can hold out a whole session instead of leaking
// near-duplicates into the test set. Why: measured against real hands,
// the previous gallery — canonical poses from the parametric hand
// model — was the closest match for its own letter in only 6 of 24
// letters (real-hand top-1 accuracy 25.9%, gated-wrong 65.3%). The
// authored poses remain in poses.ts: they still drive the avatar and
// the Learn targets. Only the recognizer's letter gallery changed.
//
// WORD signs are still synthetic (no public landmark dataset covers
// this app's word vocabulary): canonical poses from the parametric hand
// model, same augmentation. What the synthetic side measures: pipeline
// consistency (can the normalizer + kNN/DTW recover the intended class
// under augmentation?). Real-hand accuracy for letters is measured by
// the harness in scripts/realdata/ against the held-out half of the
// dataset; word-sign accuracy on real hands remains unmeasured.
import { lerpPose, poseToLandmarks, type HandPoseSpec } from '../lib/vision/handModel';
import { motionVector, normalize, palmScale } from '../lib/vision/normalize';
import type { Landmark } from '../lib/vision/types';
import { LETTER_MOTIONS, LETTER_POSES, WORD_MOTIONS, WORD_POSES } from '../lib/avatar/poses';
import letterMeansData from './letter-means.json';
import signsData from './signs.json';

interface LetterMean {
  n: number;
  mean: number[][];
  std: number[][];
}

/** Canonical letter poses measured from real hands (model space, wrist
 *  at origin, palm scale 1 — the same space poseToLandmarks produces). */
const LETTER_MEANS = letterMeansData as unknown as Record<string, LetterMean>;

/** How much of the measured per-landmark spread to re-inject as
 *  augmentation jitter around a real mean pose. The measured std also
 *  contains between-person shape differences the rigid transform does
 *  not model, so the full std would over-disperse the class; 0.6 keeps
 *  the gallery's spread inside what the held-out real data shows. */
const MEAN_JITTER_K = 0.6;

export interface StaticSample {
  label: string;
  kind: 'letter' | 'word';
  session: number;
  vector: Float32Array;
}

export interface MotionSample {
  label: string;
  kind: 'letter' | 'word';
  session: number;
  seq: Float32Array[];
}

/** Deterministic PRNG so the gallery (and benchmark) is reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CONFUSABLE = new Set(['M', 'N', 'T', 'U', 'V', 'R', 'K', 'P', 'G', 'H', 'I', 'S', 'A', 'D']);

interface SessionProfile {
  rotationDeg: number;
  tiltDeg: number;
  landmarkJitter: number;
  poseJitter: number;
}

const SESSIONS: SessionProfile[] = [
  { rotationDeg: 6, tiltDeg: 4, landmarkJitter: 0.006, poseJitter: 0.03 },
  { rotationDeg: 10, tiltDeg: 7, landmarkJitter: 0.01, poseJitter: 0.04 },
  { rotationDeg: 8, tiltDeg: 5, landmarkJitter: 0.008, poseJitter: 0.035 },
  { rotationDeg: 10, tiltDeg: 8, landmarkJitter: 0.01, poseJitter: 0.045 }, // held-out style
];

function jitterPose(spec: HandPoseSpec, rng: () => number, amount: number): HandPoseSpec {
  const j = (v: number, a: number) => v + (rng() * 2 - 1) * a;
  const finger = (fg: HandPoseSpec['index']) => ({
    curl: Math.max(0, Math.min(1.05, j(fg.curl, amount))),
    spreadDeg: j(fg.spreadDeg ?? 0, 2.5),
  });
  return {
    index: finger(spec.index),
    middle: finger(spec.middle),
    ring: finger(spec.ring),
    pinky: finger(spec.pinky),
    tiltDeg: spec.tiltDeg !== undefined ? spec.tiltDeg + (rng() * 2 - 1) * 4 : undefined,
    thumb: {
      base: [
        j(spec.thumb.base[0], 0.015),
        j(spec.thumb.base[1], 0.015),
        j(spec.thumb.base[2], 0.01),
      ],
      dir: [
        j(spec.thumb.dir[0], 0.05),
        j(spec.thumb.dir[1], 0.05),
        j(spec.thumb.dir[2], 0.05),
      ],
      curl: Math.max(0, Math.min(1, j(spec.thumb.curl, 0.05))),
    },
  };
}

function rigidTransform(
  lm: Landmark[],
  rng: () => number,
  profile: SessionProfile,
): { lm: Landmark[]; handedness: 'Left' | 'Right' } {
  const handedness: 'Left' | 'Right' = rng() < 0.5 ? 'Left' : 'Right';
  const mirror = handedness === 'Left' ? -1 : 1;
  const rz = ((rng() * 2 - 1) * profile.rotationDeg * Math.PI) / 180;
  const rx = ((rng() * 2 - 1) * profile.tiltDeg * Math.PI) / 180;
  const ry = ((rng() * 2 - 1) * profile.tiltDeg * Math.PI) / 180;
  const scale = 0.92 + rng() * 0.16;
  const tx = (rng() * 2 - 1) * 0.4;
  const ty = (rng() * 2 - 1) * 0.4;
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const out = lm.map((p) => {
    let x = p.x * mirror;
    let y = p.y;
    let z = p.z;
    // Rz
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    // Rx
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    // Ry
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    return { x: x * scale + tx, y: y * scale + ty, z: z * scale };
  });
  return { lm: out, handedness };
}

function jitterLandmarks(lm: Landmark[], rng: () => number, amount: number): Landmark[] {
  return lm.map((p) => ({
    x: p.x + (rng() * 2 - 1) * amount,
    y: p.y + (rng() * 2 - 1) * amount,
    z: p.z + (rng() * 2 - 1) * amount,
  }));
}

function makeStaticVector(
  spec: HandPoseSpec,
  rng: () => number,
  profile: SessionProfile,
): Float32Array {
  const jittered = jitterPose(spec, rng, profile.poseJitter);
  const raw = poseToLandmarks(jittered);
  const { lm, handedness } = rigidTransform(raw, rng, profile);
  return normalize(jitterLandmarks(lm, rng, profile.landmarkJitter), handedness);
}

/** A static sample around a REAL canonical pose: per-landmark jitter
 *  drawn from the spread actually measured on real hands, then the same
 *  rigid transform + landmark jitter the synthetic path applies.
 *  (An earlier revision rotated half of P/Q's samples ~170° to cover
 *  the canonical downward orientation, which this dataset's signers
 *  never used — measured on held-out data it collapsed Q from 12.5%
 *  to 4.2% top-1 by splitting the class, so it was reverted. The
 *  recognizer matches the orientations real signers in the data
 *  actually used; canonical downward P/Q remain a data gap, not
 *  something to fake with rotations.) */
function makeStaticVectorFromMean(
  entry: LetterMean,
  rng: () => number,
  profile: SessionProfile,
): Float32Array {
  const raw: Landmark[] = entry.mean.map((m, i) => {
    const sd = entry.std[i]!;
    return {
      x: m[0]! + (rng() * 2 - 1) * sd[0]! * MEAN_JITTER_K,
      y: m[1]! + (rng() * 2 - 1) * sd[1]! * MEAN_JITTER_K,
      z: m[2]! + (rng() * 2 - 1) * sd[2]! * MEAN_JITTER_K,
    };
  });
  const { lm, handedness } = rigidTransform(raw, rng, profile);
  return normalize(jitterLandmarks(lm, rng, profile.landmarkJitter), handedness);
}

const STATIC_WORD_IDS = (signsData as Array<{ id: string; kind: string }>)
  .filter((s) => s.kind === 'static')
  .map((s) => s.id);
const MOTION_WORD_IDS = (signsData as Array<{ id: string; kind: string }>)
  .filter((s) => s.kind === 'motion')
  .map((s) => s.id);

export const LETTER_LABELS = Object.keys(LETTER_POSES).filter((l) => l !== 'J' && l !== 'Z');
export const STATIC_WORD_LABELS = STATIC_WORD_IDS.map((id) =>
  id.toUpperCase().replace(/_/g, ' '),
);
export const MOTION_LABELS = [
  ...Object.keys(LETTER_MOTIONS),
  ...MOTION_WORD_IDS.map((id) => id.toUpperCase().replace(/_/g, ' ')),
];

function glossToPoseId(gloss: string): string {
  return gloss.toLowerCase().replace(/ /g, '_');
}

let staticCache: StaticSample[] | null = null;

export function buildStaticGallery(): StaticSample[] {
  if (staticCache) return staticCache;
  const samples: StaticSample[] = [];
  SESSIONS.forEach((profile, session) => {
    const rng = mulberry32(1000 + session * 77);
    // Letters: 16 per session = 64 per class; confusable pairs get 2x (spec 7.3).
    for (const letter of LETTER_LABELS) {
      const spec = LETTER_POSES[letter]!;
      const mean = LETTER_MEANS[letter];
      const count = CONFUSABLE.has(letter) ? 32 : 16;
      for (let i = 0; i < count; i++) {
        samples.push({
          label: letter,
          kind: 'letter',
          session,
          // Real canonical pose when measured data exists for the
          // letter; the authored pose remains only as a fallback.
          vector: mean
            ? makeStaticVectorFromMean(mean, rng, profile)
            : makeStaticVector(spec, rng, profile),
        });
      }
    }
    // Static word signs: 12 per session = 48 per class.
    for (const gloss of STATIC_WORD_LABELS) {
      const spec = WORD_POSES[glossToPoseId(gloss)]!;
      for (let i = 0; i < 12; i++) {
        samples.push({
          label: gloss,
          kind: 'word',
          session,
          vector: makeStaticVector(spec, rng, profile),
        });
      }
    }
  });
  staticCache = samples;
  return samples;
}

function sampleMotionSequence(
  motion: { poses: HandPoseSpec[]; wristPath: Array<[number, number, number]> },
  rng: () => number,
  profile: SessionProfile,
): Float32Array[] {
  const FRAMES = 24;
  // One rigid transform for the whole sequence (the signer does not teleport).
  const probe = poseToLandmarks(motion.poses[0]!);
  const { handedness } = rigidTransform(probe, rng, profile);
  const mirror = handedness === 'Left' ? -1 : 1;
  const rz = ((rng() * 2 - 1) * profile.rotationDeg * Math.PI) / 180;
  const scale = 0.92 + rng() * 0.16;
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const warp = 0.85 + rng() * 0.3; // speed variation

  const rawFrames: Landmark[][] = [];
  for (let i = 0; i < FRAMES; i++) {
    const tLinear = i / (FRAMES - 1);
    const t = Math.pow(tLinear, warp);
    const pose = interpolateKeyframes(motion.poses, t);
    const wrist = interpolatePath(motion.wristPath, t);
    const jittered = jitterPose(pose, rng, profile.poseJitter * 0.6);
    const lm = poseToLandmarks(jittered).map((p) => ({
      x: p.x + wrist[0],
      y: p.y + wrist[1],
      z: p.z + wrist[2],
    }));
    const transformed = lm.map((p) => {
      const x = p.x * mirror;
      const y = p.y;
      return {
        x: (x * cz - y * sz) * scale,
        y: (x * sz + y * cz) * scale,
        z: p.z * scale,
      };
    });
    rawFrames.push(jitterLandmarks(transformed, rng, profile.landmarkJitter));
  }
  const first = rawFrames[0]!;
  const origin = first[0]!;
  const scalePalm = palmScale(first);
  return rawFrames.map((lm) => motionVector(lm, handedness, origin, scalePalm));
}

function interpolateKeyframes(poses: HandPoseSpec[], t: number): HandPoseSpec {
  if (poses.length === 1) return poses[0]!;
  const pos = t * (poses.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(poses.length - 1, lo + 1);
  return lerpPose(poses[lo]!, poses[hi]!, pos - lo);
}

function interpolatePath(
  path: Array<[number, number, number]>,
  t: number,
): [number, number, number] {
  if (path.length === 1) return path[0]!;
  const pos = t * (path.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(path.length - 1, lo + 1);
  const fr = pos - lo;
  const a = path[lo]!;
  const b = path[hi]!;
  return [
    a[0] + (b[0] - a[0]) * fr,
    a[1] + (b[1] - a[1]) * fr,
    a[2] + (b[2] - a[2]) * fr,
  ];
}

let motionCache: MotionSample[] | null = null;

export function buildMotionGallery(): MotionSample[] {
  if (motionCache) return motionCache;
  const samples: MotionSample[] = [];
  const defs: Array<{ label: string; kind: 'letter' | 'word'; motion: { poses: HandPoseSpec[]; wristPath: Array<[number, number, number]> } }> = [];
  for (const [letter, m] of Object.entries(LETTER_MOTIONS)) {
    if (m) defs.push({ label: letter, kind: 'letter', motion: m });
  }
  for (const gloss of MOTION_LABELS) {
    const m = WORD_MOTIONS[glossToPoseId(gloss)];
    if (m) defs.push({ label: gloss, kind: 'word', motion: m });
  }
  SESSIONS.forEach((profile, session) => {
    const rng = mulberry32(5000 + session * 131);
    for (const def of defs) {
      // 6 sequences per session = 24 templates per class (spec: >= 10).
      for (let i = 0; i < 6; i++) {
        samples.push({
          label: def.label,
          kind: def.kind,
          session,
          seq: sampleMotionSequence(def.motion, rng, profile),
        });
      }
    }
  });
  motionCache = samples;
  return samples;
}
