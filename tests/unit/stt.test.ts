// STT event wiring tests (FIX PASS 4, 2026-12-02).
//
// The defect: startListening declared onend/onerror on its internal
// recognition interface but never assigned them, so a no-speech or
// network failure ended recognition silently while Converse kept
// showing "Stop listening". These tests pin the wiring with a fake
// SpeechRecognition constructor.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startListening, sttSupported } from '../../src/lib/speech/stt';

interface FakeResult {
  isFinal: boolean;
  0: { transcript: string };
}

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = '';
  interimResults = false;
  continuous = false;
  onresult: ((e: { resultIndex: number; results: FakeResult[] }) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error?: string }) => void) | null = null;
  startCalls = 0;
  stopCalls = 0;

  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.startCalls++;
  }
  stop() {
    this.stopCalls++;
  }
  emitResult(transcript: string, isFinal: boolean) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript } }] });
  }
  emitEnd() {
    this.onend?.();
  }
  emitError(error: string) {
    this.onerror?.({ error });
  }
}

const g = globalThis as Record<string, unknown>;

beforeEach(() => {
  FakeRecognition.instances = [];
  g['window'] = { SpeechRecognition: FakeRecognition };
});

afterEach(() => {
  delete g['window'];
});

describe('startListening event wiring', () => {
  it('returns null and reports unsupported when no constructor exists', () => {
    g['window'] = {};
    expect(sttSupported()).toBe(false);
    expect(startListening({ lang: 'en-US' }, () => {})).toBeNull();
  });

  it('starts recognition with the requested language and interim results', () => {
    const handle = startListening({ lang: 'en-US' }, () => {});
    expect(handle).not.toBeNull();
    const rec = FakeRecognition.instances[0]!;
    expect(rec.startCalls).toBe(1);
    expect(rec.lang).toBe('en-US');
    expect(rec.interimResults).toBe(true);
  });

  it('forwards interim and final results to onText', () => {
    const onText = vi.fn();
    startListening({ lang: 'en-US' }, onText);
    const rec = FakeRecognition.instances[0]!;
    rec.emitResult('hel', false);
    rec.emitResult('hello', true);
    expect(onText).toHaveBeenCalledWith('hel', false);
    expect(onText).toHaveBeenCalledWith('hello', true);
  });

  it('wires onerror through with the error name (was never assigned)', () => {
    const onError = vi.fn();
    startListening({ lang: 'en-US' }, () => {}, { onError });
    FakeRecognition.instances[0]!.emitError('no-speech');
    expect(onError).toHaveBeenCalledWith('no-speech');
  });

  it('wires onend through (was never assigned)', () => {
    const onEnd = vi.fn();
    startListening({ lang: 'en-US' }, () => {}, { onEnd });
    FakeRecognition.instances[0]!.emitEnd();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('the returned handle stops the recognition', () => {
    const handle = startListening({ lang: 'en-US' }, () => {});
    handle!.stop();
    expect(FakeRecognition.instances[0]!.stopCalls).toBe(1);
  });
});
