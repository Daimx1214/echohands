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
  handBrightnessRegion,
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

export interface CameraDevice {
  deviceId: string;
  label: string;
}

/**
 * One truthful sentence about WHY the camera did not start, keyed on the
 * getUserMedia error name. The old copy always said "another app may be
 * using it" — wrong and misleading on a machine with no camera at all,
 * where the real error is NotFoundError.
 */
export function cameraStartHint(errorName: string | null): string {
  switch (errorName) {
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Another app may be using it. Close other camera apps and try again.';
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'The camera did not accept the requested settings.';
    case 'AbortError':
      return 'The camera start was interrupted.';
    default:
      return 'The camera may have glitched.';
  }
}

const CAMERA_PREF_KEY = 'echohands:camera-device';

function readCameraPref(): string | null {
  try {
    return localStorage.getItem(CAMERA_PREF_KEY);
  } catch {
    return null;
  }
}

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
  /** Just the DOMException name of the last stream-start failure, so the
   *  UI can pick a truthful hint via cameraStartHint instead of guessing
   *  a cause. Null when no start has failed. */
  errorName: string | null;
  loadProgress: number;
  handPresent: boolean;
  /** True once the optional face model has loaded. Face-dependent UI
   *  (question-face calibration) must gate on this: when false, the face
   *  model failed or is still loading and calibration cannot work. */
  faceAvailable: boolean;
  qualityIssue: QualityIssue;
  /** Video input devices on this machine (populated once a stream is
   *  live and permission lets the browser label them). More than one
   *  entry is common on laptops with an infrared Windows Hello camera —
   *  that camera's picture is black in normal light, so the user must be
   *  able to pick the real webcam. */
  cameras: CameraDevice[];
  /** deviceId of the camera feeding the current stream, when known. */
  activeCameraId: string | null;
  /** Restart the stream on another camera and remember the choice. */
  switchCamera: (deviceId: string) => Promise<void>;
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
  /** Start generation: stop() bumps it, and every async start
   *  continuation checks it after each await. A continuation that
   *  resumes with a stale generation knows stop() already ran and tears
   *  down whatever it just created instead of resurrecting the camera. */
  const startGenRef = useRef(0);
  /** The single in-flight start(), shared by concurrent callers so a
   *  double-tap can never open two streams. */
  const startPromiseRef = useRef<Promise<boolean> | null>(null);

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [errorName, setErrorName] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [handPresent, setHandPresent] = useState(false);
  const [faceAvailable, setFaceAvailable] = useState(false);
  const [qualityIssue, setQualityIssue] = useState<QualityIssue>(null);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  /** The camera the user picked (or the stored pick from last time).
   *  startInternal reads it; a stale id (camera unplugged since) falls
   *  back to the default camera instead of failing the start. */
  const preferredDeviceRef = useRef<string | null>(readCameraPref());

  /** Refresh the camera list + which one is live. Labels only exist
   *  after permission, so this runs once a stream is up. Best-effort:
   *  any failure just leaves the picker hidden. */
  const refreshCameras = useCallback(async (stream: MediaStream | null) => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const list = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
      setCameras(list);
      const liveId = stream?.getVideoTracks()[0]?.getSettings().deviceId;
      if (liveId) setActiveCameraId(liveId);
    } catch {
      // Enumeration is a convenience, never a reason to disturb the stream.
    }
  }, []);

  const wireTracker = useCallback((tracker: MediaPipeTracker) => {
    tracker.onProgress = (pct) => setLoadProgress(pct);
    tracker.onFaceAvailable = (available) => setFaceAvailable(available);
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
   *  the stream itself: failure lands in 'camera-only', not a dead camera.
   *  If stop() supersedes this call while the models load, the tracker
   *  that load created is torn down again and status is left exactly
   *  where stop() (or a newer start) put it. */
  const startTracking = useCallback(async (gen: number): Promise<boolean> => {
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
    } catch (err) {
      if (gen !== startGenRef.current) {
        // Superseded by stop(): stop() already stopped this tracker via
        // trackerRef, but the load may have finished creating models
        // after that — stop it again so nothing it created leaks.
        tracker.stop();
        return false;
      }
      const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      setTrackerError(`Hand tracking could not start on this device. (${detail.slice(0, 160)})`);
      setStatus('camera-only');
      return true; // the camera itself is live — only tracking failed
    }
    if (gen !== startGenRef.current) {
      // stop() ran during the model load, but the load succeeded after
      // stop() had already torn the tracker down: do not resurrect it.
      tracker.stop();
      return false;
    }
    setStatus('ready');
    return true;
  }, [wireTracker]);

  const stop = useCallback(() => {
    // Invalidate any in-flight start(): its continuations will see a
    // stale generation and tear down whatever they create.
    startGenRef.current++;
    startPromiseRef.current = null;
    trackerRef.current?.stop();
    trackerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    handsRef.current = [];
    // No stale face may survive a stop — Calibrate samples faceRef and
    // would otherwise read frames from the previous camera session.
    faceRef.current = null;
    setHandPresent(false);
    setFaceAvailable(false);
    setTrackerError(null);
    setErrorDetail(null);
    setErrorName(null);
    setLoadProgress(0);
    setStatus('idle');
  }, []);

  const startInternal = useCallback(async (gen: number): Promise<boolean> => {
    const stale = () => gen !== startGenRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported');
      return false;
    }
    setStatus('loading');
    setErrorDetail(null);
    setErrorName(null);
    let stream: MediaStream;
    // 640x480 ideal: faster and far more reliable on mid-range phones
    // than 720p, and plenty for hand landmarks. A remembered camera pick
    // wins over the facingMode default; if that exact device is gone
    // (unplugged / driver changed) the start retries once with the
    // default instead of dying on OverconstrainedError.
    const openStream = (deviceId: string | null) =>
      navigator.mediaDevices.getUserMedia({
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
          : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    try {
      try {
        stream = await openStream(preferredDeviceRef.current);
      } catch (firstErr) {
        if (!preferredDeviceRef.current) throw firstErr;
        preferredDeviceRef.current = null;
        try {
          localStorage.removeItem(CAMERA_PREF_KEY);
        } catch {
          // Storage unavailable (private mode): the in-memory clear above
          // already prevents a repeat failure this session.
        }
        stream = await openStream(null);
      }
    } catch (err) {
      if (stale()) return false; // stop() already reported the outcome
      const name = err instanceof DOMException ? err.name : '';
      const message = err instanceof Error ? err.message : String(err);
      setErrorName(name || null);
      setErrorDetail(`${name || 'Error'}: ${message}`.slice(0, 160));
      setStatus(name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'error');
      return false;
    }
    if (stale()) {
      // stop() ran while the browser was asking for the camera. It could
      // not stop this stream (it did not exist yet), so tear it down
      // here and leave status where stop() put it ('idle').
      stream.getTracks().forEach((t) => t.stop());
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
      if (stale()) return false;
      const name = err instanceof DOMException ? err.name : '';
      const message = err instanceof Error ? err.message : String(err);
      setErrorName(name || null);
      setErrorDetail(`play() ${name || 'Error'}: ${message}`.slice(0, 160));
      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStatus('error');
      return false;
    }
    if (stale()) {
      // stop() ran during play(): it already stopped this stream's
      // tracks; just detach it from the element if it is still ours and
      // stay silent — status belongs to stop() / a newer start now.
      if (video.srcObject === stream) video.srcObject = null;
      return false;
    }
    // The camera picture is live from here on. Model loading happens on
    // top of it and can fail without taking the picture away.
    void refreshCameras(stream);
    return startTracking(gen);
  }, [startTracking, refreshCameras]);

  const start = useCallback((): Promise<boolean> => {
    if (streamRef.current) return Promise.resolve(true);
    // Concurrent callers (double-tap across Converse/Teach/Learn) share
    // the one in-flight start instead of racing two getUserMedia calls.
    if (startPromiseRef.current) return startPromiseRef.current;
    const p = startInternal(startGenRef.current);
    startPromiseRef.current = p;
    const clear = () => {
      if (startPromiseRef.current === p) startPromiseRef.current = null;
    };
    p.then(clear, clear);
    return p;
  }, [startInternal]);

  const retryTracking = useCallback(async () => {
    await startTracking(startGenRef.current);
  }, [startTracking]);

  const switchCamera = useCallback(
    async (deviceId: string) => {
      if (deviceId === activeCameraId && streamRef.current) return;
      preferredDeviceRef.current = deviceId;
      try {
        localStorage.setItem(CAMERA_PREF_KEY, deviceId);
      } catch {
        // Private mode: the pick still applies for this session via the ref.
      }
      setActiveCameraId(deviceId);
      stop();
      await start();
    },
    [activeCameraId, start, stop],
  );

  // Brightness + quality sampling, twice a second (not per frame).
  useEffect(() => {
    if (status !== 'ready') return;
    if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !scratchRef.current) return;
      const frame = handsRef.current[0] ?? null;
      // Sample brightness around the hand when one is present: a dark
      // wall behind a well-lit hand must not read as "low light".
      const brightness = sampleBrightness(
        video,
        scratchRef.current,
        frame ? handBrightnessRegion(frame.lm) : null,
      );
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
    errorName,
    loadProgress,
    handPresent,
    faceAvailable,
    qualityIssue,
    cameras,
    activeCameraId,
    switchCamera,
    start,
    retryTracking,
    stop,
    onFrame,
  };
}
