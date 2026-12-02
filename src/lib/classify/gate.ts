// Decision gate — spec 7.3: a prediction becomes a token only when it is
// both confident AND clearly ahead of the runner-up. An 'unsure' result is
// better than a wrong sign, so anything else returns null.
//
// Thresholds re-tuned 2026-12-02 from simulated real-camera observations
// (MediaPipe-space simulations of the pose model, jitter ±0.02, rotation
// ±10°, both hands; see tests/unit/real-camera.test.ts).
// Re-measured 2026-12-02 against 1,874 REAL MediaPipe letter samples
// (scripts/realdata/ harness, held-out half): at 0.65/0.20 the letter
// path runs gated-correct 76.7%, abstain 5.7%, gated-wrong 17.6%. A
// threshold sweep on the same data showed margin is inert (kNN vote
// shares saturate) and minConf 0.85 trades correct for wrong at ~1:1
// (74.4/10.3/15.3) — the remaining errors are confident confusions
// between genuinely similar real handshapes, not gate slack — so the
// thresholds are deliberately left unchanged.
// Re-measured again 2026-12-02 after the letter gallery went
// multi-prototype (K=10 cluster means per letter, same held-out
// protocol): gated-correct 91.5%, abstain 2.8%, gated-wrong 5.7% at
// the SAME 0.65/0.20 — the improvement came from the gallery, not
// from moving the gate, so the thresholds stay where they are.
//   static kNN:  acceptance is identical for every minConf in [0.60, 0.80]
//     (correct 98.5%, wrong 0.3%) — the vote is saturated, so the static
//     side does not care where in that range the threshold sits.
//   motion DTW:  confidence is d2/(d1+d2), a different scale: correct
//     predictions measure conf p5 = 0.70, margin p5 = 0.57. At the old
//     0.80 only 74.4% of correct motion predictions passed; at 0.65 all
//     measured correct predictions pass and measured false accepts stay
//     at zero for both classifiers. Margin stays at 0.20 (motion margin
//     p5 = 0.57 leaves ample headroom).
import type { Prediction } from '../vision/types';

export function gate(
  p: Prediction | null,
  minConf = 0.65,
  minMargin = 0.2,
): Prediction | null {
  if (!p) return null;
  if (p.confidence < minConf) return null;
  if (p.margin < minMargin) return null;
  return p;
}
