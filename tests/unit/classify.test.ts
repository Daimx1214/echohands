import { describe, expect, it } from 'vitest';
import { gate } from '../../src/lib/classify/gate';
import { KnnClassifier } from '../../src/lib/classify/static-knn';
import { DtwClassifier, dtwDistance } from '../../src/lib/classify/motion-dtw';
import { TokenSmoother } from '../../src/lib/classify/smoothing';
import { scoreSign } from '../../src/lib/classify/scoring';
import { normalize } from '../../src/lib/vision/normalize';
import { poseToLandmarks } from '../../src/lib/vision/handModel';
import { LETTER_POSES } from '../../src/lib/avatar/poses';

const vecA = normalize(poseToLandmarks(LETTER_POSES['A']!), 'Right');
const vecB = normalize(poseToLandmarks(LETTER_POSES['B']!), 'Right');
const vecL = normalize(poseToLandmarks(LETTER_POSES['L']!), 'Right');

describe('gate (spec 7.3)', () => {
  it('accepts confident, clear predictions', () => {
    expect(gate({ label: 'A', confidence: 0.9, margin: 0.4, kind: 'letter' })).not.toBeNull();
  });
  it('rejects low confidence', () => {
    // Threshold re-tuned to 0.65 (see gate.ts: DTW motion confidence
    // measures p5 = 0.70 on correct predictions; static is unaffected).
    expect(gate({ label: 'A', confidence: 0.64, margin: 0.4, kind: 'letter' })).toBeNull();
  });
  it('rejects a small margin', () => {
    expect(gate({ label: 'A', confidence: 0.9, margin: 0.19, kind: 'letter' })).toBeNull();
  });
  it('rejects null', () => {
    expect(gate(null)).toBeNull();
  });
});

describe('KnnClassifier', () => {
  // A small jittered gallery, like the real one: vote share is only
  // meaningful when each class has several near neighbours.
  let seed = 42;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const jittered = (v: Float32Array) =>
    new Float32Array(Array.from(v, (x) => x + (rand() * 2 - 1) * 0.004));
  const samples = [
    ...Array.from({ length: 8 }, () => ({ label: 'A', vector: jittered(vecA), kind: 'letter' as const })),
    ...Array.from({ length: 8 }, () => ({ label: 'B', vector: jittered(vecB), kind: 'letter' as const })),
    ...Array.from({ length: 8 }, () => ({ label: 'L', vector: jittered(vecL), kind: 'letter' as const })),
  ];
  const clf = new KnnClassifier(samples);
  it('classifies an exact pose with full confidence', () => {
    const p = clf.predict(vecA);
    expect(p?.label).toBe('A');
    expect(p?.confidence).toBeGreaterThan(0.99);
  });
  it('returns null with no samples', () => {
    expect(new KnnClassifier([]).predict(vecA)).toBeNull();
  });
});

describe('DTW', () => {
  const seq = [vecA, vecB, vecL, vecA, vecB, vecL, vecA, vecB];
  it('distance to itself is 0', () => {
    expect(dtwDistance(seq, seq)).toBeCloseTo(0, 8);
  });
  it('is symmetric', () => {
    const other = [vecB, vecB, vecA, vecL, vecA, vecB, vecL];
    expect(dtwDistance(seq, other)).toBeCloseTo(dtwDistance(other, seq), 8);
  });
  it('DtwClassifier recognises its own template', () => {
    const clf = new DtwClassifier([
      { label: 'WAVE', kind: 'word', seq },
      { label: 'STILL', kind: 'word', seq: [vecA, vecA, vecA, vecA, vecA, vecA, vecA, vecA] },
    ]);
    const p = clf.predict(seq);
    expect(p?.label).toBe('WAVE');
  });
});

describe('TokenSmoother (spec 7.3)', () => {
  it('commits only after a stable majority for the hold time', () => {
    const s = new TokenSmoother();
    let committed: string | null = null;
    // 30 fps: majority quickly, but commit needs 600 ms of stability.
    for (let i = 0; i < 10; i++) {
      committed = s.push('H', i * 33).committed ?? committed;
    }
    expect(committed).toBeNull();
    for (let i = 10; i < 40; i++) {
      committed = s.push('H', i * 33).committed ?? committed;
    }
    expect(committed).toBe('H');
  });

  it('does not double-commit the same label until the hand leaves', () => {
    const s = new TokenSmoother();
    let commits = 0;
    for (let i = 0; i < 90; i++) {
      if (s.push('L', i * 33).committed) commits++;
    }
    expect(commits).toBe(1);
    // Hand leaves for > 300 ms, then the same letter can commit again.
    for (let i = 90; i < 105; i++) s.push(null, i * 33);
    for (let i = 105; i < 150; i++) {
      if (s.push('L', i * 33).committed) commits++;
    }
    expect(commits).toBe(2);
  });

  it('fires a word boundary after 1.2 s without a hand', () => {
    const s = new TokenSmoother();
    let boundary = false;
    for (let i = 0; i < 50; i++) {
      if (s.push(null, i * 33).wordBoundary) boundary = true;
    }
    expect(boundary).toBe(true);
  });
});

describe('scoreSign (Learn mode)', () => {
  it('scores an identical pose 100 and passes', () => {
    const s = scoreSign(vecA, vecA);
    expect(s.overall).toBe(100);
    expect(s.passed).toBe(true);
    expect(s.fingers).toHaveLength(5);
  });
  it('scores a different pose lower with finger hints', () => {
    const s = scoreSign(vecB, vecA);
    expect(s.overall).toBeLessThan(100);
  });
});
