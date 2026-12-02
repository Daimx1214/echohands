// Shared contracts — spec section 8.1, copied exactly.
export type Landmark = { x: number; y: number; z: number };

export type HandFrame = {
  t: number;
  handedness: 'Left' | 'Right';
  /** MediaPipe's HANDEDNESS classification score: how sure the model is
   *  about the Left/Right label above. It is NOT a detection confidence —
   *  a hand is detected iff landmarks exist. Never gate recognition or
   *  quality on this value (an earlier version dropped visible hands at
   *  score < 0.6, discarding perfectly good frames). */
  score: number;
  lm: Landmark[]; // 21 landmarks, MediaPipe ordering, converted to model
  // space by the tracker (see toModelLandmarks in tracker.ts)
};

export type FaceFrame = {
  t: number;
  brow: number;
  headPitchDeg: number;
  /** Full face landmarks (MediaPipe ordering), converted to model
   *  space by the tracker like hand landmarks. Present when the face
   *  model returned them; consumed by the face-relative hand-location
   *  feature (lib/vision/location.ts) for word-sign classification. */
  lm?: Landmark[];
};

export type Prediction = {
  label: string;
  confidence: number;
  margin: number;
  kind: 'letter' | 'word' | 'custom';
  /** Best-match cosine similarity of the winning label (static kNN
   *  only; absent for motion predictions). Unlike `confidence` — a
   *  vote share, which a tiny gallery saturates at 1.00 — similarity
   *  measures closeness to the winning class itself, so it can be
   *  compared fairly ACROSS galleries of different sizes (see
   *  outranks() in static-knn.ts). */
  similarity?: number;
};

export interface Classifier {
  predict(x: Float32Array): Prediction | null;
}

export interface MotionClassifier {
  predict(seq: Float32Array[]): Prediction | null;
}

export interface Gallery {
  /** Resolves true when the samples were persisted, false when they
   *  only live in memory (storage blocked/full) — callers must not
   *  announce a save on false. */
  add(label: string, samples: Float32Array[]): Promise<boolean>;
  remove(label: string): Promise<void>;
  list(): { label: string; count: number }[];
}

// vision/tracker.ts contract (spec 8.1)
export interface Tracker {
  start(video: HTMLVideoElement): Promise<void>;
  stop(): void;
  onFrame(cb: (h: HandFrame[], f: FaceFrame | null) => void): () => void;
  status(): 'idle' | 'loading' | 'ready' | 'error';
}

/** MediaPipe hand connections (bone pairs) used for the skeleton overlay. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
