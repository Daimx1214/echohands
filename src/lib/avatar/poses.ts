// Canonical pose library: ASL fingerspelling letters + the 30 launch word
// signs, expressed in the parametric hand model (see handModel.ts).
//
// HONESTY NOTE: these poses are hand-crafted approximations of the real
// signs. They are NOT recorded from a human signer. They drive the
// avatar and the Learn targets, and the recognizer's gallery mixes
// samples generated from them with prototypes measured on real signers
// (src/data/letter-means.json, src/data/word-means.json,
// src/data/word-templates.json) — see README.md and the About page for
// the measured real-hand accuracy and its limits. Real sessions
// recorded with the built-in Teach recorder are how real accuracy is
// built up further.
import type { FingerSpec, HandPoseSpec, ThumbSpec } from '../vision/handModel';

const f = (curl: number, spreadDeg = 0): FingerSpec => ({ curl, spreadDeg });
const T = (
  base: [number, number, number],
  dir: [number, number, number],
  curl: number,
): ThumbSpec => ({ base, dir, curl });

// Recurring thumb placements.
const tUp = T([-0.36, 0.3, 0.03], [-0.28, 1, 0.1], 0.15);
const tAcrossLow = T([-0.34, 0.22, 0.06], [1, 0.12, 0.18], 0.4);
const tAcrossFront = T([-0.33, 0.52, 0.14], [1, 0.05, 0.12], 0.3);
const tOut = T([-0.36, 0.4, 0], [-1, 0.3, 0], 0.05);
const tSide = T([-0.35, 0.38, 0.05], [-0.55, 0.65, 0.2], 0.3);

const pose = (
  index: FingerSpec,
  middle: FingerSpec,
  ring: FingerSpec,
  pinky: FingerSpec,
  thumb: ThumbSpec,
): HandPoseSpec => ({ index, middle, ring, pinky, thumb });

export const LETTER_POSES: Record<string, HandPoseSpec> = {
  A: pose(f(0.92), f(0.92), f(0.92), f(0.92), tUp),
  B: pose(f(0.02), f(0.02), f(0.02), f(0.02), tAcrossLow),
  C: pose(f(0.52), f(0.52), f(0.52), f(0.52), T([-0.36, 0.35, 0.05], [0.55, 0.35, 0.35], 0.5)),
  D: pose(f(0.3), f(0.95), f(0.95), f(0.95), T([-0.3, 0.3, 0.05], [-0.05, 1, 0.3], 0.35)),
  E: pose(f(1), f(1), f(1), f(1), T([-0.34, 0.18, 0.08], [1, 0.05, 0.22], 0.45)),
  F: pose(f(0.5), f(0.02), f(0.02), f(0.02), T([-0.32, 0.35, 0.06], [0.05, 0.85, 0.35], 0.4)),
  G: { ...pose(f(0.05), f(0.95), f(0.95), f(0.95), T([-0.33, 0.5, 0.1], [-0.1, 0.9, 0.45], 0.15)), tiltDeg: 70 },
  H: { ...pose(f(0.02, 2), f(0.02, -2), f(0.95), f(0.95), tAcrossLow), tiltDeg: 70 },
  I: pose(f(0.95), f(0.95), f(0.95), f(0.02), tAcrossFront),
  J: pose(f(0.95), f(0.95), f(0.95), f(0.02), tAcrossFront),
  K: pose(f(0.02, 6), f(0.02, -8), f(0.95), f(0.95), T([-0.18, 0.35, 0.1], [-0.05, 1, 0.2], 0.1)),
  L: pose(f(0.02), f(0.95), f(0.95), f(0.95), tOut),
  M: pose(f(0.98), f(0.98), f(0.98), f(0.95), T([-0.02, 0.28, -0.05], [0.15, 0.5, -0.05], 0.8)),
  N: pose(f(0.98), f(0.98), f(0.95), f(0.95), T([-0.14, 0.28, -0.05], [0.05, 0.55, -0.05], 0.8)),
  O: pose(f(0.7), f(0.7), f(0.7), f(0.7), T([-0.34, 0.4, 0.08], [0.45, 0.6, 0.3], 0.55)),
  P: { ...pose(f(0.02, 6), f(0.02, -8), f(0.95), f(0.95), T([-0.2, 0.55, 0.16], [0.35, 0.35, 0.3], 0.35)), tiltDeg: 160 },
  Q: { ...pose(f(0.05), f(0.95), f(0.95), f(0.95), T([-0.3, 0.3, 0.08], [0.35, 0.1, 0.4], 0.45)), tiltDeg: 160 },
  R: pose(f(0.02, 2), f(0.02, -13), f(0.95), f(0.95), tAcrossLow),
  S: pose(f(0.98), f(0.98), f(0.98), f(0.98), T([-0.33, 0.55, 0.15], [1, 0.08, 0.1], 0.3)),
  T: pose(f(0.98), f(0.98), f(0.98), f(0.98), T([-0.2, 0.5, 0.13], [-0.08, 1, 0.12], 0.15)),
  U: pose(f(0.02, 1), f(0.02, -1), f(0.95), f(0.95), tAcrossLow),
  V: pose(f(0.02, 9), f(0.02, -11), f(0.95), f(0.95), T([-0.33, 0.4, 0.12], [1, 0.1, 0.15], 0.35)),
  W: pose(f(0.02, 8), f(0.02, 0), f(0.02, -8), f(0.95), T([-0.2, 0.25, 0.1], [0.55, 0.35, 0.2], 0.4)),
  X: pose(f(0.55), f(0.95), f(0.95), f(0.95), T([-0.33, 0.42, 0.12], [1, 0.1, 0.15], 0.35)),
  Y: pose(f(0.95), f(0.95), f(0.95), f(0.02), tOut),
  Z: pose(f(0.02), f(0.95), f(0.95), f(0.95), tAcrossLow),
};

