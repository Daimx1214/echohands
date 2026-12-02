// INSPECT — not part of the shipped suite. Why are P/Q/G/H hard?
// Prints, per letter: the distribution of hand orientation in model
// space (angle of wrist->lm9 from +y, degrees: 0=up, 90=sideways,
// 180=down), and split-half centroid accuracy for the confusable set.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cosineSimilarity } from '../../src/lib/classify/static-knn';
import { normalize } from '../../src/lib/vision/normalize';
import { toModelLandmarks } from '../../src/lib/vision/tracker';
import type { Landmark } from '../../src/lib/vision/types';

interface Sample {
  label: string;
  lm: Landmark[];
}

const DATA_URL = new URL('../../../echohands-realdata/samples.json', import.meta.url);

function inferHandedness(lm: Landmark[]): 'Left' | 'Right' {
  const w = lm[0]!;
  const cz = (lm[5]!.x - w.x) * (lm[17]!.y - w.y) - (lm[5]!.y - w.y) * (lm[17]!.x - w.x);
  return cz > 0 ? 'Right' : 'Left';
}

function centroid(vecs: Float32Array[]): Float32Array {
  const out = new Float32Array(vecs[0]!.length);
  for (const v of vecs) for (let i = 0; i < out.length; i++) out[i] += v[i]!;
  for (let i = 0; i < out.length; i++) out[i] /= vecs.length;
  return out;
}

describe('inspect P/Q/G/H', () => {
  it('prints orientation histograms and per-letter centroid accuracy', () => {
    const all = JSON.parse(readFileSync(DATA_URL, 'utf8')) as Sample[];
    const focus = ['B', 'G', 'H', 'P', 'Q', 'K', 'D'];
    for (const L of focus) {
      const samples = all.filter((s) => s.label === L);
      const buckets = new Array(6).fill(0);
      for (const s of samples) {
        const m = toModelLandmarks(s.lm);
        const vx = m[9]!.x - m[0]!.x;
        const vy = m[9]!.y - m[0]!.y;
        let deg = (Math.atan2(vx, vy) * 180) / Math.PI; // 0 = +y (up), ±180 = down
        if (deg < 0) deg += 360; // 0..360: 180 = down, 90/270 = sideways
        buckets[Math.min(5, Math.floor(deg / 60))]++;
      }
      console.log(
        `${L} n=${samples.length} orientation buckets [0-60 up-right, 60-120, 120-180, 180-240 down-left, 240-300, 300-360]: ${buckets.join(' ')}`,
      );
    }
    // Split-half centroid accuracy per letter over ALL static letters.
    const statik = all.filter((s) => s.label !== 'J' && s.label !== 'Z');
    const letters = [...new Set(statik.map((s) => s.label))].sort();
    const feats = statik.map((s) => normalize(toModelLandmarks(s.lm), inferHandedness(s.lm)));
    const cents = new Map<string, Float32Array>();
    for (const L of letters) {
      cents.set(
        L,
        centroid(statik.map((s, i) => (s.label === L && i % 2 === 0 ? feats[i]! : null)).filter(Boolean) as Float32Array[]),
      );
    }
    const per = new Map<string, { ok: number; n: number; conf: Map<string, number> }>();
    statik.forEach((s, i) => {
      if (i % 2 === 0) return;
      let best = '';
      let bestSim = -Infinity;
      for (const L of letters) {
        const sim = cosineSimilarity(feats[i]!, cents.get(L)!);
        if (sim > bestSim) {
          bestSim = sim;
          best = L;
        }
      }
      const p = per.get(s.label) ?? { ok: 0, n: 0, conf: new Map() };
      p.n++;
      if (best === s.label) p.ok++;
      else p.conf.set(best, (p.conf.get(best) ?? 0) + 1);
      per.set(s.label, p);
    });
    console.log('\nsplit-half centroid per-letter (odd half as test):');
    for (const L of letters) {
      const p = per.get(L)!;
      const top = [...p.conf.entries()].sort((a, b) => b[1] - a[1])[0];
      console.log(`  ${L}: ${((100 * p.ok) / p.n).toFixed(0)}% (${p.ok}/${p.n})${top ? ` worst->${top[0]} x${top[1]}` : ''}`);
    }
    expect(per.size).toBe(24);
  });
});
