// Parametric 21-point hand model.
//
// One model drives three things, so they can never drift apart:
//  1. the synthetic starter gallery (classifiers),
//  2. the avatar's hand poses,
//  3. Learn-mode target skeletons.
//
// A pose is described per finger by a curl amount (0 = straight, 1 = fully
// curled) and a spread angle, plus a thumb placement. Forward kinematics turn
// that into MediaPipe-ordered landmarks. Coordinates are model units where
// wrist -> middle-finger MCP ≈ 1 (the same scale normalize() produces).
import type { Landmark } from './types';

export interface FingerSpec {
  /** 0 = fully extended, 1 = fully curled into the palm. */
  curl: number;
  /** Degrees of sideways spread from the finger's natural direction. */
  spreadDeg?: number;
}

export interface ThumbSpec {
  /** Base position (model units, wrist at origin, right hand). */
  base: [number, number, number];
  /** Initial direction the thumb points before curl is applied. */
  dir: [number, number, number];
  /** 0 = straight, 1 = fully curled. */
  curl: number;
}

export interface HandPoseSpec {
  index: FingerSpec;
  middle: FingerSpec;
  ring: FingerSpec;
  pinky: FingerSpec;
  thumb: ThumbSpec;
  /**
   * In-plane orientation of the whole hand, degrees clockwise from fingers
   * up. ASL uses orientation as a meaning cue (H and G point sideways, P
   * and Q point down); the normalizer only corrects ±30 degrees, so these
   * tilts survive as features.
   */
  tiltDeg?: number;
}

const DEG = Math.PI / 180;

// Knuckle (MCP) base positions for a right hand, fingers along +Y.
const MCP_BASE: Record<'index' | 'middle' | 'ring' | 'pinky', [number, number, number]> = {
  index: [-0.3, 0.97, 0],
  middle: [-0.1, 1.0, 0],
  ring: [0.1, 0.97, 0],
  pinky: [0.28, 0.88, 0],
};

const FINGER_LENGTHS: Record<'index' | 'middle' | 'ring' | 'pinky', [number, number, number]> = {
  index: [0.44, 0.29, 0.21],
  middle: [0.48, 0.32, 0.22],
  ring: [0.44, 0.3, 0.21],
  pinky: [0.36, 0.24, 0.18],
};

const NATURAL_SPREAD: Record<'index' | 'middle' | 'ring' | 'pinky', number> = {
  index: 5,
  middle: 0,
  ring: -5,
  pinky: -11,
};

type Vec = [number, number, number];

function norm(v: Vec): Vec {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** Rotate a direction around the X axis (finger flexion happens in the YZ plane). */
function flex(dir: Vec, deg: number): Vec {
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [dir[0], dir[1] * c - dir[2] * s, dir[1] * s + dir[2] * c];
}

/** Rotate a direction around the Z axis (finger spread, in the XY plane). */
function spread(dir: Vec, deg: number): Vec {
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c, dir[2]];
}

function fingerPoints(
  finger: 'index' | 'middle' | 'ring' | 'pinky',
  spec: FingerSpec,
): Landmark[] {
  const base = MCP_BASE[finger];
  const lengths = FINGER_LENGTHS[finger];
  const spreadDeg = NATURAL_SPREAD[finger] + (spec.spreadDeg ?? 0);
  let dir = spread([0, 1, 0], spreadDeg);
  // Joint flexion grows down the finger: MCP < PIP < DIP contribution.
  const jointFlex = [spec.curl * 78, spec.curl * 88, spec.curl * 52];
  const points: Landmark[] = [{ x: base[0], y: base[1], z: base[2] }];
  let p: Vec = [...base];
  for (let j = 0; j < 3; j++) {
    dir = flex(dir, jointFlex[j] ?? 0);
    const len = lengths[j] ?? 0.2;
    p = [p[0] + dir[0] * len, p[1] + dir[1] * len, p[2] + dir[2] * len];
    points.push({ x: p[0], y: p[1], z: p[2] });
  }
  return points;
}

function thumbPoints(spec: ThumbSpec): Landmark[] {
  const lengths: [number, number, number] = [0.34, 0.3, 0.26];
  const jointFlex = [spec.curl * 18, spec.curl * 42, spec.curl * 48];
  let dir = norm(spec.dir);
  const points: Landmark[] = [{ x: spec.base[0], y: spec.base[1], z: spec.base[2] }];
  let p: Vec = [...spec.base];
  for (let j = 0; j < 3; j++) {
    dir = flex(dir, jointFlex[j] ?? 0);
    const len = lengths[j] ?? 0.25;
    p = [p[0] + dir[0] * len, p[1] + dir[1] * len, p[2] + dir[2] * len];
    points.push({ x: p[0], y: p[1], z: p[2] });
  }
  return points;
}

/**
 * Build the 21 MediaPipe-ordered landmarks for a pose.
 * Order: 0 wrist; 1-4 thumb; 5-8 index; 9-12 middle; 13-16 ring; 17-20 pinky.
 */
export function poseToLandmarks(spec: HandPoseSpec): Landmark[] {
  const wrist: Landmark = { x: 0, y: 0, z: 0 };
  const thumb = thumbPoints(spec.thumb);
  const index = fingerPoints('index', spec.index);
  const middle = fingerPoints('middle', spec.middle);
  const ring = fingerPoints('ring', spec.ring);
  const pinky = fingerPoints('pinky', spec.pinky);
  const all = [wrist, ...thumb, ...index, ...middle, ...ring, ...pinky];
  const tilt = ((spec.tiltDeg ?? 0) * Math.PI) / 180;
  if (tilt === 0) return all;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  // Clockwise in screen space (y down in camera images, but our model space
  // is y-up, so clockwise = negative standard rotation).
  return all.map((p) => ({
    x: p.x * c + p.y * s,
    y: -p.x * s + p.y * c,
    z: p.z,
  }));
}

/** Interpolate two poses (for avatar keyframes and motion templates). */
export function lerpPose(a: HandPoseSpec, b: HandPoseSpec, t: number): HandPoseSpec {
  const lerp = (x: number, y: number) => x + (y - x) * t;
  const finger = (fa: FingerSpec, fb: FingerSpec): FingerSpec => ({
    curl: lerp(fa.curl, fb.curl),
    spreadDeg: lerp(fa.spreadDeg ?? 0, fb.spreadDeg ?? 0),
  });
  return {
    index: finger(a.index, b.index),
    middle: finger(a.middle, b.middle),
    ring: finger(a.ring, b.ring),
    pinky: finger(a.pinky, b.pinky),
    tiltDeg: lerp(a.tiltDeg ?? 0, b.tiltDeg ?? 0),
    thumb: {
      base: [
        lerp(a.thumb.base[0], b.thumb.base[0]),
        lerp(a.thumb.base[1], b.thumb.base[1]),
        lerp(a.thumb.base[2], b.thumb.base[2]),
      ],
      dir: [
        lerp(a.thumb.dir[0], b.thumb.dir[0]),
        lerp(a.thumb.dir[1], b.thumb.dir[1]),
        lerp(a.thumb.dir[2], b.thumb.dir[2]),
      ],
      curl: lerp(a.thumb.curl, b.thumb.curl),
    },
  };
}