/**
 * ASL number signs 0-9 — same honesty note as the letters: hand-crafted
 * approximations in the parametric model, not recorded from a signer.
 * 1-5 are finger counts (3 includes the thumb); 6/7/8/9 are the
 * thumb-to-fingertip touches (pinky/ring/middle/index respectively);
 * 0 is the O handshape.
 */
export const NUMBER_POSES: Record<string, HandPoseSpec> = {
  '0': pose(f(0.72), f(0.72), f(0.72), f(0.72), T([-0.34, 0.4, 0.08], [0.45, 0.6, 0.3], 0.55)),
  '1': pose(f(0.02), f(0.95), f(0.95), f(0.95), tAcrossLow),
  '2': pose(f(0.02, 1), f(0.02, -1), f(0.95), f(0.95), tAcrossLow),
  '3': pose(f(0.02, 4), f(0.02, -4), f(0.95), f(0.95), tOut),
  '4': pose(f(0.02, 4), f(0.02, 1), f(0.02, -2), f(0.02, -6), T([-0.34, 0.2, 0.06], [1, 0.1, 0.2], 0.45)),
  '5': pose(f(0.02, 6), f(0.02, 2), f(0.02, -3), f(0.02, -8), tSide),
  '6': pose(f(0.02, 5), f(0.02, 1), f(0.02, -3), f(0.5), T([-0.3, 0.35, 0.12], [0.5, 0.35, 0.3], 0.5)),
  '7': pose(f(0.02, 5), f(0.02, 1), f(0.5), f(0.02, -6), T([-0.31, 0.35, 0.12], [0.42, 0.4, 0.3], 0.5)),
  '8': pose(f(0.02, 5), f(0.5), f(0.02, -2), f(0.02, -7), T([-0.32, 0.35, 0.12], [0.35, 0.45, 0.3], 0.5)),
  '9': pose(f(0.5), f(0.02, 2), f(0.02, -2), f(0.02, -7), T([-0.33, 0.38, 0.12], [0.3, 0.5, 0.3], 0.5)),
};

