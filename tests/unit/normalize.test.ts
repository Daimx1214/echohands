import { describe, expect, it } from 'vitest';
import { normalize, palmScale } from '../../src/lib/vision/normalize';
import { poseToLandmarks } from '../../src/lib/vision/handModel';
import { LETTER_POSES } from '../../src/lib/avatar/poses';
import type { Landmark } from '../../src/lib/vision/types';

describe('normalize (spec 7.2)', () => {
  const base = poseToLandmarks(LETTER_POSES['B']!);

  it('produces a 68-dim vector with the wrist at the origin', () => {
    const v = normalize(base, 'Right');
    expect(v.length).toBe(68);
    expect(v[0]).toBeCloseTo(0, 6);
    expect(v[1]).toBeCloseTo(0, 6);
    expect(v[2]).toBeCloseTo(0, 6);
  });

  it('scales so wrist -> middle-MCP distance is 1', () => {
    const v = normalize(base, 'Right');
    const d = Math.hypot(v[27]!, v[28]!, v[29]!); // landmark 9 coords
    expect(d).toBeCloseTo(1, 5);
  });

  it('mirrors a left hand onto the right-hand gallery', () => {
    const mirrored: Landmark[] = base.map((p) => ({ x: -p.x, y: p.y, z: p.z }));
    const a = normalize(base, 'Right');
    const b = normalize(mirrored, 'Left');
    for (let i = 0; i < 68; i++) expect(b[i]).toBeCloseTo(a[i]!, 5);
  });

  it('palmScale measures wrist -> landmark 9 distance', () => {
    const scaled = base.map((p) => ({ x: p.x * 3, y: p.y * 3, z: p.z * 3 }));
    expect(palmScale(scaled)).toBeCloseTo(palmScale(base) * 3, 5);
  });
});
