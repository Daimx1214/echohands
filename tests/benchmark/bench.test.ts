// Accuracy benchmark — spec 9.1/9.2.
//
// Method (honest): the gallery is split BY SESSION, never by frame. The
// classifiers train on sessions 0-2 and are tested on session 3, which uses
// a different augmentation profile. Two numbers per class:
//   accepted accuracy = correct / accepted (predictions passing the gate)
//   coverage          = accepted / total
// Gate targets (spec 9.1): G1/G3 accepted >= 95% with coverage >= 80%;
// G2 (motion) accepted >= 95% with coverage >= 70%.
//
// IMPORTANT: the LETTER gallery is generated from canonical poses
// measured on real hands (src/data/letter-means.json) with synthetic
// augmentation. The WORD gallery is now built the same way from real
// WLASL signers (src/data/word-means.json phase prototypes + real
// motion templates in src/data/word-templates.json), mixed with the
// authored-pose samples so the forms the app teaches stay recognisable.
// Either way these numbers measure pipeline consistency under
// augmentation, not accuracy on real human hands — that is the
// scripts/realdata/ and scripts/realdata-words/ harnesses' job. See
// README.md.
//
// Regression guard: results are compared with baseline.json; any class
// whose accepted accuracy drops by more than 2 points fails the run.
// Baseline rebased 2026-12-02 for the real-data letter gallery: G
// (100 -> 96.3%) and Q (100 -> 76.9%) dropped against the synthetic
// baseline because real G/Q handshapes are genuinely diffuse — the
// rebased numbers are the honest consistency of the shipped gallery.
// Baseline rebased again 2026-12-02 for the multi-prototype letter
// gallery (K=10 real-data clusters per letter): overall letters rose
// 99.3 -> 99.7% (G 96.3 -> 100%, Q 76.9 -> 93.3% — the prototypes also
// raised synthetic consistency), and only R dropped (100 -> 96.8%):
// real R handshapes sit close to U, so the prototype gallery is less
// perfectly consistent with the single authored R pose than the old
// single-mean gallery was. The trade was measured on real hands by
// scripts/realdata/ (held-out top-1 78.6% -> 93.2%).
// Baseline rebased again 2026-12-02 for the real-data word gallery:
// nine static word classes dropped from a synthetic-perfect 100%
// (MOTHER 76.5%, FATHER 82.4%, FRIEND 90.0%, CALL/ME 95.5%, HOME/
// WATER ~95%, SCHOOL/WHEN 90.0%) because real word-sign phase
// prototypes are intrinsically more dispersed than the authored poses
// they replaced — the same trade the letter rebase made, measured on
// real signers by scripts/realdata-words/ (held-out top-1 13.2% ->
// 34.6% static, 28.6% -> 33.3% motion).
import { describe, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMotionGallery, buildStaticGallery } from '../../src/data/gallery';
import { gate } from '../../src/lib/classify/gate';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { DtwClassifier } from '../../src/lib/classify/motion-dtw';

interface ClassStats {
  total: number;
  accepted: number;
  correct: number;
}

interface Report {
  [group: string]: {
    classes: Record<string, { acceptedAccuracy: number; coverage: number; total: number }>;
    overall: { acceptedAccuracy: number; coverage: number };
    confusions: Array<[string, number]>;
  };
}

function evaluateStatic(
  train: Array<{ label: string; vector: Float32Array; kind: 'letter' | 'word' }>,
  test: Array<{ label: string; vector: Float32Array }>,
): { stats: Map<string, ClassStats>; confusions: Map<string, number> } {
  const clf = new KnnClassifier(train);
  const stats = new Map<string, ClassStats>();
  const confusions = new Map<string, number>();
  for (const s of test) {
    const st = stats.get(s.label) ?? { total: 0, accepted: 0, correct: 0 };
    st.total++;
    const pred = gate(clf.predict(s.vector));
    if (pred) {
      st.accepted++;
      if (pred.label === s.label) st.correct++;
      else {
        const key = `${s.label} -> ${pred.label}`;
        confusions.set(key, (confusions.get(key) ?? 0) + 1);
      }
    }
    stats.set(s.label, st);
  }
  return { stats, confusions };
}

