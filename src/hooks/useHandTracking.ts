// useHandTracking — the only bridge between components and MediaPipe
// (steering rule). Owns the camera stream and the tracker, exposes
// low-frequency React state (status, quality) plus a per-frame ref and a
// frame subscription for classifier logic that must not re-render React.
//
// Camera robustness contract: once getUserMedia succeeds, the stream is
// NEVER torn down because a model failed to load. A tracker failure puts
// the hook in 'camera-only' status — the live video stays visible and the
// UI can offer a retry — instead of killing the camera the user just
// granted. 'denied'/'unsupported'/'error' are reserved for failures to
// get a camera stream at all.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MediaPipeTracker } from '../lib/vision/tracker';
import {
  assessQuality,
  sampleBrightness,
  type QualityIssue,
} from '../lib/vision/quality';
import type { FaceFrame, HandFrame } from '../lib/vision/types';

export type CameraStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'camera-only'
  | 'denied'
  | 'unsupported'
  | 'error';

export interface HandTracking {
  videoRef: React.RefObject<HTMLVideoElement>;
  handsRef: React.MutableRefObject<HandFrame[]>;
  faceRef: React.MutableRefObject<FaceFrame | null>;
  status: CameraStatus;
  /** Non-null when the camera works but hand tracking failed to start. */
  trackerError: string | null;
  /** Technical detail (error name + message) for stream-start failures,
   *  shown small in the UI so a screenshot identifies the exact cause. */
  errorDetail: string | null;
  loadProgress: number;
  handPresent: boolean;
  qualityIssue: QualityIssue;
  /** Resolves true when a live camera stream exists afterwards (status
   *  'ready' or 'camera-only'), false when no camera could be started. */
  start: () => Promise<boolean>;
  /** Retry loading the tracking models on the already-live stream. */
  retryTracking: () => Promise<void>;
  stop: () => void;
  onFrame: (cb: (hands: HandFrame[], face: FaceFrame | null) => void) => () => void;
}

export function useHandTracking(): HandTracking {
  const videoRef = useRef<HTMLVideoElement>(null);
  const handsRef = useRef<HandFrame[]>([]);
  const faceRef = useRef<FaceFrame | null>(null);
  const trackerRef = useRef<MediaPipeTracker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const subscribers = useRef(new Set<(h: HandFrame[], f: FaceFrame | null) => void>());
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const lastHandAt = useRef(0);

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [handPresent, setHandPresent] = useState(false);
  const [qualityIssue, setQualityIssue] = useState<QualityIssue>(null);

  const wireTracker = useCallback((tracker: MediaPipeTracker) => {
    tracker.onProgress = (pct) => setLoadProgress(pct);
    tracker.onFrame((hands, face) => {
      handsRef.current = hands;
      if (face) faceRef.current = face;
      if (hands.length > 0) {
        lastHandAt.current = performance.now();
        setHandPresent((prev) => (prev ? prev : true));
      } else if (performance.now() - lastHandAt.current > 400) {
        setHandPresent((prev) => (prev ? false : prev));
      }
      for (const cb of subscribers.current) cb(hands, face);
    });
  }, []);

  /** Start (or restart) the tracker on the live stream. Never touches
   *  the stream itself: failure lands in 'camera-only', not a dead camera. */
  const startTracking = useCallback(async (): Promise<boolean> => {
    const video = videoRef.current;
    if (!video || !streamRef.current) return false;
    setStatus('loading');
    setTrackerError(null);
    let tracker = trackerRef.current;
    if (!tracker) {
      tracker = new MediaPipeTracker();
      trackerRef.current = tracker;
      wireTracker(tracker);
    }
    try {
      await tracker.start(video);
      setStatus('ready');
      return true;
    } catch (err) {
      const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      setTrackerError(`Hand tracking could not start on this device. (${detail.slice(0, 160)})`);
      setStatus('camera-only');
      return true; // the camera itself is live — only tracking failed
    }
  }, [wireTracker]);

  const stop = useCallback(() => {
    trackerRef.current?.stop();
    trackerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    handsRef.current = [];
    setHandPresent(false);
    setTrackerError(null);
    setErrorDetail(null);
    setLoadProgress(0);
    setStatus('idle');
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (streamRef.current) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported');
      return false;
    }
    setStatus('loading');
    setErrorDetail(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // 640x480 ideal: faster and far more reliable on mid-range phones
        // than 720p, and plenty for hand landmarks.
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const message = err instanceof Error ? err.message : String(err);
      setErrorDetail(`${name || 'Error'}: ${message}`.slice(0, 160));
      setStatus(name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'error');
      return false;
    }
    streamRef.current = stream;
    const video = videoRef.current;
    if (!video) {
      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStatus('error');
      return false;
    }
    try {
      video.srcObject = stream;
      await video.play();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const message = err instanceof Error ? err.message : String(err);
      setErrorDetail(`play() ${name || 'Error'}: ${message}`.slice(0, 160));
      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStatus('error');
      return false;
    }
    // The camera picture is live from here on. Model loading happens on
    // top of it and can fail without taking the picture away.
    return startTracking();
  }, [startTracking]);

  const retryTracking = useCallback(async () => {
    await startTracking();
  }, [startTracking]);

  // Brightness + quality sampling, twice a second (not per frame).
  useEffect(() => {
    if (status !== 'ready') return;
    if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !scratchRef.current) return;
      const brightness = sampleBrightness(video, scratchRef.current);
      const frame = handsRef.current[0] ?? null;
      const q = assessQuality(frame, brightness);
      setQualityIssue((prev) => (prev === q.issue ? prev : q.issue));
    }, 500);
    return () => window.clearInterval(id);
  }, [status]);

  useEffect(() => stop, [stop]);

  const onFrame = useCallback(
    (cb: (hands: HandFrame[], face: FaceFrame | null) => void) => {
      subscribers.current.add(cb);
      return () => {
        subscribers.current.delete(cb);
      };
    },
    [],
  );

  return {
    videoRef,
    handsRef,
    faceRef,
    status,
    trackerError,
    errorDetail,
    loadProgress,
    handPresent,
    qualityIssue,
    start,
    retryTracking,
    stop,
    onFrame,
  };
}
