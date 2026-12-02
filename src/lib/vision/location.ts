// Face-relative hand location — the feature the handshape-only
// pipeline structurally lacked. Signs like MOTHER (thumb at the chin)
// and FATHER (thumb at the forehead) share a handshape and differ ONLY
// in where the hand sits relative to the face; the 68-dim normalized
// vector is wrist-origin, so it cannot tell them apart at all.
//
// The feature: the signing hand's wrist position relative to the nose,
// in face-height units (forehead->chin distance = 1), x mirrored for
// left hands exactly as normalize() mirrors — so a left hand at the
// chin and a right hand at the chin produce the same feature. It is
// appended to the static vector ONLY on the word-classifier path
// (letters, custom signs, Teach and Learn's location-free comparisons
// keep the plain 68-dim vector): word gallery samples carry their
// measured per-gloss location (src/data/word-means.json locMean, from
// real WLASL signers), and a query carries the live measurement when
// a face is in frame. A missing face yields a zero block, which
// contributes nothing to a cosine dot product — classification
// degrades to exactly the handshape-only behaviour, never breaks.
//
// LOCATION_WEIGHT scales the two appended dims against the 68-dim
// handshape block. Measured on held-out WLASL instances
// (scripts/realdata-words/, derive even / test odd): weight 1 lifts
// static frame top-1 34.6% -> 37.8% and gated-correct 28.2% -> 32.5%
// at flat gated-wrong (40.3% -> 40.4%), with the MOTHER<->FATHER
// confusions roughly halved (MOTHER read as FATHER 54 -> 26 frames,
// FATHER as MOTHER 40 -> 16). Weight 0.5 helps less; 2 and 3 raise
// gated-wrong and were rejected. See README.md.
import { FEATURE_LENGTH } from './normalize';
import type { Landmark } from './types';

/** MediaPipe face-mesh indices: nose tip, forehead top, chin. */
export const FACE_NOSE = 1;
export const FACE_FOREHEAD = 10;
export const FACE_CHIN = 152;

export const LOCATION_DIMS = 2;
/** Static vector length on the word path (68 handshape + 2 location). */
export const WORD_FEATURE_LENGTH = FEATURE_LENGTH + LOCATION_DIMS;

/** Weight of the location block in the word feature vector. */
export const LOCATION_WEIGHT = 1;

/** Wrist location from explicit reference points (all in the same
 *  space as handLm — model space in production, adapted dataset space
 *  in the derivation/harness): [dx, dy] from the nose in face-height
 *  units, x mirrored by handedness. Null when the face reference is
 *  degenerate (zero face height). */
export function handLocationFromPoints(
  handLm: Landmark[],
  handedness: 'Left' | 'Right',
  nose: Landmark,
  forehead: Landmark,
  chin: Landmark,
): [number, number] | null {
  const wrist = handLm[0];
  if (!wrist) return null;
  const scale = Math.hypot(
    forehead.x - chin.x,
    forehead.y - chin.y,
    forehead.z - chin.z,
  );
  if (!(scale > 1e-6)) return null;
  const mirror = handedness === 'Left' ? -1 : 1;
  return [
    ((wrist.x - nose.x) * mirror) / scale,
    (wrist.y - nose.y) / scale,
  ];
}

/** Wrist location relative to a full face-landmark set (production:
 *  the FaceLandmarker's 468/478 points, converted to model space by
 *  the tracker). Null when no usable face is present. */
export function handLocation(
  handLm: Landmark[],
  handedness: 'Left' | 'Right',
  faceLm: Landmark[] | null | undefined,
): [number, number] | null {
  if (!faceLm || faceLm.length <= FACE_CHIN) return null;
  const nose = faceLm[FACE_NOSE];
  const forehead = faceLm[FACE_FOREHEAD];
  const chin = faceLm[FACE_CHIN];
  if (!nose || !forehead || !chin) return null;
  return handLocationFromPoints(handLm, handedness, nose, forehead, chin);
}

/** Append the location block to a 68-dim static vector. loc null ->
 *  zero block (neutral: contributes nothing to cosine dot products). */
export function withLocation(
  vec: Float32Array,
  loc: readonly [number, number] | null,
  weight: number = LOCATION_WEIGHT,
): Float32Array {
  const out = new Float32Array(WORD_FEATURE_LENGTH);
  out.set(vec.subarray(0, FEATURE_LENGTH));
  if (loc) {
    out[FEATURE_LENGTH] = loc[0] * weight;
    out[FEATURE_LENGTH + 1] = loc[1] * weight;
  }
  return out;
}
