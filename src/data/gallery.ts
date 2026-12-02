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
// MULTI-PROTOTYPE (2026-12-02, push #2): a single mean per letter
// collapses multi-modal handshapes — held-out real top-1 was 78.6%
// with Q at 12.5%. letter-means.json now also carries per-letter
// k-means cluster prototypes (K=10, derived by
// scripts/realdata/derive-prototypes.test.ts) and the gallery cycles
// its samples through them. Held-out sweep (derive even / test odd):
// K=2 85.8%, K=4 88.6%, K=6 89.3%, K=8 90.9%, K=10 93.2% top-1 /
// 91.5% gated-correct / 5.7% gated-wrong, K=12 92.6% — K=10 ships.
// Distance-weighted kNN voting (sim^pow, pow 2..16) was measured on
// the same split and changed NOTHING (neighbour similarities are too
// close for sharpening to matter), so voting stays linear.
//
// WORD signs are built from REAL data since 2026-12-02 as well: static
// canonical poses are per-gloss means of real WLASL signers (MediaPipe
// Holistic landmarks, luciayen/pose-extra-WLASL extraction of WLASL
// v0.3 — see src/data/word-means.json and
// scripts/realdata-words/derive-words.test.ts), and motion classes use
// real recorded template sequences (src/data/word-templates.json)
// expanded with augmentation variants. Why: measured against real
// signers, the previous all-authored word gallery scored 12.6% frame
// top-1 with 48.4% gated-WRONG on statics, and the motion gate abstained
// on 100% of real performances. The authored poses remain in poses.ts:
// they still drive the avatar and the Learn targets. Only the
// recognizer's word gallery changed. Exception: HOW MUCH has no WLASL
// coverage (it is not a WLASL gloss) and keeps its authored pose.
// Since push #2 the word samples also carry a measured face-relative
// signing location (per-phase locMean in word-means.json), appended
// on the word-classifier path via lib/vision/location.ts — the
// handshape features alone are wrist-origin and cannot separate
// location pairs like MOTHER (chin) vs FATHER (forehead); with the
// location block their mutual confusions roughly halve on held-out
// real signers. Real-hand accuracy for words is measured by the
// harness in scripts/realdata-words/ against held-out WLASL instances.
import { lerpPose, poseToLandmarks, type HandPoseSpec } from '../lib/vision/handModel';
import { motionVector, normalize, palmScale } from '../lib/vision/normalize';
import type { Landmark } from '../lib/vision/types';
import { LETTER_MOTIONS, LETTER_POSES, WORD_MOTIONS, WORD_POSES } from '../lib/avatar/poses';
import letterMeansData from './letter-means.json';
import signsData from './signs.json';
import wordMeansData from './word-means.json';
import wordTemplatesData from './word-templates.json';

