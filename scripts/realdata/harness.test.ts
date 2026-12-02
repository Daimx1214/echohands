// REAL-HAND VALIDATION HARNESS — not part of the shipped test suite.
// Run: npx vitest run --config vitest.realdata.config.ts
//
// Feeds REAL MediaPipe HandLandmarker output (ASLNow fingerspelling
// dataset, real participants, real webcams — see
// ~/workspace/echohands-realdata/SOURCE.md) through the app's exact
// fingerspelling path:
//   transform -> normalize() -> KnnClassifier(built-in letter gallery)
//   -> gate()
// exactly as Converse does per frame (temporal smoothing is a video-rate
// layer and is out of scope for single-frame samples).
//
// The headline experiment: the Pass 1 orientation fix (toModelLandmarks)
// was derived by reasoning about coordinate spaces, never measured
// against real MediaPipe output. This harness runs all 4 x/y flip
// combinations of the transform and lets the data convict or acquit it.
//
// The dataset carries no handedness labels, so the primary run infers
// handedness from the landmarks themselves (palm cross-product) — the
// self-consistent situation production is always in, since MediaPipe
// reports landmarks and handedness from the same frame. Fixed-label
// runs are included as sensitivity checks.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStaticGallery } from '../../src/data/gallery';
import { gate } from '../../src/lib/classify/gate';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { normalize } from '../../src/lib/vision/normalize';
import { toModelLandmarks } from '../../src/lib/vision/tracker';
import type { Landmark } from '../../src/lib/vision/types';

interface Sample {
  label: string;
  lm: Landmark[];
}

const DATA_URL = new URL('../../../echohands-realdata/samples.json', import.meta.url);
const TAG = process.env.HARNESS_TAG ?? 'run';
const OUT_URL = new URL(`../../../echohands-realdata/results-${TAG}.json`, import.meta.url);

function inferHandedness(lm: Landmark[]): 'Left' | 'Right' {
  const w = lm[0]!;
  const v1x = lm[5]!.x - w.x;
  const v1y = lm[5]!.y - w.y;
  const v2x = lm[17]!.x - w.x;
  const v2y = lm[17]!.y - w.y;
  const cz = v1x * v2y - v1y * v2x;
  return cz > 0 ? 'Right' : 'Left';
}

type Transform = (lm: Landmark[]) => Landmark[];

function makeTransform(flipX: boolean, flipY: boolean, flipZ: boolean): Transform {
  return (lm) =>
    lm.map((p) => ({
      x: flipX ? 1 - p.x : p.x,
      y: flipY ? 1 - p.y : p.y,
      z: flipZ ? -p.z : p.z,
    }));
}

interface ConfigResult {
  name: string;
  n: number;
  top1: number;
  gatedCorrect: number;
  gatedAbstain: number;
  gatedWrong: number;
  perLetter: Record<string, { n: number; top1: number; gatedCorrect: number; gatedWrong: number }>;
  confusions: Array<{ true: string; pred: string; count: number }>;
}

function runConfig(
  name: string,
  transform: Transform,
  handednessMode: 'inferred' | 'Right' | 'Left',
  samples: Sample[],
  classifier: KnnClassifier,
): ConfigResult {
  const perLetter: ConfigResult['perLetter'] = {};
  const confusionMap = new Map<string, number>();
  let top1 = 0;
  let gatedCorrect = 0;
  let gatedAbstain = 0;
  let gatedWrong = 0;
  for (const s of samples) {
    const handedness = handednessMode === 'inferred' ? inferHandedness(s.lm) : handednessMode;
    const vec = normalize(transform(s.lm), handedness);
    const pred = classifier.predict(vec);
    const gated = gate(pred);
    const pl = (perLetter[s.label] ??= { n: 0, top1: 0, gatedCorrect: 0, gatedWrong: 0 });
    pl.n++;
    if (pred && pred.label === s.label) {
      top1++;
      pl.top1++;
    } else if (pred) {
      const key = `${s.label}>${pred.label}`;
      confusionMap.set(key, (confusionMap.get(key) ?? 0) + 1);
    }
    if (!gated) gatedAbstain++;
    else if (gated.label === s.label) {
      gatedCorrect++;
      pl.gatedCorrect++;
    } else {
      gatedWrong++;
      pl.gatedWrong++;
    }
  }
  const confusions = [...confusionMap.entries()]
    .map(([k, count]) => {
      const [t, p] = k.split('>');
      return { true: t!, pred: p!, count };
    })
    .sort((a, b) => b.count - a.count);
  return { name, n: samples.length, top1, gatedCorrect, gatedAbstain, gatedWrong, perLetter, confusions };
}

function pct(x: number, n: number): string {
  return `${((100 * x) / n).toFixed(1)}%`;
}

