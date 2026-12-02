// TTS voice-selection race tests (FIX PASS 4, 2026-12-02).
//
// The defect: speak() read getVoices() synchronously. On first use in
// Chrome that list is commonly EMPTY (it fills in when 'voiceschanged'
// fires), so the intended English voice silently wasn't applied.
// pickEnglishVoice now waits for voiceschanged, bounded at ~500 ms,
// with the old fallback (browser default voice) preserved.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pickEnglishVoice, speak } from '../../src/lib/speech/tts';

type VoiceLike = { lang: string; name: string };

class FakeUtterance {
  voice: VoiceLike | null = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onstart: (() => void) | null = null;
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}

class FakeSynth {
  voices: VoiceLike[] = [];
  spoken: FakeUtterance[] = [];
  private listeners = new Set<() => void>();

  getVoices() {
    return this.voices;
  }
  addEventListener(_type: string, cb: () => void) {
    this.listeners.add(cb);
  }
  removeEventListener(_type: string, cb: () => void) {
    this.listeners.delete(cb);
  }
  fireVoicesChanged() {
    for (const cb of [...this.listeners]) cb();
  }
  cancel() {}
  speak(u: FakeUtterance) {
    this.spoken.push(u);
  }
}

const enVoice: VoiceLike = { lang: 'en-US', name: 'English' };
const urVoice: VoiceLike = { lang: 'ur-PK', name: 'Urdu' };

const g = globalThis as Record<string, unknown>;
let synth: FakeSynth;

beforeEach(() => {
  synth = new FakeSynth();
  g['window'] = {
    speechSynthesis: synth,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  };
  g['SpeechSynthesisUtterance'] = FakeUtterance;
});

afterEach(() => {
  delete g['window'];
  delete g['SpeechSynthesisUtterance'];
});

/** Let queued microtasks run. */
async function flush(times = 10) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

describe('pickEnglishVoice', () => {
  it('returns the English voice immediately when the list is populated', async () => {
    synth.voices = [urVoice, enVoice];
    await expect(pickEnglishVoice(synth as never)).resolves.toBe(enVoice);
  });

  it('returns null immediately when the list is populated but has no English voice', async () => {
    synth.voices = [urVoice];
    await expect(pickEnglishVoice(synth as never, 20)).resolves.toBeNull();
  });

  it('waits for voiceschanged when the list starts empty, then picks English', async () => {
    const p = pickEnglishVoice(synth as never);
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    await flush();
    expect(settled).toBe(false); // still waiting — the old code returned null here

    synth.voices = [enVoice];
    synth.fireVoicesChanged();
    await expect(p).resolves.toBe(enVoice);
  });

  it('gives up after the bound and resolves null when voices never arrive', async () => {
    await expect(pickEnglishVoice(synth as never, 20)).resolves.toBeNull();
  });
});

describe('speak voice application', () => {
  it('applies the English voice that only arrives via voiceschanged', async () => {
    const done = speak('hello doctor');
    await flush();
    expect(synth.spoken).toHaveLength(0); // waiting for the voice list

    synth.voices = [enVoice];
    synth.fireVoicesChanged();
    await flush();

    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]!.voice).toBe(enVoice);
    synth.spoken[0]!.onend?.();
    await expect(done).resolves.toBeUndefined();
  });

  it('speaks with the default voice when no English voice exists', async () => {
    synth.voices = [urVoice];
    const done = speak('hello');
    await flush();
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]!.voice).toBeNull();
    synth.spoken[0]!.onend?.();
    await expect(done).resolves.toBeUndefined();
  });

  it('fires onStart only when the utterance actually starts', async () => {
    synth.voices = [enVoice];
    let started = 0;
    const done = speak('hello', { onStart: () => started++ });
    await flush();
    expect(synth.spoken).toHaveLength(1);
    // Not yet: this is the signal Emergency uses to detect that an
    // autoplay-blocked utterance never sounded (it never starts).
    expect(started).toBe(0);
    synth.spoken[0]!.onstart?.();
    expect(started).toBe(1);
    synth.spoken[0]!.onend?.();
    await expect(done).resolves.toBeUndefined();
  });
});
