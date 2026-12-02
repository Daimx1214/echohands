import { describe, expect, it } from 'vitest';
import { planSigns, samplePlan, planDurationMs } from '../../src/lib/avatar/animator';
import { NUMBER_POSES } from '../../src/lib/avatar/poses';
import { signConflict } from '../../src/lib/classify/fewshot';
import { dtwDistance } from '../../src/lib/classify/motion-dtw';
import { QuestionDetector } from '../../src/lib/face/grammar';
import { ruleSuggestions } from '../../src/lib/language/suggestions';
import { sentencePreservesTokens } from '../../src/lib/language/sentence-rules';
import { sentencePreservesTokens as apiSentencePreservesTokens } from '../../api/_lib/sentence-rules';
import { ruleSuggestions as apiRuleSuggestions } from '../../api/_lib/suggestions';
import {
  assessQuality,
  handBrightnessRegion,
} from '../../src/lib/vision/quality';
import { buildStaticGallery } from '../../src/data/gallery';
import type { HandFrame, Landmark } from '../../src/lib/vision/types';

// ---------------------------------------------------------------------------
// Item 7a: phrasebook suggestions match the TAIL of the tokens (suffix),
// not only a prefix starting at token 0.
// ---------------------------------------------------------------------------
describe('ruleSuggestions suffix matching', () => {
  it('fires when the phrase is how the signing ends, not how it began', () => {
    // HELLO came first; the ME NEED phrase is the tail. Prefix-only
    // matching returned nothing here and left the suggestion bar empty.
    const s = ruleSuggestions(['HELLO', 'ME', 'NEED'], 'general');
    expect(s).toContain('I need help');
  });

  it('keeps the old prefix behaviour for exact starts', () => {
    expect(ruleSuggestions(['ME', 'NEED'], 'general')).toContain('I need help');
    expect(ruleSuggestions(['ME'], 'general')).toContain('I need help');
  });

  it('does not fire when the tail is a different phrase', () => {
    const s = ruleSuggestions(['ME', 'WANT'], 'general');
    // 'I need the doctor' hangs off the ME NEED tail — must not appear.
    expect(s).not.toContain('I need the doctor');
    expect(s).toContain('I want water');
  });

  it('api copy behaves the same', () => {
    expect(apiRuleSuggestions(['HELLO', 'ME', 'NEED'], 'general')).toContain('I need help');
  });
});

// ---------------------------------------------------------------------------
// Item 8: the fidelity check must accept natural LLM punctuation —
// contractions and curly quotes — instead of demoting to rules.
// ---------------------------------------------------------------------------
describe('sentencePreservesTokens punctuation tolerance', () => {
  const cases: Array<[string, string[], boolean]> = [
    // Contractions preserve their base token.
    ["I'm here.", ['ME'], true],
    ['You’re welcome.', ['YOU'], true],
    // Curly apostrophes/quotes are normalised before checking.
    ['I’m here.', ['ME'], true],
    ['“I need help.”', ['ME', 'NEED', 'HELP'], true],
    // A colon is a word boundary: "name:" contains the word "name".
    ['My name: Daim', ['ME', 'NAME', 'Daim'], true],
    // A merely prefixed word is NOT the token.
    ['Your name is Daim', ['YOU'], false],
    ['Your name is Daim', ['ME'], false],
  ];

  it('src copy', () => {
    for (const [sentence, tokens, expected] of cases) {
      expect(sentencePreservesTokens(sentence, tokens), sentence).toBe(expected);
    }
  });

  it('api copy stays in sync', () => {
    for (const [sentence, tokens, expected] of cases) {
      expect(apiSentencePreservesTokens(sentence, tokens), sentence).toBe(expected);
    }
  });
});