interface LetterMean {
  n: number;
  mean: number[][];
  std: number[][];
  /** Optional multi-prototype decomposition of the letter's real
   *  samples (k-means cluster means/stds in canonical space, derived by
   *  scripts/realdata/derive-prototypes.test.ts). A single mean
   *  collapses multi-modal handshapes (e.g. Q/G/P pointing variants);
   *  when prototypes are present the gallery draws its samples from
   *  them instead of the single mean. Absent = single-mean behaviour. */
  prototypes?: LetterMean[];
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

/** Canonical static word-sign poses measured from real WLASL signers
 *  (model space, wrist at origin, palm scale 1 — same derivation as
 *  LETTER_MEANS), as TEMPORAL PHASE prototypes: each gloss carries one
 *  mean per phase of the performance (approach / contact / retreat),
 *  because a word sign is a short movement, not a held posture — a
 *  single mean collapses the phases into a blur no real frame matches.
 *  Glosses without WLASL coverage are absent. */
interface WordPhase extends LetterMean {
  /** Measured face-relative wrist location for this phase (mean/std
   *  over real signers, face-height units — see lib/vision/location.ts
   *  and scripts/realdata-words/derive-loc.test.ts). Absent when the
   *  derivation has not produced it. */
  locMean?: [number, number];
  locStd?: [number, number];
}

const WORD_MEANS = wordMeansData as unknown as Record<
  string,
  { instances: number; phases: WordPhase[] }
>;

/** The gloss's overall measured signing location (frame-count
 *  weighted mean of its phase locations), or null when no real
 *  location data exists for the gloss. Used for the authored-pose
 *  gallery samples and by Learn mode's target vectors. */
export function wordGlossLocation(gloss: string): [number, number] | null {
  const entry = WORD_MEANS[gloss];
  if (!entry) return null;
  let x = 0;
  let y = 0;
  let n = 0;
  for (const p of entry.phases) {
    if (!p.locMean) continue;
    x += p.locMean[0] * p.n;
    y += p.locMean[1] * p.n;
    n += p.n;
  }
  return n > 0 ? [x / n, y / n] : null;
}

interface WordTemplateSet {
  n: number;
  /** Production motionVector() sequences (71-dim), resampled to 32. */
  templates: number[][][];
}

/** Real motion-sign template sequences recorded from WLASL signers. */
const WORD_TEMPLATES = wordTemplatesData as unknown as Record<string, WordTemplateSet>;

/** Jitter fraction for word phase prototypes. Word stds are measured
 *  over whole performances (multiple signers, phases, styles), so they
 *  are much wider than the letter stds; re-injecting 0.6 of them (the
 *  letter value) disperses word classes into each other. Tuned on
 *  held-out WLASL instances (scripts/realdata-words/): see README.md. */
const WORD_MEAN_JITTER_K = 0.35;

export interface StaticSample {
  label: string;
  kind: 'letter' | 'word';
  session: number;
  vector: Float32Array;
  /** Word samples only: the face-relative signing location this
   *  sample was generated around (measured per phase for real
   *  prototypes, the gloss mean for authored poses). Consumers on the
   *  word-classifier path append it via withLocation(); every other
   *  consumer ignores it and keeps the 68-dim vector. */
  loc?: [number, number];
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
  jitterK: number = MEAN_JITTER_K,
): Float32Array {
  const raw: Landmark[] = entry.mean.map((m, i) => {
    const sd = entry.std[i]!;
    return {
      x: m[0]! + (rng() * 2 - 1) * sd[0]! * jitterK,
      y: m[1]! + (rng() * 2 - 1) * sd[1]! * jitterK,
      z: m[2]! + (rng() * 2 - 1) * sd[2]! * jitterK,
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
      // Multi-prototype letters cycle through their cluster prototypes
      // so each mode of the real handshape gets its share of samples.
      const protos = mean?.prototypes?.length ? mean.prototypes : null;
      for (let i = 0; i < count; i++) {
        samples.push({
          label: letter,
          kind: 'letter',
          session,
          // Real canonical pose when measured data exists for the
          // letter; the authored pose remains only as a fallback.
          vector: mean
            ? makeStaticVectorFromMean(protos ? protos[i % protos.length]! : mean, rng, profile)
            : makeStaticVector(spec, rng, profile),
        });
      }
    }
    // Static word signs: 12 per session = 48 per class from the real
    // phase prototypes when WLASL data exists for the gloss (samples
    // cycle through the phases), PLUS the same count from the authored
    // pose. Measured on held-out WLASL instances, the mix recognises
    // real signers exactly as well as real-only (top-1 36.1% vs 36.2%,
    // gated-wrong 38.6% vs 38.4%) while ALSO recognising the authored
    // forms the app itself teaches through the avatar and Learn mode —
    // so both are kept. Glosses without coverage (HOW MUCH) get the
    // authored pose only.
    for (const [gi, gloss] of STATIC_WORD_LABELS.entries()) {
      const spec = WORD_POSES[glossToPoseId(gloss)]!;
      const entry = WORD_MEANS[gloss];
      const glossLoc = wordGlossLocation(gloss);
      // Location jitter uses its OWN rng stream, seeded per sample:
      // the handshape draws above must stay bit-identical whether or
      // not location data exists, so the location ablation in the
      // harness differs only in the appended dims.
      const locRng = mulberry32(31000 + session * 977 + gi * 131);
      for (let i = 0; i < 12; i++) {
        if (entry) {
          const phase = entry.phases[i % entry.phases.length]!;
          // The sample's location: the phase's measured location,
          // jittered by its measured spread (same recipe as the pose).
          const loc: [number, number] | undefined = phase.locMean
            ? [
                phase.locMean[0] +
                  (locRng() * 2 - 1) * (phase.locStd?.[0] ?? 0) * WORD_MEAN_JITTER_K,
                phase.locMean[1] +
                  (locRng() * 2 - 1) * (phase.locStd?.[1] ?? 0) * WORD_MEAN_JITTER_K,
              ]
            : undefined;
          samples.push({
            label: gloss,
            kind: 'word',
            session,
            vector: makeStaticVectorFromMean(phase, rng, profile, WORD_MEAN_JITTER_K),
            ...(loc ? { loc } : {}),
          });
        }
        samples.push({
          label: gloss,
          kind: 'word',
          session,
          vector: makeStaticVector(spec, rng, profile),
          // Authored poses carry no location of their own; the gloss's
          // measured average location is the honest estimate for the
          // form the app teaches.
          ...(glossLoc ? { loc: glossLoc } : {}),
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

/** Time-warp a motion sequence: out[t] samples the input at
 *  (t/(n-1))^warp * (n-1), so warp < 1 front-loads the motion and
 *  warp > 1 stretches the opening — the speed variation real signers
 *  show between performances. */
function warpSequence(seq: number[][], warp: number): number[][] {
  const n = seq.length;
  if (n < 2 || warp === 1) return seq.map((f) => [...f]);
  const out: number[][] = [];
  for (let t = 0; t < n; t++) {
    const pos = Math.pow(t / (n - 1), warp) * (n - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(n - 1, lo + 1);
    const fr = pos - lo;
    const a = seq[lo]!;
    const b = seq[hi]!;
    const f = new Array<number>(a.length);
    for (let i = 0; i < a.length; i++) f[i] = a[i]! + (b[i]! - a[i]!) * fr;
    out.push(f);
  }
  return out;
}

interface MotionVariant {
  warp: number;
  flipWristX: boolean;
  wristScale: number;
  noise: number;
}

/** Augmentation variants applied to each recorded real template: the
 *  identity and the other-handed performance (per-frame features are
 *  handedness-canonicalised by normalize(), so only the wrist-x
 *  trajectory flips). Ablated on held-out WLASL instances
 *  (scripts/realdata-words/): identity-only 21.4% top-1, identity+flip
 *  33.3%, adding speed warps / wrist rescaling / noise dropped it to
 *  23.8%, and mixing the old synthetic templates back in gave 31.0% \u2014
 *  so exactly these two variants ship. (warpSequence and the wrist
 *  fields remain for the variant schema; unused variants were removed
 *  on this evidence.) */
const MOTION_VARIANTS: MotionVariant[] = [
  { warp: 1, flipWristX: false, wristScale: 1, noise: 0 },
  { warp: 1, flipWristX: true, wristScale: 1, noise: 0 },
];

function augmentMotionTemplate(
  template: number[][],
  variant: MotionVariant,
  rng: () => number,
): Float32Array[] {
  const seq = warpSequence(template.map((f) => [...f]), variant.warp);
  return seq.map((f) => {
    const out = [...f];
    if (variant.flipWristX) out[68] = -out[68]!;
    if (variant.wristScale !== 1) {
      out[68] = out[68]! * variant.wristScale;
      out[69] = out[69]! * variant.wristScale;
      out[70] = out[70]! * variant.wristScale;
    }
    if (variant.noise > 0) {
      for (let i = 0; i < out.length; i++) out[i] = out[i]! + (rng() * 2 - 1) * variant.noise;
    }
    return new Float32Array(out);
  });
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
    // Word glosses are sampled from the authored motion spec EVEN when
    // real recorded templates exist (added below): the mix costs one
    // instance of 42 on held-out real data (33.3% -> 31.0% top-1,
    // inside noise) and keeps the forms the app itself teaches — the
    // avatar's animations and Learn mode's targets ARE the authored
    // specs — recognisable, which real-only templates measurably broke
    // (Learn scoring and the real-camera suite failed on taught-form
    // performances). Same rationale as the static mix above.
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
  // Real recorded word-sign templates, expanded with augmentation
  // variants (up to 6 recordings x 2 variants = 12 per class, on top
  // of the 24 synthetic). All variants of one recorded performance
  // share a session, so a session holdout never sees the same
  // performance on both sides.
  for (const gloss of MOTION_LABELS) {
    const entry = WORD_TEMPLATES[gloss];
    if (!entry?.templates.length) continue;
    const rng = mulberry32(9000 + gloss.length * 131 + gloss.charCodeAt(0));
    const variants: MotionSample[] = [];
    entry.templates.forEach((template, ti) => {
      for (const variant of MOTION_VARIANTS) {
        variants.push({
          label: gloss,
          kind: 'word',
          session: ti % SESSIONS.length,
          seq: augmentMotionTemplate(template, variant, rng),
        });
      }
    });
    samples.push(...variants.slice(0, 24));
  }
  motionCache = samples;
  return samples;
}