/** Static word-sign poses (also the base pose for motion words). */
export const WORD_POSES: Record<string, HandPoseSpec> = {
  hello: pose(f(0.04), f(0.04), f(0.04), f(0.04), tSide),
  goodbye: pose(f(0.05), f(0.05), f(0.05), f(0.05), tAcrossLow),
  yes: LETTER_POSES['S']!,
  no: pose(f(0.05), f(0.05), f(0.95), f(0.95), tOut),
  please: pose(f(0.06), f(0.06), f(0.06), f(0.06), tAcrossFront),
  thank_you: pose(f(0.08), f(0.08), f(0.08), f(0.08), tSide),
  sorry: LETTER_POSES['A']!,
  help: LETTER_POSES['A']!,
  // Real WLASL signers perform EMERGENCY with tense, half-curled hands
  // held up and shaking (measured fingertip profile ~[1.2-1.5] per
  // finger), not the wide-spread fingers this used to show (~[1.9-2.0])
  // — pose updated to the measured form, 2026-12-02.
  emergency: pose(f(0.45, 6), f(0.45, 2), f(0.45, -3), f(0.45, -9), tOut),
  doctor: pose(f(0.35), f(0.35), f(0.9), f(0.9), T([-0.3, 0.3, 0.1], [0.2, 0.5, 0.4], 0.3)),
  medicine: pose(f(0.75), f(0.5), f(0.75), f(0.75), T([-0.36, 0.38, 0.02], [-0.8, 0.4, 0.2], 0.2)),
  pain: pose(f(0.3), f(0.3, -4), f(0.85), f(0.85), T([-0.35, 0.35, 0.05], [-0.4, 0.8, 0.2], 0.3)),
  water: LETTER_POSES['W']!,
  food: pose(f(0.5), f(0.5), f(0.5), f(0.5), T([-0.3, 0.35, 0.1], [0.3, 0.7, 0.35], 0.45)),
  toilet: LETTER_POSES['T']!,
  family: LETTER_POSES['F']!,
  mother: pose(f(0.12, 8), f(0.12, 2), f(0.12, -4), f(0.12, -14), T([-0.36, 0.3, 0.03], [-0.3, 1, 0.08], 0.05)),
  father: pose(f(0.2, 5), f(0.2, 1), f(0.2, -3), f(0.2, -11), T([-0.36, 0.34, 0.03], [-0.45, 0.9, 0.05], 0.12)),
  friend: pose(f(0.62), f(0.9), f(0.9), f(0.9), T([-0.35, 0.4, 0.08], [-0.5, 0.6, 0.25], 0.35)),
  name: pose(f(0.03, 1), f(0.03, -1), f(0.9), f(0.9), T([-0.33, 0.42, 0.12], [1, 0.08, 0.12], 0.32)),
  me: pose(f(0.03), f(0.95), f(0.95), f(0.95), T([-0.25, 0.45, 0.14], [0.4, 0.3, 0.2], 0.5)),
  you: pose(f(0.03), f(0.95), f(0.95), f(0.95), T([-0.34, 0.35, 0.05], [-0.35, 1, 0.15], 0.1)),
  need: LETTER_POSES['X']!,
  want: pose(f(0.45, 6), f(0.45, 2), f(0.45, -3), f(0.45, -9), T([-0.35, 0.35, 0.08], [-0.2, 0.7, 0.3], 0.45)),
  where: LETTER_POSES['Z']!,
  when: pose(f(0.05), f(0.9), f(0.9), f(0.9), T([-0.3, 0.28, 0.08], [0.15, 0.6, 0.3], 0.5)),
  how_much: pose(f(0.35, 6), f(0.35, 2), f(0.35, -3), f(0.35, -8), T([-0.33, 0.3, 0.08], [0.2, 0.6, 0.3], 0.4)),
  call: LETTER_POSES['Y']!,
  home: pose(f(0.62), f(0.62), f(0.62), f(0.62), T([-0.3, 0.45, 0.12], [0.5, 0.4, 0.25], 0.5)),
  // Real SCHOOL is clapped with a fully open hand, thumb extended
  // (measured thumb profile ~1.56, not the tucked ~0.73 this had).
  school: pose(f(0.04, 1), f(0.04, 0), f(0.04, -1), f(0.04, -2), T([-0.36, 0.3, 0.03], [-0.3, 1, 0.08], 0.05)),
};

