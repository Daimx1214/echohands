import { describe, expect, it } from 'vitest';
import { HoldGate } from '../../src/lib/classify/hold';

describe('HoldGate (Learn hold-to-pass)', () => {
  it('a single qualifying frame does NOT pass', () => {
    const gate = new HoldGate(500, 80);
    const snap = gate.update(95, 1000);
    expect(snap.passed).toBe(false);
    expect(snap.holding).toBe(true);
    expect(snap.fraction).toBe(0);
  });

  it('passes only once qualifying evaluations span the required time', () => {
    const gate = new HoldGate(500, 80);
    // Static scoring cadence is ~120 ms.
    expect(gate.update(90, 0).passed).toBe(false);
    expect(gate.update(90, 120).passed).toBe(false);
    expect(gate.update(90, 240).passed).toBe(false);
    expect(gate.update(90, 360).passed).toBe(false);
    expect(gate.update(90, 480).passed).toBe(false);
    const snap = gate.update(90, 500);
    expect(snap.passed).toBe(true);
    expect(snap.holding).toBe(false);
    expect(snap.fraction).toBe(1);
  });

  it('a flicker — one good frame, then a drop — never passes and resets', () => {
    const gate = new HoldGate(500, 80);
    gate.update(100, 0);
    const dropped = gate.update(40, 120);
    expect(dropped).toEqual({ holding: false, passed: false, fraction: 0, heldMs: 0 });
    // The run starts over from the drop, not from the flicker.
    expect(gate.update(90, 240).heldMs).toBe(0);
    expect(gate.update(90, 600).passed).toBe(false);
    expect(gate.update(90, 740).passed).toBe(true);
  });

  it('losing the hand (null) resets the run', () => {
    const gate = new HoldGate(500, 80);
    gate.update(90, 0);
    gate.update(90, 300);
    expect(gate.update(null, 400).holding).toBe(false);
    expect(gate.update(90, 500).heldMs).toBe(0);
  });

  it('a score exactly at the threshold counts; one below does not', () => {
    const gate = new HoldGate(500, 80);
    expect(gate.update(80, 0).holding).toBe(true);
    expect(gate.update(79, 100).holding).toBe(false);
  });

  it('passed does not latch: dropping below threshold after passing resets', () => {
    const gate = new HoldGate(500, 80);
    gate.update(90, 0);
    expect(gate.update(90, 500).passed).toBe(true);
    expect(gate.update(10, 620).passed).toBe(false);
  });

  it('sparse evaluations (motion cadence ~700 ms) pass on the second consecutive qualifying eval', () => {
    const gate = new HoldGate(500, 80);
    expect(gate.update(88, 0).passed).toBe(false);
    expect(gate.update(88, 700).passed).toBe(true);
  });

  it('reset() clears an accumulating run', () => {
    const gate = new HoldGate(500, 80);
    gate.update(90, 0);
    gate.reset();
    expect(gate.update(90, 100).heldMs).toBe(0);
  });
});