function report(r: ConfigResult): string {
  const lines = [
    `== ${r.name} (n=${r.n})`,
    `   top1 ${pct(r.top1, r.n)} | gated-correct ${pct(r.gatedCorrect, r.n)} | abstain ${pct(r.gatedAbstain, r.n)} | gated-WRONG ${pct(r.gatedWrong, r.n)}`,
    `   worst letters (top1): ${Object.entries(r.perLetter)
      .sort((a, b) => a[1].top1 / a[1].n - b[1].top1 / b[1].n)
      .slice(0, 6)
      .map(([l, s]) => `${l} ${pct(s.top1, s.n)}`)
      .join(', ')}`,
    `   top confusions: ${r.confusions
      .slice(0, 5)
      .map((c) => `${c.true}>${c.pred} x${c.count}`)
      .join(', ')}`,
  ];
  return lines.join('\n');
}

describe('real-hand validation harness', () => {
  it('validates the letter pipeline against real MediaPipe output', () => {
    const all = JSON.parse(readFileSync(DATA_URL, 'utf8')) as Sample[];
    // HARNESS_SUBSET=odd|even restricts evaluation to that per-letter
    // half (for honest held-out runs against half-derived galleries).
    const subset = process.env.HARNESS_SUBSET ?? 'all';
    const pickHalf = (samples: Sample[]): Sample[] => {
      if (subset === 'all') return samples;
      const want = subset === 'even' ? 0 : 1;
      const byLabel = new Map<string, Sample[]>();
      for (const s of samples) {
        const arr = byLabel.get(s.label) ?? [];
        arr.push(s);
        byLabel.set(s.label, arr);
      }
      return [...byLabel.values()].flatMap((arr) => arr.filter((_, i) => i % 2 === want));
    };
    const statik = pickHalf(all.filter((s) => s.label !== 'J' && s.label !== 'Z'));
    const motionLetters = all.filter((s) => s.label === 'J' || s.label === 'Z');
    console.log(`dataset: ${all.length} samples; static letters ${statik.length}; J/Z ${motionLetters.length}`);

    const letters = buildStaticGallery().filter((s) => s.kind === 'letter');
    const classifier = new KnnClassifier(
      letters.map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const })),
    );
    console.log(`gallery: ${classifier.size} letter samples, labels ${classifier.labels().join('')}`);

    // Sanity: the shipped transform IS the (flipX, flipY, flipZ) combo.
    const probe = statik[0]!.lm;
    expect(makeTransform(true, true, true)(probe)).toEqual(toModelLandmarks(probe));

    const results: ConfigResult[] = [];
    // Headline grid: 4 x/y flip combinations, self-consistent handedness.
    for (const fx of [true, false]) {
      for (const fy of [true, false]) {
        const name = `flipX=${fx} flipY=${fy} z=-z handedness=inferred${fx && fy ? '  <-- SHIPPED' : ''}`;
        results.push(runConfig(name, makeTransform(fx, fy, true), 'inferred', statik, classifier));
      }
    }
    // Sensitivity: shipped transform under fixed handedness labels.
    results.push(runConfig('SHIPPED handedness=all-Right', toModelLandmarks, 'Right', statik, classifier));
    results.push(runConfig('SHIPPED handedness=all-Left', toModelLandmarks, 'Left', statik, classifier));
    // Diagnostic: shipped x/y but z NOT flipped.
    results.push(
      runConfig('flipX=true flipY=true z=+z handedness=inferred (z diagnostic)', makeTransform(true, true, false), 'inferred', statik, classifier),
    );

    for (const r of results) console.log(report(r));

    // Gate sweep for the SHIPPED config: the gate was tuned on
    // simulations (minConf 0.65, margin 0.20). What do real hands say?
    {
      const preds = statik.map((s) => ({
        label: s.label,
        pred: classifier.predict(normalize(toModelLandmarks(s.lm), inferHandedness(s.lm))),
      }));
      console.log('\ngate sweep (shipped transform, letters): minConf/minMargin -> correct/abstain/WRONG');
      for (const mc of [0.65, 0.75, 0.85, 0.9]) {
        for (const mm of [0.2, 0.3, 0.4]) {
          let ok = 0;
          let ab = 0;
          let wr = 0;
          for (const { label, pred } of preds) {
            const g = gate(pred, mc, mm);
            if (!g) ab++;
            else if (g.label === label) ok++;
            else wr++;
          }
          console.log(
            `  ${mc.toFixed(2)}/${mm.toFixed(2)} -> ${pct(ok, preds.length)} / ${pct(ab, preds.length)} / ${pct(wr, preds.length)}`,
          );
        }
      }
    }

    // J/Z under the shipped config: they are motion letters, absent from
    // the static gallery by design; any gated acceptance is a false accept.
    const jz = runConfig('SHIPPED on J/Z (out of design scope)', toModelLandmarks, 'inferred', motionLetters, classifier);
    console.log(
      `== J/Z diagnostic (n=${jz.n}): gated-accepted as some letter ${pct(jz.gatedCorrect + jz.gatedWrong, jz.n)} (all false accepts), abstain ${pct(jz.gatedAbstain, jz.n)}`,
    );

    writeFileSync(
      OUT_URL,
      JSON.stringify({ tag: TAG, results, jz }, null, 2),
    );
    console.log(`full results written to results-${TAG}.json`);
    expect(results.length).toBe(7);
  });
});
