// DERIVE LETTER MEANS — not part of the shipped suite.
// Run: npx vitest run --config vitest.realdata.config.ts scripts/realdata/derive-means.test.ts
// Env: DERIVE_SUBSET=all|even (default all)
//
// Computes the canonical letter poses from REAL data (ASLNow dataset,
// see ~/workspace/echohands-realdata/SOURCE.md) using the app's own
// toModelLandmarks() so the derived poses live in exactly the space the
// recognizer consumes:
//   per sample: toModelLandmarks -> wrist to origin -> mirror x if the
//   inferred hand is Left (canonical right hand, thumb at -x, matching
//   poseToLandmarks) -> divide by palm scale -> rotate in XY by the
//   same ±30°-clamped alignment normalize() applies at feature time
//   (NOT full alignment: orientation is meaning for P/Q vs G/H)
//   per letter: mean + std of the 21 landmarks across samples.
// Output: src/data/letter-means.json (consumed by src/data/gallery.ts).
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { palmScale } from '../../src/lib/vision/normalize';
import { toModelLandmarks } from '../../src/lib/vision/tracker';
import type { Landmark } from '../../src/lib/vision/types';

interface Sample {
  label: string;
  lm: Landmark[];
}

const DATA_URL = new URL('../../../echohands-realdata/samples.json', import.meta.url);
const OUT_URL = new URL('../../src/data/letter-means.json', import.meta.url);
const SUBSET = process.env.DERIVE_SUBSET ?? 'all';

function inferHandedness(lm: Landmark[]): 'Left' | 'Right' {
  const w = lm[0]!;
  const cz = (lm[5]!.x - w.x) * (lm[17]!.y - w.y) - (lm[5]!.y - w.y) * (lm[17]!.x - w.x);
  return cz > 0 ? 'Right' : 'Left';
}

/** One real sample -> canonical model-space landmarks (wrist origin,
 *  right hand, palm scale 1, in-plane rotation treated EXACTLY as
 *  normalize() treats it at feature time: alignment clamped to ±30°).
 *  Full alignment to +y would be a bug here: P/Q (vs G/H) are DEFINED
 *  by pointing down, and averaging them upright erases the only thing
 *  that distinguishes them — the first derivation did that and real
 *  Q scored 10% top-1, read as G/H. With the clamp, downward letters
 *  stay downward in the mean, as they do in the features. */
function canonicalize(raw: Landmark[]): Landmark[] {
  const model = toModelLandmarks(raw);
  const hand = inferHandedness(raw);
  const w = model[0]!;
  let pts = model.map((p) => ({
    x: (p.x - w.x) * (hand === 'Left' ? -1 : 1),
    y: p.y - w.y,
    z: p.z - w.z,
  }));
  const s = palmScale(pts) || 1;
  pts = pts.map((p) => ({ x: p.x / s, y: p.y / s, z: p.z / s }));
  const v = pts[9]!;
  const maxA = (30 * Math.PI) / 180;
  const ang = Math.max(-maxA, Math.min(maxA, Math.atan2(v.x, v.y)));
  const c = Math.cos(ang);
  const sn = Math.sin(ang);
  // Same rotation normalize() applies: (x*c - y*s, x*s + y*c) by the
  // clamped wrist->lm9 angle.
  return pts.map((p) => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c, z: p.z }));
}

describe('derive letter means from real data', () => {
  it('writes src/data/letter-means.json', () => {
    const all = JSON.parse(readFileSync(DATA_URL, 'utf8')) as Sample[];
    const statik = all.filter((s) => s.label !== 'J' && s.label !== 'Z');
    const letters = [...new Set(statik.map((s) => s.label))].sort();
    const out: Record<string, { n: number; mean: number[][]; std: number[][] }> = {};
    for (const L of letters) {
      const samples = statik.filter((s) => s.label === L);
      const chosen = SUBSET === 'even' ? samples.filter((_, i) => i % 2 === 0) : samples;
      const canon = chosen.map((s) => canonicalize(s.lm));
      const mean: number[][] = [];
      const std: number[][] = [];
      for (let i = 0; i < 21; i++) {
        const m = [0, 1, 2].map(
          (ax) => canon.reduce((acc, c) => acc + c[i]![['x', 'y', 'z'][ax] as 'x'], 0) / canon.length,
        );
        const sd = [0, 1, 2].map((ax) => {
          const key = ['x', 'y', 'z'][ax] as 'x';
          const variance = canon.reduce((acc, c) => acc + (c[i]![key] - m[ax]!) ** 2, 0) / canon.length;
          return Math.sqrt(variance);
        });
        mean.push(m);
        std.push(sd);
      }
      out[L] = { n: canon.length, mean, std };
      const avgStd = std.flat().reduce((a, b) => a + b, 0) / 63;
      console.log(`letter ${L}: n=${canon.length} avg landmark std=${avgStd.toFixed(3)} (palm units)`);
    }
    writeFileSync(OUT_URL, JSON.stringify(out, null, 1));
    console.log(`wrote letter-means.json (subset=${SUBSET}) for ${letters.length} letters`);
    expect(Object.keys(out).length).toBe(24);
  });
});
