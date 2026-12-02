// DERIVE LETTER PROTOTYPES — not part of the shipped suite.
// Run: npx vitest run --config vitest.realdata.config.ts scripts/realdata/derive-prototypes.test.ts
// Env: DERIVE_SUBSET=all|even (default all), PROTO_K=3,
//      OUT=<path relative to repo root or absolute> (default:
//      ../../../echohands-realdata/letter-prototypes.json — a SCRATCH
//      file; shipping means pointing OUT at src/data/letter-means.json
//      deliberately after the held-out harness convicts the variant).
//
// The shipped letter gallery draws every sample from ONE per-letter
// mean + jitter. Real handshapes are multi-modal (Q/G/P pointing
// variants, M/O fist variants), and a single mean collapses the modes
// into a pose nobody makes. This script clusters each letter's real
// canonical samples (k-means, farthest-point init, deterministic) and
// emits per-cluster mean/std as `prototypes` alongside the usual
// whole-letter mean/std, in exactly the letter-means.json shape.
// Canonicalisation is byte-identical to derive-means.test.ts.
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
const SUBSET = process.env.DERIVE_SUBSET ?? 'all';
const K = Number(process.env.PROTO_K ?? '3');
const OUT = process.env.OUT ?? '../../../echohands-realdata/letter-prototypes.json';
const OUT_URL = OUT.startsWith('/') ? new URL(`file://${OUT}`) : new URL(OUT, import.meta.url);

function inferHandedness(lm: Landmark[]): 'Left' | 'Right' {
  const w = lm[0]!;
  const cz = (lm[5]!.x - w.x) * (lm[17]!.y - w.y) - (lm[5]!.y - w.y) * (lm[17]!.x - w.x);
  return cz > 0 ? 'Right' : 'Left';
}

/** Identical to derive-means.test.ts canonicalize(). */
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
  return pts.map((p) => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c, z: p.z }));
}

function flat(lm: Landmark[]): number[] {
  const out: number[] = [];
  for (const p of lm) out.push(p.x, p.y, p.z);
  return out;
}

function dist2(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i]! - b[i]!) ** 2;
  return s;
}

function meanStdOf(canon: Landmark[]): { n: number; mean: number[][]; std: number[][] } {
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
  return { n: canon.length, mean, std };
}

/** Deterministic k-means over canonical poses: farthest-point init
 *  starting from the sample nearest the letter mean, Lloyd iterations
 *  until assignments stop changing (max 100). */
function cluster(canon: Landmark[][], k: number): Landmark[][][] {
  const pts = canon.map(flat);
  const n = pts.length;
  if (n <= k) return canon.map((c) => [c]);
  const whole = meanStdOf(canon.map((c) => c.map((p) => ({ ...p }))));
  const meanFlat: number[] = [];
  for (const m of whole.mean) meanFlat.push(m[0]!, m[1]!, m[2]!);
  // Init: nearest-to-mean, then farthest-point.
  let first = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const d = dist2(pts[i]!, meanFlat);
    if (d < bestD) {
      bestD = d;
      first = i;
    }
  }
  const centers: number[][] = [pts[first]!];
  while (centers.length < k) {
    let far = 0;
    let farD = -1;
    for (let i = 0; i < n; i++) {
      const d = Math.min(...centers.map((c) => dist2(pts[i]!, c)));
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    centers.push(pts[far]!);
  }
  let assign = new Array<number>(n).fill(-1);
  for (let iter = 0; iter < 100; iter++) {
    const next = pts.map((p) => {
      let bi = 0;
      let bd = Infinity;
      centers.forEach((c, ci) => {
        const d = dist2(p, c);
        if (d < bd) {
          bd = d;
          bi = ci;
        }
      });
      return bi;
    });
    // Recompute centers; an emptied cluster is re-seeded at the point
    // farthest from its own center.
    for (let ci = 0; ci < k; ci++) {
      const members = pts.filter((_, i) => next[i] === ci);
      if (members.length === 0) {
        let far = 0;
        let farD = -1;
        for (let i = 0; i < n; i++) {
          const d = dist2(pts[i]!, centers[next[i]!]!);
          if (d > farD) {
            farD = d;
            far = i;
          }
        }
        centers[ci] = pts[far]!;
      } else {
        centers[ci] = centers[ci]!.map((_, d) => members.reduce((a, m) => a + m[d]!, 0) / members.length);
      }
    }
    const changed = next.some((v, i) => v !== assign[i]);
    assign = next;
    if (!changed) break;
  }
  const groups: Landmark[][][] = Array.from({ length: k }, () => []);
  canon.forEach((c, i) => groups[assign[i]!]!.push(c));
  return groups.filter((g) => g.length >= 3);
}

describe('derive letter prototypes from real data', () => {
  it('writes letter-prototypes JSON', () => {
    const all = JSON.parse(readFileSync(DATA_URL, 'utf8')) as Sample[];
    const statik = all.filter((s) => s.label !== 'J' && s.label !== 'Z');
    const letters = [...new Set(statik.map((s) => s.label))].sort();
    const out: Record<
      string,
      { n: number; mean: number[][]; std: number[][]; prototypes: Array<{ n: number; mean: number[][]; std: number[][] }> }
    > = {};
    for (const L of letters) {
      const samples = statik.filter((s) => s.label === L);
      const chosen = SUBSET === 'even' ? samples.filter((_, i) => i % 2 === 0) : samples;
      const canon = chosen.map((s) => canonicalize(s.lm));
      const whole = meanStdOf(canon);
      const groups = cluster(canon, K);
      const prototypes = groups.map((g) => meanStdOf(g));
      out[L] = { ...whole, prototypes };
      console.log(
        `letter ${L}: n=${canon.length} -> ${prototypes.length} prototypes [${prototypes.map((p) => p.n).join(', ')}]`,
      );
    }
    writeFileSync(OUT_URL, JSON.stringify(out, null, 1));
    console.log(`wrote ${OUT} (subset=${SUBSET}, K=${K}) for ${letters.length} letters`);
    expect(Object.keys(out).length).toBe(24);
  });
});
