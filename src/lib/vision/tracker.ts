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
  faceLandmarks?: Array<Array<{ x: number; y: number; z: number }>>;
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
  /** Lifecycle generation: bumped by stop() and by every new start().
   *  Async continuations (hand init, face load) capture the generation
   *  they belong to; if it no longer matches when they resume, they were
   *  superseded and must close whatever they created instead of
   *  resurrecting a stopped tracker. */
  private generation = 0;
  /** The in-flight start() load, so a caller that arrives while status
   *  is 'loading' awaits the load's REAL outcome instead of being told
   *  "started" before anyone knows whether the models loaded. */
  private loadPromise: Promise<void> | null = null;

  onProgress: ((pct: number) => void) | null = null;
  /** Fired when face-model availability changes, so the UI can gate
   *  face-dependent features (question-face calibration) honestly
   *  instead of letting them fail silently downstream. */
  onFaceAvailable: ((available: boolean) => void) | null = null;

  status(): TrackerStatus {
    // Report the internal status truthfully — this used to map 'idle'
    // to 'loading', so a never-started (or stopped) tracker claimed to
    // be loading. No production consumer calls status() (the hook keeps
    // its own CameraStatus); only tests read it, and none depended on
    // the lie.
    return this._status;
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
    if (this._status === 'ready') return;
    if (this._status === 'loading' && this.loadPromise) {
      // A load is already in flight: share its real outcome (resolve only
      // on genuine success, reject on genuine failure) rather than
      // reporting success for a load that may still fail.
      return this.loadPromise;
    }
    const gen = ++this.generation;
    this._status = 'loading';
    this.video = video;
    const p = this.doStart(gen);
    this.loadPromise = p;
    try {
      await p;
    } finally {
      if (this.loadPromise === p) this.loadPromise = null;
    }
  }

  private async doStart(gen: number): Promise<void> {
    // The hand model is the only hard requirement. If the first vision
    // init fails (flaky wasm/model fetch on a phone), retry the whole
    // init once before giving up.
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      let hands: HandLandmarker;
      try {
        hands = await this.initHands();
      } catch (err) {
        if (gen !== this.generation) throw err; // superseded — don't retry
        lastErr = err;
        continue;
      }
      if (gen !== this.generation) {
        // stop() (or a newer start) superseded this load while the model
        // was being created: close the landmarker we just made instead
        // of resurrecting a stopped tracker with it.
        try {
          hands.close();
        } catch {
          // already closed
        }
        throw new Error('Tracker start was superseded by stop()');
      }
      this.hands = hands;
      this._status = 'ready';
      // Tracking is usable the moment the HAND model is ready — progress
      // is 100 here; the face model (loading next) is only a bonus.
      this.setProgress(100);
      this.loop();
      // Face loads afterwards, fail-soft: its failure must never fail
      // start — face features simply stay unavailable.
      void this.loadFace(gen);
      return;
    }
    this._status = 'error';
    throw lastErr;
  }

  /** Creates the hand landmarker and RETURNS it without assigning it, so
   *  the caller can check the lifecycle generation before adopting it. */
  private async initHands(): Promise<HandLandmarker> {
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
    let hands: HandLandmarker;
    try {
      hands = await HandLandmarker.createFromOptions(vision, handOptions('GPU'));
    } catch {
      hands = await HandLandmarker.createFromOptions(vision, handOptions('CPU'));
    }
    this.setProgress(75);
    return hands;
  }

  private async loadFace(gen: number): Promise<void> {
    try {
      if (!this.vision) return;
      const faceOptions = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate },
        runningMode: 'VIDEO' as const,
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
      let face: FaceLandmarker;
      try {
        face = await FaceLandmarker.createFromOptions(this.vision, faceOptions('GPU'));
      } catch {
        if (gen !== this.generation) return; // stopped meanwhile — don't retry on CPU
        face = await FaceLandmarker.createFromOptions(this.vision, faceOptions('CPU'));
      }
      if (gen !== this.generation) {
        // stop() ran while the face model was being created: close the
        // landmarker we just made — assigning it now would leak it (stop
        // already nulled this.face) and flip faceAvailable on a stopped
        // tracker.
        try {
          face.close();
        } catch {
          // already closed
        }
        return;
      }
      this.face = face;
      this._faceAvailable = true;
      this.onFaceAvailable?.(true);
    } catch {
      // Fail-soft by design: no face grammar, hand tracking unaffected.
      if (gen === this.generation) {
        this.face = null;
        this._faceAvailable = false;
        this.onFaceAvailable?.(false);
      }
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
        // MediaPipe's handedness classification score (confidence in the
        // Left/Right label) — NOT a detection confidence; see HandFrame.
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
          const faceLm = res.faceLandmarks?.[0];
          faceFrame = {
            t: now,
            brow,
            headPitchDeg: matrix ? headPitchDeg(matrix) : 0,
            // Same model-space conversion as hands, so the
            // face-relative location feature compares like with like.
            ...(faceLm ? { lm: toModelLandmarks(faceLm) } : {}),
          };
        }
      } catch {
        faceFrame = null;
      }
    }

    for (const cb of this.callbacks) cb(handFrames, faceFrame);
  };

  stop(): void {
    // Invalidate every in-flight async continuation (hand init, face
    // load): when they resume they will see a stale generation and close
    // whatever they created instead of adopting it.
    this.generation++;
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
    this.onFaceAvailable?.(false);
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
