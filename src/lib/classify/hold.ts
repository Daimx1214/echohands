/**
 * Hold-to-pass gate for Learn mode (spec 5.3, re-audit fix).
 *
 * A pass used to be recorded the first time ANY single evaluated frame
 * scored >= the threshold — a learner could flicker through the right
 * shape for one 120 ms evaluation and bank a mastery pass. Converse
 * already demands a sustained hold before committing a token
 * (TokenSmoother); Learn now demands the same kind of evidence: the
 * score must stay at or above the threshold across consecutive
 * evaluations whose timestamps span at least `requiredMs`. Any
 * evaluation below the threshold — or no hand at all (null) — resets
 * the run.
 */
export interface HoldSnapshot {
  /** True while a qualifying run is accumulating but not yet long enough. */
  holding: boolean;
  /** True once the run has spanned the required time (stays true only
   *  while qualifying scores keep arriving). */
  passed: boolean;
  /** 0..1 progress toward the required hold time. */
  fraction: number;
  /** Milliseconds the current qualifying run has spanned so far. */
  heldMs: number;
}

const IDLE: HoldSnapshot = { holding: false, passed: false, fraction: 0, heldMs: 0 };

export class HoldGate {
  private since: number | null = null;
  private readonly requiredMs: number;
  private readonly threshold: number;

  constructor(requiredMs = 500, threshold = 80) {
    this.requiredMs = requiredMs;
    this.threshold = threshold;
  }

  /**
   * Feed one evaluation: the score (0..100), or null when there is no
   * hand to score. `now` is a monotonic timestamp in ms
   * (performance.now()).
   */
  update(score: number | null, now: number): HoldSnapshot {
    if (score === null || score < this.threshold) {
      this.since = null;
      return IDLE;
    }
    if (this.since === null) this.since = now;
    const heldMs = now - this.since;
    const passed = heldMs >= this.requiredMs;
    return {
      holding: !passed,
      passed,
      fraction: Math.min(1, heldMs / this.requiredMs),
      heldMs,
    };
  }

  reset(): void {
    this.since = null;
  }
}