export interface MotionSpec {
  /** Keyframe poses, lerped in order. */
  poses: HandPoseSpec[];
  /** Keyframe wrist offsets (palm-scale units), lerped in order. */
  wristPath: Array<[number, number, number]>;
  durationMs: number;
}

function circlePath(radius: number, steps = 5): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / (steps - 1)) * Math.PI * 2;
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius, 0]);
  }
  return pts;
}

const flatWave = WORD_POSES['hello']!;
const fistS = LETTER_POSES['S']!;

export const LETTER_MOTIONS: Partial<Record<string, MotionSpec>> = {
  J: {
    poses: [LETTER_POSES['J']!],
    wristPath: [[0, 0, 0], [0.02, -0.2, 0], [-0.05, -0.32, 0], [-0.16, -0.3, 0], [-0.2, -0.16, 0]],
    durationMs: 800,
  },
  Z: {
    poses: [LETTER_POSES['Z']!],
    wristPath: [[-0.12, 0.12, 0], [0.13, 0.12, 0], [-0.12, -0.13, 0], [0.13, -0.13, 0]],
    durationMs: 800,
  },
};

export const WORD_MOTIONS: Partial<Record<string, MotionSpec>> = {
  hello: {
    poses: [flatWave],
    wristPath: [[0, 0, 0], [0.14, -0.04, 0], [0.28, -0.1, 0], [0.4, -0.14, 0]],
    durationMs: 700,
  },
  goodbye: {
    poses: [
      WORD_POSES['goodbye']!,
      pose(f(0.55), f(0.55), f(0.55), f(0.55), tAcrossLow),
      WORD_POSES['goodbye']!,
      pose(f(0.55), f(0.55), f(0.55), f(0.55), tAcrossLow),
    ],
    wristPath: [[0, 0, 0]],
    durationMs: 900,
  },
  yes: {
    poses: [fistS],
    wristPath: [[0, 0, 0], [0, -0.22, 0], [0, 0, 0], [0, -0.22, 0], [0, 0, 0]],
    durationMs: 800,
  },
  no: {
    poses: [
      WORD_POSES['no']!,
      pose(f(0.75), f(0.75), f(0.95), f(0.95), T([-0.32, 0.35, 0.06], [0.05, 0.85, 0.35], 0.4)),
    ],
    wristPath: [[0, 0, 0]],
    durationMs: 500,
  },
  please: {
    poses: [WORD_POSES['please']!],
    wristPath: circlePath(0.17),
    durationMs: 900,
  },
  thank_you: {
    poses: [WORD_POSES['thank_you']!],
    wristPath: [[0, 0, 0], [0, -0.06, 0.18], [0, -0.12, 0.34]],
    durationMs: 700,
  },
  sorry: {
    poses: [LETTER_POSES['A']!],
    wristPath: circlePath(0.14),
    durationMs: 900,
  },
  help: {
    poses: [LETTER_POSES['A']!],
    wristPath: [[0, -0.15, 0], [0, 0.05, 0], [0, 0.22, 0]],
    durationMs: 700,
  },
  family: {
    poses: [LETTER_POSES['F']!],
    wristPath: circlePath(0.3),
    durationMs: 1100,
  },
  need: {
    poses: [LETTER_POSES['X']!],
    wristPath: [[0, 0.1, 0], [0, -0.05, 0], [0, -0.2, 0]],
    durationMs: 600,
  },
  where: {
    poses: [LETTER_POSES['Z']!],
    wristPath: [[-0.11, 0, 0], [0.11, 0, 0], [-0.11, 0, 0], [0.11, 0, 0], [0, 0, 0]],
    durationMs: 800,
  },
};
