// Sign-dictionary tools — spec 8.4. Pure functions over the shared data
// files (src/data/signs.json + alphabet.json are the single source of truth
// for the web app AND this server). Input validation with zod.
import { z } from 'zod';

export interface SignEntry {
  id: string;
  gloss: string;
  category: string;
  english: string;
  kind: string;
  description: string;
  animation: string | null;
  samplesRequired: number;
}

export interface AlphabetEntry {
  letter: string;
  handshape: string;
}

export const CATEGORIES = ['greetings', 'medical', 'family', 'needs', 'emergency'] as const;

export const lookupSignInput = z.object({
  word: z.string().min(1).max(32),
});
export const listSignsInput = z.object({
  category: z.enum(CATEGORIES).optional(),
});
export const fingerspellInput = z.object({
  text: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z ]+$/, 'text must be A-Z letters and spaces'),
});

export interface LookupResult {
  found: boolean;
  id?: string;
  gloss?: string;
  category?: string;
  description?: string;
  hasAnimation?: boolean;
  fingerspell: string[];
}

export function lookupSign(signs: SignEntry[], word: string): LookupResult {
  const q = word.trim().toLowerCase();
  const hit = signs.find(
    (s) => s.english === q || s.id === q.replace(/ /g, '_') || s.gloss.toLowerCase() === q,
  );
  if (!hit) {
    // Unknown word is not an error: the caller can fingerspell it (spec 8.4).
    return { found: false, fingerspell: fingerspellLetters(word) };
  }
  return {
    found: true,
    id: hit.id,
    gloss: hit.gloss,
    category: hit.category,
    description: hit.description,
    hasAnimation: hit.animation !== null,
    fingerspell: fingerspellLetters(hit.english),
  };
}

export function listSigns(
  signs: SignEntry[],
  category?: string,
): { count: number; signs: Array<{ id: string; gloss: string; category: string }> } {
  const filtered = category ? signs.filter((s) => s.category === category) : signs;
  return {
    count: filtered.length,
    signs: filtered.map((s) => ({ id: s.id, gloss: s.gloss, category: s.category })),
  };
}

export function fingerspellLetters(text: string): string[] {
  return text
    .toUpperCase()
    .split('')
    .filter((c) => c === ' ' || /^[A-Z]$/.test(c))
    .map((c) => (c === ' ' ? ' ' : c));
}

export function fingerspell(
  alphabet: AlphabetEntry[],
  text: string,
): { letters: string[]; steps: Array<{ letter: string; handshape: string }> } {
  const shapes = new Map(alphabet.map((a) => [a.letter, a.handshape]));
  const letters = fingerspellLetters(text).filter((c) => c !== ' ');
  return {
    letters,
    steps: letters.map((letter) => ({
      letter,
      handshape: shapes.get(letter) ?? 'Unknown handshape',
    })),
  };
}
