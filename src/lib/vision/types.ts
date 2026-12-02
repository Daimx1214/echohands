// Shared contracts — spec section 8.1, copied exactly.
export type Landmark = { x: number; y: number; z: number };

export type HandFrame = {
  t: number;
  handedness: 'Left' | 'Right';
  score: number;
  lm: Landmark[]; // 21 landmarks, MediaPipe ordering, converted to model
  // space by the tracker (see toModelLandmarks in tracker.ts)
};

export type FaceFrame = { t: number; brow: number; headPitchDeg: number };

export type Prediction = {
  label: string;
  confidence: number;
  margin: number;
  kind: 'letter' | 'word' | 'custom';
};

export interface Classifier {
  predict(x: Float32Array): Prediction | null;
}

export interface MotionClassifier {
  predict(seq: Float32Array[]): Prediction | null;
}

export interface Gallery {
  add(label: string, samples: Float32Array[]): Promise<void>;
  remove(label: string): Promise<void>;
  list(): { label: string; count: number }[];
}

// vision/tracker.ts contract (spec 8.1)
export interface Tracker {
  start(video: HTMLVideoElement): Promise<void>;
  stop(): void;
  onFrame(cb: (h: HandFrame[], f: FaceFrame | null) => void): () => void;
  status(): 'loading' | 'ready' | 'error';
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
