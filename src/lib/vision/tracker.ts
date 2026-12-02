// MediaPipe tracker — spec 7.1. Self-hosted wasm (/wasm) and models
// (/models), no CDN. HandLandmarker every frame, FaceLandmarker every 2nd
// frame, GPU delegate with CPU fallback. Implements the Tracker contract
// from spec 8.1. Components never touch MediaPipe directly — they use the
// useHandTracking hook built on this class.
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
} from '@mediapipe/tasks-vision';
import { browAverage, headPitchDeg } from '../face/grammar';
import type { FaceFrame, HandFrame, Landmark, Tracker } from './types';

/**
 * Convert MediaPipe image-space landmarks into the app's model space.
 *
 * MediaPipe reports landmarks in image coordinates: x right, y DOWN, and
 * z as depth with SMALLER values closer to the camera (z is negative
 * toward the camera). The app's hand model (handModel.ts), the synthetic
 * gallery, the avatar poses and the Learn targets all live in model
 * space: fingers along +y (up), the palm side toward +z (fingers curl
 * toward +z — see flex() in handModel.ts), and for a right hand the thumb
 * side toward -x. A signer faces the camera with the palm toward it, so
 * the mapping is a flip on every axis:
 *   x: the signer's right-hand thumb sits at LARGER image x than the
 *      pinky (thumb toward the body's midline in the raw frame), but at
 *      -x in model space.
 *   y: fingers point up in the image (smaller y), +y in model space.
 *   z: curled fingertips move toward the camera (negative z), but toward
 *      +z in model space.
 * The flips are position-preserving (1 - v) for x/y so landmarks stay in
 * [0, 1] and overlay drawing stays simple; every downstream consumer
 * (normalize, motionVector, palmScale) is translation-invariant, so the
 * flip origin does not affect features. Without this conversion the
 * recognizer can never match a real hand: an upright hand reads as the
 * downward-pointing poses (B -> P, L -> Q) and word signs match nothing.
 */
export function toModelLandmarks(lm: Landmark[]): Landmark[] {
  return lm.map((p) => ({ x: 1 - p.x, y: 1 - p.y, z: -p.z }));
}

interface CategoryLike {
  categoryName: string;
  score: number;
}
interface HandResultLike {
  landmarks?: Array<Array<{ x: number; y: number; z: number }>>;
  handedness?: CategoryLike[][];
  handednesses?: CategoryLike[][];
}
interface FaceResultLike {
  faceBlendshapes?: Array<{ categories: CategoryLike[] }>;
  facialTransformationMatrixes?: Array<{ data: ArrayLike<number> }>;
}

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error';

export class MediaPipeTracker implements Tracker {
  private hands: HandLandmarker | null = null;
  private face: FaceLandmarker | null = null;
  private vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private _faceAvailable = false;
  private raf = 0;
  private video: HTMLVideoElement | null = null;
  private lastVideoTime = -1;
  private frameCount = 0;
  private callbacks = new Set<(h: HandFrame[], f: FaceFrame | null) => void>();
  private _status: TrackerStatus = 'idle';
  private _progress = 0;

  onProgress: ((pct: number) => void) | null = null;

  status(): 'loading' | 'ready' | 'error' {
    if (this._status === 'ready') return 'ready';
    if (this._status === 'error') return 'error';
    return 'loading';
  }

  get loadProgress(): number {
    return this._progress;
  }

  private setProgress(pct: number) {
    this._progress = pct;
    this.onProgress?.(pct);
  }

  /** True once the (optional) face model loaded; face grammar is an
   *  enhancement, never a requirement for hand tracking to run. */
  get faceAvailable(): boolean {
    return this._faceAvailable;
  }

  async start(video: HTMLVideoElement): Promise<void> {
    if (this._status === 'ready' || this._status === 'loading') return;
    this._status = 'loading';
    this.video = video;
    // The hand model is the only hard requirement. If the first vision
    // init fails (flaky wasm/model fetch on a phone), retry the whole
    // init once before giving up.
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.initHands();
        this._status = 'ready';
        this.loop();
        // Face loads afterwards, fail-soft: its failure must never fail
        // start — face features simply stay unavailable.
        void this.loadFace();
        return;
      } catch (err) {
        lastErr = err;
        try {
          this.hands?.close();
        } catch {
          // already closed
        }
        this.hands = null;
      }
    }
    this._status = 'error';
    throw lastErr;
  }

  private async initHands(): Promise<void> {
    this.setProgress(10);
    const vision = await FilesetResolver.forVisionTasks('/wasm');
    this.vision = vision;
    this.setProgress(40);
    const handOptions = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate },
      runningMode: 'VIDEO' as const,
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });
    try {
      this.hands = await HandLandmarker.createFromOptions(vision, handOptions('GPU'));
    } catch {
      this.hands = await HandLandmarker.createFromOptions(vision, handOptions('CPU'));
    }
    this.setProgress(75);
  }

  private async loadFace(): Promise<void> {
    try {
      if (!this.vision) return;
      const faceOptions = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate },
        runningMode: 'VIDEO' as const,
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
      try {
        this.face = await FaceLandmarker.createFromOptions(this.vision, faceOptions('GPU'));
      } catch {
        this.face = await FaceLandmarker.createFromOptions(this.vision, faceOptions('CPU'));
      }
      this._faceAvailable = true;
    } catch {
      // Fail-soft by design: no face grammar, hand tracking unaffected.
      this.face = null;
      this._faceAvailable = false;
    } finally {
      this.setProgress(100);
    }
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const video = this.video;
    if (!video || !this.hands || video.readyState < 2) return;
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;
    const now = performance.now();
    this.frameCount++;

    let handFrames: HandFrame[] = [];
    try {
      const res = this.hands.detectForVideo(video, now) as unknown as HandResultLike;
      const handedness = res.handednesses ?? res.handedness ?? [];
      handFrames = (res.landmarks ?? []).map((lm, i) => ({
        t: now,
        handedness: (handedness[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right') as
          | 'Left'
          | 'Right',
        score: handedness[i]?.[0]?.score ?? 1,
        lm: toModelLandmarks(lm),
      }));
    } catch {
      handFrames = [];
    }

    let faceFrame: FaceFrame | null = null;
    if (this.face && this.frameCount % 2 === 0) {
      try {
        const res = this.face.detectForVideo(video, now) as unknown as FaceResultLike;
        const shapes = res.faceBlendshapes?.[0]?.categories ?? [];
        const brow = browAverage(shapes);
        if (brow !== null) {
          const matrix = res.facialTransformationMatrixes?.[0]?.data;
          faceFrame = {
            t: now,
            brow,
            headPitchDeg: matrix ? headPitchDeg(matrix) : 0,
          };
        }
      } catch {
        faceFrame = null;
      }
    }

    for (const cb of this.callbacks) cb(handFrames, faceFrame);
  };

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.callbacks.clear();
    try {
      this.hands?.close();
      this.face?.close();
    } catch {
      // already closed
    }
    this.hands = null;
    this.face = null;
    this._faceAvailable = false;
    this._status = 'idle';
    this.video = null;
    this.lastVideoTime = -1;
  }

  onFrame(
    cb: (h: HandFrame[], f: FaceFrame | null) => void,
  ): () => void {
    this.callbacks.add(cb);
    return () => this.callbacks.delete(cb);
  }
}

export function createTracker(): MediaPipeTracker {
  return new MediaPipeTracker();
}
