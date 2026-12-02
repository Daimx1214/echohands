import { describe, expect, it } from 'vitest';
import { planSigns, samplePlan, sampleLoopFrame, planDurationMs } from '../../src/lib/avatar/animator';
import { WORD_POSES } from '../../src/lib/avatar/poses';
import signsData from '../../src/data/signs.json';

const SIGN_IDS = new Set((signsData as Array<{ id: string }>).map((s) => s.id));

describe('planSigns (spec 8.1: every word gets a sign or a fingerspelling)', () => {
  it('uses the curated sign for a known word', () => {
    const plan = planSigns('doctor');
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ type: 'sign', id: 'doctor' });
  });

  it('matches the two-word sign "thank you" as one sign', () => {
    const plan = planSigns('thank you');
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ type: 'sign', id: 'thank_you' });
  });

  it('fingerspells unknown words', () => {
    const plan = planSigns('The doctor will see you in ten minutes');
    const spelled = plan.filter((p) => p.type === 'spell').map((p) => p.id);
    expect(spelled).toContain('MINUTES');
    expect(spelled).toContain('THE');
    // ...and every planned sign really exists.
    for (const item of plan) {
      if (item.type === 'sign') expect(SIGN_IDS.has(item.id)).toBe(true);
    }
  });

  it('maps "I" onto the ME sign', () => {
    const plan = planSigns('I need help');
    expect(plan[0]).toMatchObject({ type: 'sign', id: 'me' });
  });

  it('every sign id in a plan has avatar poses', () => {
    const plan = planSigns('Hello, I need the doctor and some water please');
    for (const item of plan) {
      if (item.type === 'sign') expect(WORD_POSES[item.id]).toBeDefined();
    }
  });

  it('empty text produces an empty plan', () => {
    expect(planSigns('')).toEqual([]);
    expect(planSigns('   ')).toEqual([]);
  });
});

describe('samplePlan', () => {
  it('reports done after the plan duration', () => {
    const plan = planSigns('hello');
    const total = planDurationMs(plan, 1);
    expect(samplePlan(plan, total + 10, 1).done).toBe(true);
    expect(samplePlan(plan, 10, 1).done).toBe(false);
  });
  it('produces landmarks mid-plan', () => {
    const plan = planSigns('hello');
    const s = samplePlan(plan, 100, 1);
    expect(s.lm).not.toBeNull();
    expect(s.lm).toHaveLength(21);
  });
});

describe('sampleLoopFrame (loop preview must never flash the idle pose)', () => {
  it('holds the sign’s final pose and caption through the inter-loop gap', () => {
    const plan = planSigns('water');
    const dur = planDurationMs(plan, 1);
    // The raw sampler is done/null in the gap — that is what used to
    // make the stage fall back to the idle HELLO pose mid-loop.
    expect(samplePlan(plan, dur + 100, 1).done).toBe(true);
    expect(samplePlan(plan, dur + 100, 1).lm).toBeNull();

    const gap = sampleLoopFrame(plan, dur + 100, 1);
    expect(gap.done).toBe(false);
    expect(gap.lm).not.toBeNull();
    expect(gap.lm).toHaveLength(21);
    expect(gap.caption).toBe('water');
    // The held frame is exactly the plan's last frame.
    expect(gap.lm).toEqual(samplePlan(plan, dur - 1, 1).lm);
  });

  it('matches samplePlan during the plan itself and wraps into the next loop', () => {
    const plan = planSigns('water');
    const dur = planDurationMs(plan, 1);
    expect(sampleLoopFrame(plan, 100, 1)).toEqual(samplePlan(plan, 100, 1));
    // 100 ms into the SECOND repetition looks like 100 ms into the first.
    expect(sampleLoopFrame(plan, dur + 350 + 100, 1)).toEqual(samplePlan(plan, 100, 1));
  });
});
