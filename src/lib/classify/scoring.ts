// Learn-mode scoring — spec 5.3: an overall 0-100 score plus a per-finger
// breakdown, so the learner hears WHICH finger is wrong and how to fix it,
// not just "wrong". Compares normalized feature vectors finger by finger.
import { cosineSimilarity } from './static-knn';

export interface FingerScore {
  finger: 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Pinky';
  score: number; // 0..100
  hint: string | null;
}

export interface SignScore {
  overall: number; // 0..100
  fingers: FingerScore[];
  passed: boolean; // spec: pass = score >= 80
}

// Landmark index ranges per finger (MediaPipe ordering).
const FINGER_LANDMARKS: Array<{ name: FingerScore['finger']; from: number; to: number; tipDistIdx: number }> = [
  { name: 'Thumb', from: 1, to: 4, tipDistIdx: 63 },
  { name: 'Index', from: 5, to: 8, tipDistIdx: 64 },
  { name: 'Middle', from: 9, to: 12, tipDistIdx: 65 },
  { name: 'Ring', from: 13, to: 16, tipDistIdx: 66 },
  { name: 'Pinky', from: 17, to: 20, tipDistIdx: 67 },
];

function fingerVector(v: Float32Array, from: number, to: number): Float32Array {
  const coords: number[] = [0, 0, 0]; // include wrist so position counts
  for (let i = from; i <= to; i++) {
    coords.push(v[i * 3]!, v[i * 3 + 1]!, v[i * 3 + 2]!);
  }
  return new Float32Array(coords);
}

export function scoreSign(target: Float32Array, actual: Float32Array): SignScore {
  const overallSim = cosineSimilarity(target, actual);
  const overall = Math.round(Math.max(0, Math.min(1, overallSim)) * 100);
  const fingers: FingerScore[] = FINGER_LANDMARKS.map((fg) => {
    const sim = cosineSimilarity(
      fingerVector(target, fg.from, fg.to),
      fingerVector(actual, fg.from, fg.to),
    );
    const score = Math.round(Math.max(0, Math.min(1, sim)) * 100);
    let hint: string | null = null;
    if (score < 90) {
      const targetDist = target[fg.tipDistIdx]!;
      const actualDist = actual[fg.tipDistIdx]!;
      // Fingertip far from the wrist = straighter finger than the target.
      hint =
        actualDist > targetDist + 0.08
          ? `Curl your ${fg.name.toLowerCase()} finger more`
          : actualDist < targetDist - 0.08
            ? `Straighten your ${fg.name.toLowerCase()} finger`
            : `Move your ${fg.name.toLowerCase()} finger closer to the target position`;
    }
    return { finger: fg.name, score, hint };
  });
  return { overall, fingers, passed: overall >= 80 };
}
