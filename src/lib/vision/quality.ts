// Frame quality checks — spec 7.1/7.2 data flow. Two honest signals:
//   - brightness of the region AROUND THE HAND (a dark wall behind a
//     well-lit hand must not read as "low light"), and
//   - hand size from landmark geometry (a tiny hand is too far away to
//     classify reliably).
// Detection itself is binary and needs no score: a hand is detected iff
// MediaPipe returned landmarks. HandFrame.score is MediaPipe's
// HANDEDNESS classification score (how sure it is about the Left/Right
// label) — it is NOT a detection confidence and is never used here or
// anywhere else as a quality/recognition gate.
import { palmScale } from './normalize';
import type { HandFrame, Landmark } from './types';

export type QualityIssue = 'low-light' | 'too-dark' | 'too-far' | null;

export interface QualityResult {
  ok: boolean;
  issue: QualityIssue;
  /** Mean luma 0..255 of the sampled video region, or null if not sampled. */
  brightness: number | null;
}

/** Brightness below this (0..255) is flagged as low light in the UI. */
export const LOW_LIGHT_THRESHOLD = 55;
/**
 * Palm scale (wrist -> middle-MCP distance, in frame-normalised units)
 * below which the hand is too far away for reliable landmarks. A hand at
 * arm's length measures roughly 0.10-0.20; 0.06 is about a metre away.
 */
export const MIN_PALM_SCALE = 0.06;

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
  if (frame && frame.lm.length === 21 && palmScale(frame.lm) < MIN_PALM_SCALE) {
    return { ok: false, issue: 'too-far', brightness };
  }
  return { ok: true, issue: null, brightness };
}

/** A rectangle in video-normalised coordinates (image space). */
export interface BrightnessRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The hand's bounding box in IMAGE space, padded by 30%, clamped to the
 * frame — the region brightness should be sampled over. HandFrame
 * landmarks live in model space (x = 1 - image x, y = 1 - image y), so
 * each point is flipped back before the box is measured.
 */
export function handBrightnessRegion(lm: Landmark[]): BrightnessRegion | null {
  if (lm.length === 0) return null;
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of lm) {
    const ix = 1 - p.x;
    const iy = 1 - p.y;
    if (ix < minX) minX = ix;
    if (iy < minY) minY = iy;
    if (ix > maxX) maxX = ix;
    if (iy > maxY) maxY = iy;
  }
  const padX = (maxX - minX) * 0.3;
  const padY = (maxY - minY) * 0.3;
  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  return {
    x,
    y,
    w: Math.min(1, maxX + padX) - x,
    h: Math.min(1, maxY + padY) - y,
  };
}

/**
 * Sample mean brightness from a video element via a tiny offscreen canvas.
 * When a region is given (the hand's bounding box), only that part of the
 * frame is sampled; otherwise the whole frame is used. Returns null when
 * sampling is impossible (no 2D context etc.).
 */
export function sampleBrightness(
  video: HTMLVideoElement,
  scratch: HTMLCanvasElement,
  region?: BrightnessRegion | null,
): number | null {
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0) return null;
  const w = 32;
  const h = 24;
  scratch.width = w;
  scratch.height = h;
  try {
    if (region && region.w > 0 && region.h > 0) {
      ctx.drawImage(
        video,
        region.x * video.videoWidth,
        region.y * video.videoHeight,
        region.w * video.videoWidth,
        region.h * video.videoHeight,
        0,
        0,
        w,
        h,
      );
    } else {
      ctx.drawImage(video, 0, 0, w, h);
    }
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
