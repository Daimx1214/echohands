// Landmark normalization — spec section 7.2. This is where accuracy comes
// from: every classifier sees only vectors produced here.
//  - origin: wrist (landmark 0) moved to (0,0,0)
//  - scale: wrist -> middle-finger MCP (landmark 9) distance becomes 1
//  - mirror: a left hand is flipped so one gallery serves both hands
//  - rotation: wrist -> middle-MCP vector aligned to vertical, clamped to
//    ±30° so gross orientation (which carries meaning) is preserved
// Output (spec 8.1): Float32Array of length 68 =
//   21 landmarks x 3 coords (63) + 5 fingertip-to-wrist distances.
import type { Landmark } from './types';

export const FEATURE_LENGTH = 68;

const MAX_ALIGN_DEG = 30;

export function normalize(lm: Landmark[], handedness: 'Left' | 'Right'): Float32Array {
  const out = new Float32Array(FEATURE_LENGTH);
  if (lm.length !== 21) return out;

  const wrist = lm[0]!;
  const mirror = handedness === 'Left' ? -1 : 1;

  // Translate to wrist origin, mirror if left, then measure palm scale.
  const pts: Array<[number, number, number]> = lm.map((p) => [
    (p.x - wrist.x) * mirror,
    p.y - wrist.y,
    p.z - wrist.z,
  ]);
  const mcp = pts[9]!;
  const scale = Math.hypot(mcp[0], mcp[1], mcp[2]) || 1;
  for (const p of pts) {
    p[0] /= scale;
    p[1] /= scale;
    p[2] /= scale;
  }

  // Rotation alignment in the XY plane: the wrist->middle-MCP vector sits at
  // "Y-angle" atan2(x, y); a standard rotation by +angle brings it to +Y
  // (rotating by -angle would double the tilt instead). Clamped to ±30°.
  const v = pts[9]!;
  const angle = Math.atan2(v[0], v[1]); // 0 when pointing straight up (+Y)
  const maxA = (MAX_ALIGN_DEG * Math.PI) / 180;
  const clamped = Math.max(-maxA, Math.min(maxA, angle));
  const c = Math.cos(clamped);
  const s = Math.sin(clamped);
  for (const p of pts) {
    const x = p[0] * c - p[1] * s;
    const y = p[0] * s + p[1] * c;
    p[0] = x;
    p[1] = y;
  }

  for (let i = 0; i < 21; i++) {
    const p = pts[i]!;
    out[i * 3] = p[0];
    out[i * 3 + 1] = p[1];
    out[i * 3 + 2] = p[2];
  }
  // Fingertip-to-wrist distances (wrist is the origin after translation).
  const tips = [4, 8, 12, 16, 20];
  for (let k = 0; k < 5; k++) {
    const p = pts[tips[k]!]!;
    out[63 + k] = Math.hypot(p[0], p[1], p[2]);
  }
  return out;
}

/**
 * A motion frame: the 68-dim normalized feature vector plus the wrist's own
 * trajectory (delta from the sequence's first wrist position, in palm-scale
 * units). Wrist-origin normalization erases where the hand travelled, and
 * motion signs live exactly there — so DTW sequences carry both.
 */
export function motionVector(
  lm: Landmark[],
  handedness: 'Left' | 'Right',
  wristOrigin: Landmark,
  palmScale: number,
): Float32Array {
  const base = normalize(lm, handedness);
  const out = new Float32Array(FEATURE_LENGTH + 3);
  out.set(base);
  const mirror = handedness === 'Left' ? -1 : 1;
  const s = palmScale || 1;
  out[FEATURE_LENGTH] = ((lm[0]!.x - wristOrigin.x) * mirror) / s;
  out[FEATURE_LENGTH + 1] = (lm[0]!.y - wristOrigin.y) / s;
  out[FEATURE_LENGTH + 2] = (lm[0]!.z - wristOrigin.z) / s;
  return out;
}

/** Palm scale of a raw landmark set (wrist -> landmark 9 distance). */
export function palmScale(lm: Landmark[]): number {
  if (lm.length !== 21) return 1;
  const w = lm[0]!;
  const m = lm[9]!;
  return Math.hypot(m.x - w.x, m.y - w.y, m.z - w.z) || 1;
}

/** Resample a sequence to exactly n frames by linear interpolation. */
export function resampleSequence(seq: Float32Array[], n: number): Float32Array[] {
  if (seq.length === 0) return [];
  if (seq.length === 1) {
    return Array.from({ length: n }, () => new Float32Array(seq[0]!));
  }
  const out: Float32Array[] = [];
  for (let i = 0; i < n; i++) {
    const pos = (i / (n - 1)) * (seq.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(seq.length - 1, lo + 1);
    const frac = pos - lo;
    const a = seq[lo]!;
    const b = seq[hi]!;
    const v = new Float32Array(a.length);
    for (let d = 0; d < a.length; d++) {
      v[d] = a[d]! + (b[d]! - a[d]!) * frac;
    }
    out.push(v);
  }
  return out;
}
