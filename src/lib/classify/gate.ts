// Decision gate — spec 7.3: a prediction becomes a token only when it is
// both confident AND clearly ahead of the runner-up. An 'unsure' result is
// better than a wrong sign, so anything else returns null.
import type { Prediction } from '../vision/types';

export function gate(
  p: Prediction | null,
  minConf = 0.8,
  minMargin = 0.2,
): Prediction | null {
  if (!p) return null;
  if (p.confidence < minConf) return null;
  if (p.margin < minMargin) return null;
  return p;
}
