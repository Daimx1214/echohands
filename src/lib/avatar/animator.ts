// Avatar planning + playback — spec 7.6/8.1. planSigns turns any text into
// a sequence of curated signs and fingerspelled words (property-tested:
// every word gets a plan). Playback samples the plan as pure functions of
// time, so the React stage is a thin rAF shell over this file.
import { lerpPose, poseToLandmarks, type HandPoseSpec } from '../vision/handModel';
import type { Landmark } from '../vision/types';
import signsData from '../../data/signs.json';
import { NUMBER_POSES, WORD_MOTIONS, WORD_POSES, type MotionSpec } from './poses';
import { FINGERSPELL_MS, letterPose } from './fingerspell';

export interface PlanItem {
  type: 'sign' | 'spell';
  id: string;
  ms: number;
}

interface SignEntry {
  id: string;
  english: string;
}

// English phrase -> sign id, longest phrases first for greedy matching.
const PHRASES: Array<{ words: string[]; id: string }> = (signsData as SignEntry[])
  .map((s) => ({ words: s.english.toUpperCase().split(' '), id: s.id }))
  .sort((a, b) => b.words.length - a.words.length);

// Spoken English that maps onto a sign with different gloss wording.
const ALIASES = new Map<string, string>([
  ['I', 'me'],
  ["I'M", 'me'],
  ['MY', 'me'],
]);

const STATIC_SIGN_MS = 750;
/** How long each digit of a number is held. */
const NUMBER_MS = 600;

/**
 * Plan one word that matched no sign: fingerspell its letter runs and
 * sign each digit as an ASL number. Digits are NEVER dropped (an earlier
 * version stripped them in tokenisation, so "call 1122" was signed
 * without the number). An apostrophe inside a word (DON'T) is not a
 * letter: it is skipped entirely instead of burning a blank 350 ms
 * fingerspell slot.
 */
function planUnmatchedWord(word: string): PlanItem[] {
  const items: PlanItem[] = [];
  let run = '';
  const flush = () => {
    if (run) items.push({ type: 'spell', id: run, ms: run.length * FINGERSPELL_MS });
    run = '';
  };
  for (const ch of word) {
    if (ch >= '0' && ch <= '9') {
      flush();
      items.push({ type: 'sign', id: `num_${ch}`, ms: NUMBER_MS });
    } else if (ch !== "'") {
      run += ch;
    }
  }
  flush();
  return items;
}

