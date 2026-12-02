// Object-cover geometry for the camera stage (FIX PASS 7, 2026-12-02).
//
// The <video> fills its stage box with object-cover: the stream is scaled
// uniformly until both box dimensions are covered, and the overflow on
// the longer axis is cropped symmetrically. The skeleton overlay must be
// drawn through the SAME mapping or it drifts off the hand whenever the
// stream aspect and the box aspect differ (e.g. a 640x480 stream in the
// desktop 16:9 stage: only the middle ~75% of the frame is visible
// vertically, so an uncompensated landmark at y = 0.20 is drawn at 20%
// of the stage height while the hand actually appears at ~10%).
//
// Landmarks that fall in a cropped band map outside [0, 1] on that axis;
// the canvas clips them naturally. They must NOT be clamped onto the
// edge — the hand is genuinely not visible there.

export interface CoverTransform {
  /** Uniform scale from stream pixels to box pixels. */
  scale: number;
  /** Box pixels cropped away on EACH horizontal side (0 when width fits exactly). */
  cropX: number;
  /** Box pixels cropped away on EACH vertical side (0 when height fits exactly). */
  cropY: number;
}

/**
 * The object-cover transform of a streamW x streamH stream inside a
 * boxW x boxH box. Degenerate sizes (a stream or box not laid out yet)
 * yield the identity transform so callers never see NaN.
 */
export function coverTransform(
  streamW: number,
  streamH: number,
  boxW: number,
  boxH: number,
): CoverTransform {
  if (streamW <= 0 || streamH <= 0 || boxW <= 0 || boxH <= 0) {
    return { scale: 1, cropX: 0, cropY: 0 };
  }
  const scale = Math.max(boxW / streamW, boxH / streamH);
  return {
    scale,
    cropX: (streamW * scale - boxW) / 2,
    cropY: (streamH * scale - boxH) / 2,
  };
}

/**
 * Map a normalized stream point (x, y in [0, 1] image space) to
 * normalized box coordinates through the cover transform. Results may
 * fall outside [0, 1] on a cropped axis — that is the correct answer.
 */
export function coverPoint(
  t: CoverTransform,
  streamW: number,
  streamH: number,
  boxW: number,
  boxH: number,
  x: number,
  y: number,
): { bx: number; by: number } {
  return {
    bx: (x * streamW * t.scale - t.cropX) / boxW,
    by: (y * streamH * t.scale - t.cropY) / boxH,
  };
}

/**
 * Map a model-space landmark to normalized box coordinates, composing
 * the two flips the stage relies on:
 *
 *  1. Model space -> image space. HandFrame landmarks are model space
 *     (the tracker converts MediaPipe output: x = 1 - image x,
 *     y = 1 - image y), so the image-space point is (1 - x, 1 - y).
 *     Drawing that point on the canvas — which carries the same CSS
 *     mirror (-scale-x-100) as the video — lands the skeleton exactly
 *     on the visible hand (established in FIX PASS 1).
 *  2. Image space -> box space through the object-cover transform
 *     above, so the crop the video applies is applied to the skeleton
 *     too.
 */
export function modelPointToBox(
  x: number,
  y: number,
  streamW: number,
  streamH: number,
  boxW: number,
  boxH: number,
): { bx: number; by: number } {
  const t = coverTransform(streamW, streamH, boxW, boxH);
  return coverPoint(t, streamW, streamH, boxW, boxH, 1 - x, 1 - y);
}
