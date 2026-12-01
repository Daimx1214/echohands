// useHandTracking — the only bridge between components and MediaPipe
// (steering rule). Owns the camera stream and the tracker, exposes
// low-frequency React state (status, quality) plus a per-frame ref and a
// frame subscription for classifier logic that must not re-render React.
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
  | 'denied'
  | 'unsupported'
  | 'error';

export interface HandTracking {
  videoRef: React.RefObject<HTMLVideoElement>;
  handsRef: React.MutableRefObject<HandFrame[]>;
  faceRef: React.MutableRefObject<FaceFrame | null>;
  status: CameraStatus;
  loadProgress: number;
  handPresent: boolean;
  qualityIssue: QualityIssue;
  start: () => Promise<void>;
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
  const [loadProgress, setLoadProgress] = useState(0);
  const [handPresent, setHandPresent] = useState(false);
  const [qualityIssue, setQualityIssue] = useState<QualityIssue>(null);

  const stop = useCallback(() => {
    trackerRef.current?.stop();
    trackerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    handsRef.current = [];
    setHandPresent(false);
    setStatus('idle');
  }, []);

  const start = useCallback(async () => {
    if (trackerRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported');
      return;
    }
    setStatus('loading');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error('video element not mounted');
      video.srcObject = stream;
      await video.play();

      const tracker = new MediaPipeTracker();
      trackerRef.current = tracker;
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
      await tracker.start(video);
      setStatus('ready');
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      setStatus(name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'error');
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      trackerRef.current = null;
    }
  }, []);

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
    loadProgress,
    handPresent,
    qualityIssue,
    start,
    stop,
    onFrame,
  };
}
