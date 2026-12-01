// Fingerspelling — spec 7.6: letter poses A-Z, 350 ms per letter.
import type { HandPoseSpec } from '../vision/handModel';
import { LETTER_POSES } from './poses';

export const FINGERSPELL_MS = 350;

export function letterPose(letter: string): HandPoseSpec | undefined {
  return LETTER_POSES[letter.toUpperCase()];
}

export function fingerspellWord(
  word: string,
): Array<{ letter: string; pose: HandPoseSpec }> {
  const out: Array<{ letter: string; pose: HandPoseSpec }> = [];
  for (const ch of word.toUpperCase()) {
    const pose = LETTER_POSES[ch];
    if (pose) out.push({ letter: ch, pose });
  }
  return out;
}

export function isSpellingLetter(ch: string): boolean {
  return /^[A-Z]$/.test(ch.toUpperCase());
}