function summarize(
  stats: Map<string, ClassStats>,
  confusions: Map<string, number>,
): Report[string] {
  const classes: Report[string]['classes'] = {};
  let acc = 0;
  let cor = 0;
  let tot = 0;
  for (const [label, st] of [...stats.entries()].sort()) {
    classes[label] = {
      acceptedAccuracy: st.accepted ? st.correct / st.accepted : 0,
      coverage: st.total ? st.accepted / st.total : 0,
      total: st.total,
    };
    acc += st.accepted;
    cor += st.correct;
    tot += st.total;
  }
  return {
    classes,
    overall: {
      acceptedAccuracy: acc ? cor / acc : 0,
      coverage: tot ? acc / tot : 0,
    },
    confusions: [...confusions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
  };
}

function printReport(name: string, r: Report[string]): void {
  console.log(`\n=== ${name} ===`);
  console.log(
    `OVERALL accepted accuracy ${(r.overall.acceptedAccuracy * 100).toFixed(1)}% · coverage ${(r.overall.coverage * 100).toFixed(1)}%`,
  );
  const rows = Object.entries(r.classes)
    .map(([label, c]) => ({
      label,
      acc: c.acceptedAccuracy,
      cov: c.coverage,
      total: c.total,
    }))
    .sort((a, b) => a.acc - b.acc);
  for (const row of rows.slice(0, 8)) {
    console.log(
      `  worst: ${row.label} acc ${(row.acc * 100).toFixed(1)}% cov ${(row.cov * 100).toFixed(1)}% (n=${row.total})`,
    );
  }
  for (const [key, n] of r.confusions) console.log(`  confusion: ${key} x${n}`);
}

describe('benchmark (spec 9.1 gates G1-G3, synthetic held-out session)', () => {
  it('reports per-class accepted accuracy + coverage and guards regressions', () => {
    const statik = buildStaticGallery();
    const trainS = statik.filter((s) => s.session < 3);
    const testS = statik.filter((s) => s.session === 3);

    const letters = evaluateStatic(
      trainS.filter((s) => s.kind === 'letter').map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const })),
      testS.filter((s) => s.kind === 'letter'),
    );
    const words = evaluateStatic(
      trainS.filter((s) => s.kind === 'word').map((s) => ({ label: s.label, vector: s.vector, kind: 'word' as const })),
      testS.filter((s) => s.kind === 'word'),
    );

    const motion = buildMotionGallery();
    const trainM = motion.filter((s) => s.session < 3);
    const testM = motion.filter((s) => s.session === 3);
    const dtw = new DtwClassifier(trainM.map((s) => ({ label: s.label, kind: s.kind, seq: s.seq })));
    const motionStats = new Map<string, ClassStats>();
    const motionConf = new Map<string, number>();
    for (const s of testM) {
      const st = motionStats.get(s.label) ?? { total: 0, accepted: 0, correct: 0 };
      st.total++;
      const pred = gate(dtw.predict(s.seq));
      if (pred) {
        st.accepted++;
        if (pred.label === s.label) st.correct++;
        else {
          const key = `${s.label} -> ${pred.label}`;
          motionConf.set(key, (motionConf.get(key) ?? 0) + 1);
        }
      }
      motionStats.set(s.label, st);
    }

    const report: Report = {
      'G1 static letters': summarize(letters.stats, letters.confusions),
      'G3 static words': summarize(words.stats, words.confusions),
      'G2 motion': summarize(motionStats, motionConf),
    };
    for (const [name, r] of Object.entries(report)) printReport(name, r);

    // Baseline regression guard (> 2 point drop in any class fails).
    const baselinePath = join(dirname(fileURLToPath(import.meta.url)), 'baseline.json');
    if (existsSync(baselinePath)) {
      const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as Report;
      const failures: string[] = [];
      for (const [group, r] of Object.entries(report)) {
        const base = baseline[group];
        if (!base) continue;
        for (const [label, c] of Object.entries(r.classes)) {
          const b = base.classes[label];
          if (b && b.acceptedAccuracy - c.acceptedAccuracy > 0.02) {
            failures.push(
              `${group}/${label}: ${(b.acceptedAccuracy * 100).toFixed(1)}% -> ${(c.acceptedAccuracy * 100).toFixed(1)}%`,
            );
          }
        }
      }
      if (failures.length > 0) {
        throw new Error(`Benchmark regression > 2pts:\n${failures.join('\n')}`);
      }
    } else {
      writeFileSync(baselinePath, JSON.stringify(report, null, 2));
      console.log('\n[bench] baseline.json written from this run.');
    }
  }, 240_000);
});
