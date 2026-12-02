// Tracker lifecycle race tests (FIX PASS 4, 2026-12-02).
//
// Defects pinned here, all around async model loading vs stop():
//  - loadFace() raced stop(): a FaceLandmarker created after stop() was
//    assigned to a stopped tracker, never closed, and flipped
//    faceAvailable on it. Late creations must be closed, not adopted.
//  - start() during 'loading' returned immediately, so callers were told
//    "ready" for a load that later failed. Concurrent starts must share
//    the in-flight load's REAL outcome.
//  - Progress sat at 75% while tracking was already usable; it must hit
//    100 when the HAND model is ready (face is only a bonus).
//  - A hand model created after stop() superseded its load must be
//    closed, not adopted.
//
// @mediapipe/tasks-vision is mocked with controllable factories; no wasm
// or model files are involved.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  handCreate: vi.fn(),
  faceCreate: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn(async () => ({})) },
  HandLandmarker: { createFromOptions: h.handCreate },
  FaceLandmarker: { createFromOptions: h.faceCreate },
}));

import { MediaPipeTracker } from '../../src/lib/vision/tracker';

interface FakeLandmarker {
  close: ReturnType<typeof vi.fn>;
  detectForVideo: ReturnType<typeof vi.fn>;
}

function fakeLandmarker(): FakeLandmarker {
  return {
    close: vi.fn(),
    detectForVideo: vi.fn(() => ({ landmarks: [], handednesses: [] })),
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const video = { readyState: 0, currentTime: 0 } as unknown as HTMLVideoElement;

/** Let queued microtasks (async continuations) run to completion. */
async function flush(times = 10) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

beforeEach(() => {
  vi.clearAllMocks();
  // The tracker starts a rAF loop on ready; in Node there is no rAF and
  // the loop body is irrelevant to lifecycle, so stub it inert.
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  // Default: face loads fine and instantly unless a test overrides it.
  h.faceCreate.mockImplementation(async () => fakeLandmarker());
});

describe('MediaPipeTracker lifecycle', () => {
  it('status() reports idle truthfully — before start and after stop', async () => {
    h.handCreate.mockImplementation(async () => fakeLandmarker());
    const tracker = new MediaPipeTracker();
    // The old mapping reported a never-started tracker as 'loading'.
    expect(tracker.status()).toBe('idle');
    await tracker.start(video);
    expect(tracker.status()).toBe('ready');
    tracker.stop();
    expect(tracker.status()).toBe('idle');
  });

  it('progress reaches 100 when the HAND model is ready, even while the face model is still loading', async () => {
    h.handCreate.mockImplementation(async () => fakeLandmarker());
    const faceGate = deferred<FakeLandmarker>();
    h.faceCreate.mockImplementation(() => faceGate.promise);

    const tracker = new MediaPipeTracker();
    await tracker.start(video);

    expect(tracker.status()).toBe('ready');
    expect(tracker.loadProgress).toBe(100);
    expect(tracker.faceAvailable).toBe(false); // face still in flight — a bonus, not a blocker
    tracker.stop();
  });

  it('a face landmarker created after stop() is closed, never adopted', async () => {
    h.handCreate.mockImplementation(async () => fakeLandmarker());
    const faceGate = deferred<FakeLandmarker>();
    h.faceCreate.mockImplementation(() => faceGate.promise);

    const tracker = new MediaPipeTracker();
    await tracker.start(video);
    tracker.stop();

    const lateFace = fakeLandmarker();
    faceGate.resolve(lateFace);
    await flush();

    expect(lateFace.close).toHaveBeenCalledTimes(1);
    expect(tracker.faceAvailable).toBe(false);
  });

  it('a hand landmarker created after stop() superseded its load is closed, and start rejects', async () => {
    const handGate = deferred<FakeLandmarker>();
    h.handCreate.mockImplementation(() => handGate.promise);

    const tracker = new MediaPipeTracker();
    const started = tracker.start(video);
    const assertion = expect(started).rejects.toThrow(/superseded/);
    tracker.stop();

    const lateHands = fakeLandmarker();
    handGate.resolve(lateHands);
    await assertion;

    expect(lateHands.close).toHaveBeenCalledTimes(1);
    expect(tracker.status()).not.toBe('ready');
  });

  it('concurrent start() calls share one load and its genuine failure', async () => {
    h.handCreate.mockRejectedValue(new Error('wasm boom'));

    const tracker = new MediaPipeTracker();
    const a = tracker.start(video);
    const b = tracker.start(video);
    await expect(a).rejects.toThrow('wasm boom');
    await expect(b).rejects.toThrow('wasm boom');

    // One shared load: 2 init attempts x (GPU + CPU fallback) = 4 calls,
    // not a second independent load (which would make it 8).
    expect(h.handCreate).toHaveBeenCalledTimes(4);
    expect(tracker.status()).toBe('error');
  });

  it('concurrent start() calls share one load and its genuine success', async () => {
    h.handCreate.mockImplementation(async () => fakeLandmarker());

    const tracker = new MediaPipeTracker();
    await Promise.all([tracker.start(video), tracker.start(video)]);

    expect(h.handCreate).toHaveBeenCalledTimes(1);
    expect(tracker.status()).toBe('ready');
    tracker.stop();
  });

  it('start() after a stop-superseded load works fresh', async () => {
    const handGate = deferred<FakeLandmarker>();
    h.handCreate.mockImplementation(() => handGate.promise);

    const tracker = new MediaPipeTracker();
    const first = tracker.start(video);
    const firstAssertion = expect(first).rejects.toThrow(/superseded/);
    tracker.stop();
    handGate.resolve(fakeLandmarker());
    await firstAssertion;

    h.handCreate.mockImplementation(async () => fakeLandmarker());
    await tracker.start(video);
    expect(tracker.status()).toBe('ready');
    expect(tracker.loadProgress).toBe(100);
    tracker.stop();
  });
});
