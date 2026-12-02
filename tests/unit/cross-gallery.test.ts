// Cross-gallery comparison tests (FIX PASS 9, 2026-12-02).
//
// The defect: Converse let a custom (taught) sign override a built-in
// whenever custom.confidence > builtin.confidence. Confidence is a kNN
// VOTE SHARE — a custom gallery with 3 samples of one sign always
// votes unanimously (confidence 1.00), while the big built-in gallery
// splits its top-5 across a borderline neighbour (confidence ~0.80)
// even when the hand is an EXACT match for the built-in. The fix
// compares best-match similarity (outranks), which measures closeness
// to the winning class and is fair across gallery sizes.
//
// Construction: 68-dim vectors v(θ) = (cos θ, sin θ, 0, …), so the
// cosine similarity of v(θ1) and v(θ2) is exactly cos(θ1 − θ2).

import { describe, expect, it } from 'vitest';
import { KnnClassifier, outranks, type KnnSample } from '../../src/lib/classify/static-knn';
import type { Prediction } from '../../src/lib/vision/types';

const DIM = 68;
function v(theta: number): Float32Array {
  const out = new Float32Array(DIM);
  out[0] = Math.cos(theta);
  out[1] = Math.sin(theta);
  return out;
}
const sample = (label: string, theta: number, kind: KnnSample['kind']): KnnSample => ({
  label,
  vector: v(theta),
  kind,
});

// Built-in gallery: BEE centred at θ=0, plus ONE borderline PEA sample
// at θ=0.045 that lands inside BEE's top-5 and splits its vote.
const builtin = new KnnClassifier([
  sample('BEE', -0.06, 'word'),
  sample('BEE', -0.03, 'word'),
  sample('BEE', 0, 'word'),
  sample('BEE', 0.03, 'word'),
  sample('BEE', 0.06, 'word'),
  sample('BEE', 0.1, 'word'),
  sample('PEA', 0.045, 'word'),
]);

// Custom gallery: one taught sign, 3 samples around θ=0.14 — close to
// BEE but measurably not BEE.
const custom = new KnnClassifier([
  sample('MINE', 0.135, 'custom'),
  sample('MINE', 0.14, 'custom'),
  sample('MINE', 0.145, 'custom'),
]);

describe('cross-gallery override (custom vs built-in)', () => {
  it('an exact built-in pose is NOT overridden by a unanimous tiny custom gallery', () => {
    const query = v(0); // the exact BEE centre
    const b = builtin.predict(query)!;
    const c = custom.predict(query)!;

    expect(b.label).toBe('BEE');
    expect(c.label).toBe('MINE');
    // The trap, pinned: vote share says the custom sign wins easily…
    expect(c.confidence).toBe(1);
    expect(b.confidence).toBeCloseTo(0.8, 2);
    expect(c.confidence).toBeGreaterThan(b.confidence);
    // …but best-match similarity says the hand IS the built-in.
    expect(b.similarity).toBeCloseTo(1, 6);
    expect(c.similarity).toBeCloseTo(Math.cos(0.135), 6);
    expect(outranks(c, b)).toBe(false);
  });

  it('a hand matching the taught sign still overrides the built-in', () => {
    const query = v(0.14); // the exact centre of the taught sign
    const b = builtin.predict(query)!;
    const c = custom.predict(query)!;

    expect(c.label).toBe('MINE');
    expect(c.similarity).toBeCloseTo(1, 6);
    expect(b.similarity).toBeCloseTo(Math.cos(0.04), 6);
    expect(outranks(c, b)).toBe(true);
  });

  it('similarity is populated on every kNN prediction', () => {
    const p = builtin.predict(v(0.02))!;
    expect(p.similarity).toBeGreaterThan(0.99);
    expect(p.similarity).toBeLessThanOrEqual(1);
  });
});

describe('outranks fallback', () => {
  const pred = (partial: Partial<Prediction>): Prediction => ({
    label: 'X',
    confidence: 0,
    margin: 0,
    kind: 'word',
    ...partial,
  });

  it('falls back to confidence when neither side has similarity', () => {
    expect(outranks(pred({ confidence: 0.9 }), pred({ confidence: 0.8 }))).toBe(true);
    expect(outranks(pred({ confidence: 0.7 }), pred({ confidence: 0.8 }))).toBe(false);
  });

  it('prefers similarity over confidence when present', () => {
    expect(
      outranks(pred({ confidence: 1, similarity: 0.5 }), pred({ confidence: 0.1, similarity: 0.9 })),
    ).toBe(false);
  });
});
