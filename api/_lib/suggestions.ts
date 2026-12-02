// Prediction-bar suggestions, rule-based fallback — spec 8.3: the phrasebook
// filtered by context role and by the tokens signed so far.
//
// API-SIDE COPY of src/lib/language/suggestions.ts (the canonical version
// the frontend uses). This copy exists so the serverless functions are
// self-contained under api/: the deployed functions died at module load
// (500 FUNCTION_INVOCATION_FAILED on every request) because the import
// chain out of api/ used extensionless specifiers and a bare JSON import,
// both of which native Node ESM refuses. Keep the logic in sync with the
// src version; the only intended differences are this header and the data
// import below (the data lives in ./phrasebook-data.ts, an embedded .ts
// module, for the same reason).
import { PHRASES, type PhraseEntry } from './phrasebook-data.js';

export type { PhraseEntry };

function norm(token: string): string {
  return token.toUpperCase().replace(/_/g, ' ');
}

export function ruleSuggestions(
  partialTokens: string[],
  role: string,
  limit = 4,
): string[] {
  const partial = partialTokens.map(norm);
  const out: string[] = [];
  for (const entry of PHRASES) {
    if (entry.role !== 'any' && entry.role !== role) continue;
    const after = entry.after.map(norm);
    if (after.length > partial.length) continue;
    // Suffix match: the entry fires when its `after` sequence is how the
    // current signing ENDS, not only when it is the whole conversation
    // from token 0. (Prefix-only matching left the bar empty whenever
    // anything — a greeting, a name — came before the phrase.)
    const start = partial.length - after.length;
    const matches = after.every((t, i) => partial[start + i] === t);
    if (matches && !out.includes(entry.text)) out.push(entry.text);
    if (out.length >= limit) break;
  }
  return out;
}
