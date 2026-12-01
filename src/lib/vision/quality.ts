// Frame quality gate — spec 7.1/7.2 data flow: brightness, handedness and
// detection confidence are checked before anything is classified.
import type { HandFrame } from './types';

export type QualityIssue = 'low-light' | 'too-dark' | 'low-confidence' | null;

export interface QualityResult {
  ok: boolean;
  issue: QualityIssue;
  /** Mean luma 0..255 of the sampled video region, or null if not sampled. */
  brightness: number | null;
}

/** Brightness below this (0..255) is flagged as low light in the UI. */
export const LOW_LIGHT_THRESHOLD = 55;
/** Detection confidence below this is not classified at all. */
export const MIN_HAND_SCORE = 0.6;

export function assessQuality(
  frame: HandFrame | null,
  brightness: number | null,
): QualityResult {
  if (brightness !== null && brightness < 28) {
    return { ok: false, issue: 'too-dark', brightness };
  }
  if (brightness !== null && brightness < LOW_LIGHT_THRESHOLD) {
    return { ok: false, issue: 'low-light', brightness };
  }
  if (frame && frame.score < MIN_HAND_SCORE) {
    return { ok: false, issue: 'low-confidence', brightness };
  }
  return { ok: true, issue: null, brightness };
}

/**
 * Sample mean brightness from a video element via a tiny offscreen canvas.
 * Returns null when sampling is impossible (no 2D context etc.).
 */
export function sampleBrightness(
  video: HTMLVideoElement,
  scratch: HTMLCanvasElement,
): number | null {
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0) return null;
  const w = 32;
  const h = 24;
  scratch.width = w;
  scratch.height = h;
  try {
    ctx.drawImage(video, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      sum += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
      count++;
    }
    return count > 0 ? sum / count : null;
  } catch {
    return null;
  }
}