export function planSigns(text: string): PlanItem[] {
  const words = text
    .toUpperCase()
    .replace(/[^A-Z0-9' ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const plan: PlanItem[] = [];
  let i = 0;
  while (i < words.length) {
    const word = words[i]!;
    const alias = ALIASES.get(word);
    if (alias) {
      plan.push({ type: 'sign', id: alias, ms: signDuration(alias) });
      i++;
      continue;
    }
    let matched = false;
    for (const phrase of PHRASES) {
      const n = phrase.words.length;
      if (words.slice(i, i + n).join(' ') === phrase.words.join(' ')) {
        plan.push({ type: 'sign', id: phrase.id, ms: signDuration(phrase.id) });
        i += n;
        matched = true;
        break;
      }
    }
    if (!matched) {
      plan.push(...planUnmatchedWord(word));
      i++;
    }
  }
  return plan;
}

function signDuration(id: string): number {
  return WORD_MOTIONS[id]?.durationMs ?? STATIC_SIGN_MS;
}

export function planDurationMs(plan: PlanItem[], speed = 1): number {
  return plan.reduce((s, item) => s + item.ms, 0) / speed;
}

function motionLandmarksAt(motion: MotionSpec, t: number): Landmark[] {
  const pose = sampleKeyframes(motion.poses, t);
  const wrist = samplePath(motion.wristPath, t);
  return poseToLandmarks(pose).map((p) => ({
    x: p.x + wrist[0],
    y: p.y + wrist[1],
    z: p.z + wrist[2],
  }));
}

function sampleKeyframes(poses: HandPoseSpec[], t: number): HandPoseSpec {
  if (poses.length === 1) return poses[0]!;
  const pos = t * (poses.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(poses.length - 1, lo + 1);
  return lerpPose(poses[lo]!, poses[hi]!, pos - lo);
}

function samplePath(
  path: Array<[number, number, number]>,
  t: number,
): [number, number, number] {
  if (path.length === 1) return path[0]!;
  const pos = t * (path.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(path.length - 1, lo + 1);
  const fr = pos - lo;
  const a = path[lo]!;
  const b = path[hi]!;
  return [
    a[0] + (b[0] - a[0]) * fr,
    a[1] + (b[1] - a[1]) * fr,
    a[2] + (b[2] - a[2]) * fr,
  ];
}

export interface PlanSample {
  lm: Landmark[] | null;
  caption: string;
  done: boolean;
}

/** Pure sampler: what should the avatar show at elapsedMs into the plan? */
export function samplePlan(plan: PlanItem[], elapsedMs: number, speed = 1): PlanSample {
  const t = elapsedMs * speed;
  let acc = 0;
  for (const item of plan) {
    if (t < acc + item.ms) {
      const local = t - acc;
      if (item.type === 'sign') {
        const motion = WORD_MOTIONS[item.id];
        if (motion) {
          return {
            lm: motionLandmarksAt(motion, Math.min(1, local / item.ms)),
            caption: item.id.replace(/_/g, ' '),
            done: false,
          };
        }
        // Number items carry ids like 'num_7'; their poses live in
        // NUMBER_POSES keyed by the digit itself.
        const digit = item.id.startsWith('num_') ? item.id.slice(4) : null;
        const pose = WORD_POSES[item.id] ?? (digit !== null ? NUMBER_POSES[digit] : undefined);
        if (pose) {
          return {
            lm: poseToLandmarks(pose),
            caption: digit !== null ? `Number ${digit}` : item.id.replace(/_/g, ' '),
            done: false,
          };
        }
        return { lm: null, caption: item.id, done: false };
      }
      // spell
      const idx = Math.min(item.id.length - 1, Math.floor(local / FINGERSPELL_MS));
      const letter = item.id[idx] ?? '';
      const pose = letterPose(letter);
      return {
        lm: pose ? poseToLandmarks(pose) : null,
        caption: `${item.id} — ${letter}`,
        done: false,
      };
    }
    acc += item.ms;
  }
  return { lm: null, caption: '', done: true };
}

/**
 * Sampler for the looping single-sign preview (Learn target, Dictionary
 * playback): the plan plays, then a short gap, then it repeats. Inside
 * the gap the sampler must HOLD the plan's final frame — sampling 1 ms
 * before the plan's end yields its last pose and caption. Returning
 * samplePlan's done/null sample there (the old behaviour) made the stage
 * fall back to its idle HELLO pose between every repetition, flashing a
 * wrong sign at the learner.
 */
export function sampleLoopFrame(
  plan: PlanItem[],
  elapsedMs: number,
  speed = 1,
  gapMs = 350,
): PlanSample {
  const total = planDurationMs(plan, speed) + gapMs;
  if (total <= 0) return samplePlan(plan, 0, speed);
  const t = ((elapsedMs % total) + total) % total;
  const s = samplePlan(plan, t, speed);
  if (!s.done) return s;
  return samplePlan(plan, Math.max(0, planDurationMs(plan, speed) - 1), speed);
}

/** The Avatar contract from spec 8.1, driven by rAF in the component. */
export interface Avatar {
  play(plan: PlanItem[], speed: number): Promise<void>;
  stop(): void;
}

export function createAvatarPlayer(
  draw: (sample: PlanSample) => void,
): Avatar {
  let raf = 0;
  let stopped = true;
  return {
    play(plan: PlanItem[], speed: number): Promise<void> {
      return new Promise((resolve) => {
        stopped = false;
        const start = performance.now();
        const tick = () => {
          if (stopped) {
            resolve();
            return;
          }
          const sample = samplePlan(plan, performance.now() - start, speed);
          draw(sample);
          if (sample.done) {
            stopped = true;
            resolve();
            return;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      });
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
    },
  };
}
