// Face grammar — spec 7.4. In ASL, raised eyebrows + a slight forward head
// tilt mark a yes/no question. We read the brow blendshape average from the
// FaceLandmarker, compare it against a short neutral calibration, and flag
// a question when the raise is held >= 300 ms inside the signing window.
// No face in frame -> no question, ever (silent fallback).
import type { FaceFrame } from '../vision/types';

export const RAISE_THRESHOLD = 0.25;
export const HOLD_MS = 300;
/** How long before SEND a held question face still counts. 4 s: signers
 *  raise their brows while signing the LAST sign, then reach for SEND —
 *  at the old 2 s window a deliberate question face was silently dropped
 *  whenever that took a little longer. */
export const WINDOW_MS = 4000;
export const TILT_DEG = 8;

export class QuestionDetector {
  private baseline: number | null = null;
  private raisedSince: number | null = null;
  private lastQuestionAt = -Infinity;
  private tiltSupports = false;

  /** Neutral-face calibration: brow values sampled over ~2 s (spec 7.4). */
  calibrate(browSamples: number[]): void {
    if (browSamples.length === 0) return;
    this.baseline = browSamples.reduce((s, v) => s + v, 0) / browSamples.length;
  }

  get calibrated(): boolean {
    return this.baseline !== null;
  }

  get currentBaseline(): number {
    // Uncalibrated fallback: a typical resting brow average. Calibration is
    // offered in the UI; until then detection still works conservatively
    // because the threshold is relative and large.
    return this.baseline ?? 0.08;
  }

  /** Feed every face frame. Returns true while a held raise is active. */
  update(face: FaceFrame | null, now: number): boolean {
    if (!face) {
      this.raisedSince = null;
      this.tiltSupports = false;
      return false;
    }
    this.tiltSupports = face.headPitchDeg > TILT_DEG;
    const raised = face.brow - this.currentBaseline > RAISE_THRESHOLD;
    if (!raised) {
      this.raisedSince = null;
      return false;
    }
    if (this.raisedSince === null) this.raisedSince = now;
    // The forward head tilt is the second half of the ASL yes/no-question
    // marker: when it accompanies the brow raise, the two cues corroborate
    // each other and the raise only needs to be held half as long to
    // count. (headTiltSupports was previously computed and never used.)
    const holdNeeded = this.tiltSupports ? HOLD_MS / 2 : HOLD_MS;
    if (now - this.raisedSince >= holdNeeded) {
      this.lastQuestionAt = now;
      return true;
    }
    return false;
  }

  /** Was a question face held within the last WINDOW_MS? (Checked at SEND.) */
  wasQuestion(now: number): boolean {
    return now - this.lastQuestionAt <= WINDOW_MS;
  }

  get headTiltSupports(): boolean {
    return this.tiltSupports;
  }

  reset(): void {
    this.raisedSince = null;
    this.lastQuestionAt = -Infinity;
  }
}

/** Brow average from FaceLandmarker blendshape categories (spec 7.4). */
export function browAverage(
  categories: Array<{ categoryName: string; score: number }>,
): number | null {
  const wanted = ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'];
  let sum = 0;
  let n = 0;
  for (const c of categories) {
    if (wanted.includes(c.categoryName)) {
      sum += c.score;
      n++;
    }
  }
  return n === 0 ? null : sum / n;
}

/** Head pitch (degrees, forward positive) from a 4x4 column-major matrix. */
export function headPitchDeg(matrix: ArrayLike<number>): number {
  // pitch about the X axis: atan2(R[2][1], R[2][2]); column-major storage
  // puts R[row][col] at data[col*4 + row].
  const r21 = matrix[6] ?? 0;
  const r22 = matrix[10] ?? 1;
  return (Math.atan2(r21, r22) * 180) / Math.PI;
}