// ---------------------------------------------------------------------------
// Item 9: the avatar signs numbers; apostrophes burn no slot.
// ---------------------------------------------------------------------------
describe('planSigns numbers and apostrophes', () => {
  it('has a pose for every digit 0-9', () => {
    for (const d of '0123456789') expect(NUMBER_POSES[d]).toBeDefined();
  });

  it('plans "call 1122" with the number kept, digit by digit', () => {
    const plan = planSigns('call 1122');
    expect(plan[0]).toMatchObject({ type: 'sign', id: 'call' });
    const digits = plan.filter((p) => p.id.startsWith('num_')).map((p) => p.id);
    expect(digits).toEqual(['num_1', 'num_1', 'num_2', 'num_2']);
  });

  it('every digit samples to real landmarks with a Number caption', () => {
    for (const d of '0123456789') {
      const plan = planSigns(`call ${d}`);
      const digitItem = plan.find((p) => p.id === `num_${d}`)!;
      const start = planDurationMs(plan.slice(0, plan.indexOf(digitItem)), 1);
      const s = samplePlan(plan, start + 10, 1);
      expect(s.lm, `digit ${d}`).not.toBeNull();
      expect(s.caption).toBe(`Number ${d}`);
    }
  });

  it('mixes letters and digits inside one word', () => {
    const plan = planSigns('room 101');
    expect(plan.map((p) => p.id)).toEqual(['ROOM', 'num_1', 'num_0', 'num_1']);
  });

  it("an apostrophe inside a word burns no fingerspell slot (DON'T)", () => {
    const plan = planSigns("don't");
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ type: 'spell', id: 'DONT', ms: 4 * 350 });
    expect(plan.some((p) => p.id.includes("'"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Item 2b: Teach conflict detection calibrated by intra-class spread.
// ---------------------------------------------------------------------------
describe('signConflict (spec 7.3: 1.3x intra-class spread)', () => {
  const gallery = buildStaticGallery();
  const byLabelSession = (label: string, sessions: number[]) =>
    gallery
      .filter((s) => s.label === label && sessions.includes(s.session))
      .map((s) => s.vector);

  it('warns when the candidate is the same sign as a built-in', () => {
    // Reference = the first 24 gallery samples (session 0), exactly what
    // Teach compares against; candidate = a different session of the
    // same sign, i.e. a fresh "recording" of it. (Session 3 is the
    // benchmark's deliberately extreme held-out profile and sits just
    // past the 1.3x line; ordinary re-recordings land inside it, and a
    // different sign lands ~40x beyond it — see the next test.)
    const reference = byLabelSession('B', [0, 1, 2]).slice(0, 24);
    const candidate = byLabelSession('B', [1]).slice(0, 4);
    expect(signConflict(candidate, reference)).toBe(true);
  });

  it('does not warn for a genuinely different sign', () => {
    const reference = byLabelSession('B', [0, 1, 2]).slice(0, 24);
    const candidate = byLabelSession('S', [3]).slice(0, 4);
    expect(signConflict(candidate, reference)).toBe(false);
  });

  it('cannot claim a conflict against a single-sample reference', () => {
    const reference = byLabelSession('B', [0]).slice(0, 1);
    const candidate = byLabelSession('B', [3]).slice(0, 4);
    expect(signConflict(candidate, reference)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Item 18: frameDistance must not silently truncate mismatched vectors —
// via the public dtwDistance, mismatched frame lengths are incomparable.
// ---------------------------------------------------------------------------
describe('dtwDistance length guard', () => {
  it('returns Infinity when frame lengths differ', () => {
    const a = [new Float32Array([0, 0, 0])];
    const b = [new Float32Array([0, 0, 0, 0, 0])];
    expect(dtwDistance(a, b)).toBe(Number.POSITIVE_INFINITY);
  });

  it('still measures identical sequences as 0', () => {
    const seq = [new Float32Array([1, 2, 3]), new Float32Array([4, 5, 6])];
    expect(dtwDistance(seq, seq)).toBeCloseTo(0, 8);
  });
});

// ---------------------------------------------------------------------------
// Item 19: head tilt corroborates the brow raise (halves the hold time).
// ---------------------------------------------------------------------------
describe('QuestionDetector head-tilt corroboration', () => {
  const frame = (brow: number, headPitchDeg: number) => ({ t: 0, brow, headPitchDeg });

  it('brow raise alone still needs the full 300 ms hold', () => {
    const det = new QuestionDetector();
    det.calibrate([0.1, 0.1, 0.1]);
    expect(det.update(frame(0.45, 0), 0)).toBe(false);
    expect(det.update(frame(0.45, 0), 200)).toBe(false);
    expect(det.update(frame(0.45, 0), 300)).toBe(true);
    expect(det.headTiltSupports).toBe(false);
  });

  it('a forward tilt with the raise counts after half the hold', () => {
    const det = new QuestionDetector();
    det.calibrate([0.1, 0.1, 0.1]);
    expect(det.update(frame(0.45, 12), 0)).toBe(false);
    expect(det.headTiltSupports).toBe(true);
    expect(det.update(frame(0.45, 12), 160)).toBe(true);
  });

  it('the question window is 4 s: a raise 2.5 s before SEND still counts', () => {
    const det = new QuestionDetector();
    det.calibrate([0.1, 0.1, 0.1]);
    det.update(frame(0.45, 0), 0);
    expect(det.update(frame(0.45, 0), 300)).toBe(true); // held at t=300
    // At the old 2 s window both of these were already lost.
    expect(det.wasQuestion(300 + 2500)).toBe(true);
    expect(det.wasQuestion(300 + 3900)).toBe(true);
    expect(det.wasQuestion(300 + 4100)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Items 3 + 17: quality ignores the handedness score; brightness region
// follows the hand.
// ---------------------------------------------------------------------------
describe('assessQuality / handBrightnessRegion', () => {
  const lm = (palm: number): Landmark[] => {
    const pts: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    pts[9] = { x: 0.5, y: 0.5 - palm, z: 0 }; // wrist -> middle MCP distance
    return pts;
  };
  const frameWith = (score: number, palm: number): HandFrame => ({
    t: 0,
    handedness: 'Right',
    score,
    lm: lm(palm),
  });

  it('a low handedness score is NOT a quality problem', () => {
    // score is MediaPipe's confidence in the Left/Right label only.
    expect(assessQuality(frameWith(0.05, 0.2), 200)).toEqual({
      ok: true,
      issue: null,
      brightness: 200,
    });
  });

  it('a tiny (far away) hand is flagged from landmark geometry', () => {
    expect(assessQuality(frameWith(0.99, 0.03), 200).issue).toBe('too-far');
  });

  it('brightness issues still win over geometry', () => {
    expect(assessQuality(frameWith(0.99, 0.03), 20).issue).toBe('too-dark');
    expect(assessQuality(null, 40).issue).toBe('low-light');
    expect(assessQuality(null, 200).issue).toBeNull();
  });

  it('the brightness region is the hand bbox, flipped to image space and clamped', () => {
    const hand: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.4, z: 0 }));
    hand[8] = { x: 0.3, y: 0.2, z: 0 }; // fingertip, model space
    const region = handBrightnessRegion(hand)!;
    // Model (0.3, 0.2) is image (0.7, 0.8): the region must reach it.
    expect(region.x).toBeLessThanOrEqual(0.6);
    expect(region.x + region.w).toBeGreaterThanOrEqual(0.7);
    expect(region.y + region.h).toBeGreaterThanOrEqual(0.8);
    expect(region.x).toBeGreaterThanOrEqual(0);
    expect(region.y).toBeGreaterThanOrEqual(0);
    expect(region.x + region.w).toBeLessThanOrEqual(1);
    expect(region.y + region.h).toBeLessThanOrEqual(1);
    expect(handBrightnessRegion([])).toBeNull();
  });
});
