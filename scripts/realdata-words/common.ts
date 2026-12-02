// Shared helpers for the REAL word-sign validation harness (WLASL).
// Not part of the shipped suite — see vitest.realdata-words.config.ts.
import { readFileSync } from 'node:fs';
import type { Landmark } from '../../src/lib/vision/types';

export interface WordInstance {
  gloss: string; // WLASL gloss, e.g. 'thank you'
  videoId: string;
  signerId: number | null;
  split: string | null;
  L: Array<Array<[number, number, number]> | null>;
  R: Array<Array<[number, number, number]> | null>;
}

const DATA_URL = new URL('../../../echohands-realdata-words/instances.json', import.meta.url);

let cache: WordInstance[] | null = null;
export function loadInstances(): WordInstance[] {
  if (!cache) cache = JSON.parse(readFileSync(DATA_URL, 'utf8')) as WordInstance[];
  return cache;
}

/** WLASL gloss -> app gloss label ('thank you' -> 'THANK YOU'). */
export function appLabel(gloss: string): string {
  return gloss.toUpperCase().replace(/_/g, ' ');
}

/** A sign flip on raw coordinates: the candidate mapping from the
 *  dataset's landmark space into the app's model space. The shipped
 *  production transform (toModelLandmarks) is equivalent, up to
 *  translation (which normalize() erases), to [-1,-1,-1]. */
export type Flip = readonly [number, number, number];
export const SHIPPED_FLIP: Flip = [-1, -1, -1];

export function applyFlip(lm: Landmark[], f: Flip): Landmark[] {
  return lm.map((p) => ({ x: f[0] * p.x, y: f[1] * p.y, z: f[2] * p.z }));
}

export function toLandmarks(frame: Array<[number, number, number]>): Landmark[] {
  return frame.map(([x, y, z]) => ({ x, y, z }));
}

export interface InstanceHand {
  side: 'L' | 'R';
  handedness: 'Left' | 'Right';
  /** Per-frame landmarks (raw dataset space); null where the hand is absent. */
  frames: Array<Landmark[] | null>;
  validFrames: number;
  wristTravel: number;
}

function handOf(inst: WordInstance, side: 'L' | 'R'): InstanceHand {
  const raw = side === 'L' ? inst.L : inst.R;
  const frames = raw.map((f) => (f ? toLandmarks(f) : null));
  let valid = 0;
  let travel = 0;
  let prev: Landmark[] | null = null;
  for (const f of frames) {
    if (!f) continue;
    valid++;
    if (prev) {
      const dx = f[0]!.x - prev[0]!.x;
      const dy = f[0]!.y - prev[0]!.y;
      const dz = f[0]!.z - prev[0]!.z;
      travel += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    prev = f;
  }
  return { side, handedness: side === 'L' ? 'Left' : 'Right', frames, validFrames: valid, wristTravel: travel };
}

/** The hand production would most plausibly be tracking: the one present
 *  in more frames; ties broken by wrist travel (the moving hand is the
 *  signing hand). MediaPipe returns hands in detection order, which for a
 *  signing clip is dominated by the active hand — this is the honest
 *  deterministic proxy, and per-hand diagnostics are reported separately. */
export function primaryHand(inst: WordInstance): InstanceHand {
  const l = handOf(inst, 'L');
  const r = handOf(inst, 'R');
  if (l.validFrames !== r.validFrames) return l.validFrames > r.validFrames ? l : r;
  return l.wristTravel > r.wristTravel ? l : r;
}

export function bothHands(inst: WordInstance): InstanceHand[] {
  return [handOf(inst, 'L'), handOf(inst, 'R')].filter((h) => h.validFrames > 0);
}
