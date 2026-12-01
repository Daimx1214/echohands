// Temporal smoothing — spec 7.3. Raw per-frame predictions flicker; a token
// is committed only when one label wins the majority of the last 8 frames
// AND stays stable for 600 ms. After a commit there is a 400 ms cooldown,
// and the same label cannot commit again until the hand leaves the frame
// for ~300 ms (that is how a double letter, L-L, is signed).

export interface SmootherOptions {
  windowSize?: number; // frames in the majority vote (spec: 8)
  holdMs?: number; // stability time before commit (spec: 600)
  cooldownMs?: number; // after a commit (spec: 400)
  absentResetMs?: number; // hand gone this long re-arms the same label (spec: 300)
  boundaryMs?: number; // hand gone this long = word boundary (spec: 1200)
}

export interface SmootherEvent {
  committed: string | null;
  wordBoundary: boolean;
}

export class TokenSmoother {
  private readonly windowSize: number;
  private readonly holdMs: number;
  private readonly cooldownMs: number;
  private readonly absentResetMs: number;
  private readonly boundaryMs: number;

  private history: Array<{ t: number; label: string | null }> = [];
  private candidate: string | null = null;
  private candidateSince = 0;
  private lastCommitAt = -Infinity;
  private lockedLabel: string | null = null;
  private absentSince: number | null = null;
  private boundaryFired = false;

  constructor(opts: SmootherOptions = {}) {
    this.windowSize = opts.windowSize ?? 8;
    this.holdMs = opts.holdMs ?? 600;
    this.cooldownMs = opts.cooldownMs ?? 400;
    this.absentResetMs = opts.absentResetMs ?? 300;
    this.boundaryMs = opts.boundaryMs ?? 1200;
  }

  reset(): void {
    this.history = [];
    this.candidate = null;
    this.lockedLabel = null;
    this.absentSince = null;
    this.boundaryFired = false;
  }

  push(label: string | null, t: number): SmootherEvent {
    const event: SmootherEvent = { committed: null, wordBoundary: false };
    this.history.push({ t, label });
    if (this.history.length > this.windowSize) this.history.shift();

    if (label === null) {
      if (this.absentSince === null) this.absentSince = t;
      const absentFor = t - this.absentSince;
      if (absentFor >= this.absentResetMs) this.lockedLabel = null;
      if (absentFor >= this.boundaryMs && !this.boundaryFired) {
        this.boundaryFired = true;
        event.wordBoundary = true;
      }
      this.candidate = null;
      return event;
    }
    this.absentSince = null;
    this.boundaryFired = false;

    // Majority vote over the window (nulls count as abstentions).
    const counts = new Map<string, number>();
    for (const h of this.history) {
      if (h.label) counts.set(h.label, (counts.get(h.label) ?? 0) + 1);
    }
    let majority: string | null = null;
    let majorityCount = 0;
    for (const [l, c] of counts) {
      if (c > majorityCount) {
        majority = l;
        majorityCount = c;
      }
    }
    const needed = Math.ceil(this.windowSize / 2) + 1; // > half of 8 = 5
    if (!majority || majorityCount < needed) {
      this.candidate = null;
      return event;
    }

    if (majority !== this.candidate) {
      this.candidate = majority;
      this.candidateSince = t;
      return event;
    }

    const stableFor = t - this.candidateSince;
    const cooledDown = t - this.lastCommitAt >= this.cooldownMs;
    if (
      stableFor >= this.holdMs &&
      cooledDown &&
      majority !== this.lockedLabel
    ) {
      event.committed = majority;
      this.lastCommitAt = t;
      this.lockedLabel = majority;
      this.candidate = null;
      this.history = [];
    }
    return event;
  }
}
