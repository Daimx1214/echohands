// Face-relative hand location (lib/vision/location.ts): the feature
// that separates location pairs (MOTHER chin vs FATHER forehead) the
// wrist-origin handshape vector cannot tell apart.
import { describe, expect, it } from 'vitest';
import { FEATURE_LENGTH } from '../../src/lib/vision/normalize';
import {
  handLocation,
  handLocationFromPoints,
  withLocation,
  WORD_FEATURE_LENGTH,
} from '../../src/lib/vision/location';
import type { Landmark } from '../../src/lib/vision/types';

const nose: Landmark = { x: 0, y: 0, z: 0 };
const forehead: Landmark = { x: 0, y: 0.55, z: 0 };
const chin: Landmark = { x: 0, y: -0.45, z: 0 }; // face height = 1.0

function handAt(x: number, y: number): Landmark[] {
  return [{ x, y, z: 0 }];
}

describe('handLocationFromPoints', () => {
  it('places a chin-level wrist below the nose and a forehead-level wrist above', () => {
    const atChin = handLocationFromPoints(handAt(0.05, -0.45), 'Right', nose, forehead, chin);
    const atForehead = handLocationFromPoints(handAt(0.05, 0.5), 'Right', nose, forehead, chin);
    expect(atChin).not.toBeNull();
    expect(atForehead).not.toBeNull();
    expect(atChin![1]).toBeCloseTo(-0.45, 5);
    expect(atForehead![1]).toBeCloseTo(0.5, 5);
    // The MOTHER/FATHER separation: nearly a full face height apart.
    expect(atForehead![1] - atChin![1]).toBeGreaterThan(0.9);
  });

  it('mirrors x for left hands so both hands at the chin agree', () => {
    const right = handLocationFromPoints(handAt(0.2, -0.45), 'Right', nose, forehead, chin);
    const left = handLocationFromPoints(handAt(-0.2, -0.45), 'Left', nose, forehead, chin);
    expect(left![0]).toBeCloseTo(right![0], 5);
    expect(left![1]).toBeCloseTo(right![1], 5);
  });

  it('is scale-invariant: doubling the whole scene changes nothing', () => {
    const big = (p: Landmark): Landmark => ({ x: p.x * 2, y: p.y * 2, z: p.z * 2 });
    const a = handLocationFromPoints(handAt(0.1, -0.45), 'Right', nose, forehead, chin);
    const b = handLocationFromPoints(handAt(0.2, -0.9), 'Right', big(nose), big(forehead), big(chin));
    expect(b![0]).toBeCloseTo(a![0], 5);
    expect(b![1]).toBeCloseTo(a![1], 5);
  });

  it('returns null for a degenerate face (zero height)', () => {
    expect(handLocationFromPoints(handAt(0, 0), 'Right', nose, nose, nose)).toBeNull();
  });
});

describe('handLocation (full face set)', () => {
  it('reads indices 1/10/152 and tolerates missing faces', () => {
    const face: Landmark[] = Array.from({ length: 468 }, () => ({ x: 9, y: 9, z: 9 }));
    face[1] = nose;
    face[10] = forehead;
    face[152] = chin;
    const loc = handLocation(handAt(0, -0.45), 'Right', face);
    expect(loc![1]).toBeCloseTo(-0.45, 5);
    expect(handLocation(handAt(0, 0), 'Right', null)).toBeNull();
    expect(handLocation(handAt(0, 0), 'Right', [])).toBeNull();
  });
});

describe('withLocation', () => {
  it('appends a weighted block and leaves the handshape dims untouched', () => {
    const vec = new Float32Array(FEATURE_LENGTH).fill(0.5);
    const out = withLocation(vec, [0.3, -1.1], 2);
    expect(out.length).toBe(WORD_FEATURE_LENGTH);
    expect(out[0]).toBe(0.5);
    expect(out[FEATURE_LENGTH]).toBeCloseTo(0.6, 6);
    expect(out[FEATURE_LENGTH + 1]).toBeCloseTo(-2.2, 6);
  });

  it('null location is a zero block (neutral for cosine)', () => {
    const vec = new Float32Array(FEATURE_LENGTH).fill(0.5);
    const out = withLocation(vec, null);
    expect(out[FEATURE_LENGTH]).toBe(0);
    expect(out[FEATURE_LENGTH + 1]).toBe(0);
  });
});
