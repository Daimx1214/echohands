// LLM client — spec 8.2/8.3 client side. Only gloss tokens/text ever leave
// the device (never video). Timeout 6 s (the server allows the LLM itself
// 5 s — see api/_lib/prompt.ts); any failure, offline state, or a
// fidelity-check failure silently falls back to the rule-based builders.
import { buildSentence, sentencePreservesTokens } from './sentence-rules';
import { ruleSuggestions } from './suggestions';

export interface ChatContext {
  role: 'general' | 'doctor' | 'pharmacy' | 'school';
  history: Array<{ from: 'sign' | 'speech'; text: string }>;
}

export interface SentenceResult {
  sentence: string;
  source: 'llm' | 'rules';
}

const TIMEOUT_MS = 6000;

async function postJson(path: string, body: unknown): Promise<unknown | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSentence(
  tokens: string[],
  opts: { question: boolean; smartSentences: boolean; context: ChatContext },
): Promise<SentenceResult> {
  const fallback = (): SentenceResult => ({
    sentence: buildSentence(tokens, { question: opts.question }),
    source: 'rules',
  });
  if (!opts.smartSentences || tokens.length === 0) return fallback();

  const data = await postJson('/api/sentence', {
    // Wire format uses underscores (THANK_YOU); the API converts back.
    tokens: tokens.map((t) => t.replace(/ /g, '_')),
    isQuestion: opts.question,
    context: opts.context,
    locale: 'en',
  });
  if (
    data &&
    typeof data === 'object' &&
    'sentence' in data &&
    typeof (data as { sentence: unknown }).sentence === 'string'
  ) {
    const sentence = (data as { sentence: string }).sentence;
    // Fidelity check (spec 7.5): the LLM may never drop a signed token.
    if (sentence.length <= 200 && sentencePreservesTokens(sentence, tokens)) {
      return { sentence, source: 'llm' };
    }
  }
  return fallback();
}

export async function fetchSuggestions(
  partialTokens: string[],
  context: ChatContext,
  smartSentences: boolean,
): Promise<string[]> {
  const fallback = () => ruleSuggestions(partialTokens, context.role);
  if (!smartSentences) return fallback();
  const data = await postJson('/api/suggest', {
    partial: partialTokens.map((t) => t.replace(/ /g, '_')),
    context,
  });
  if (
    data &&
    typeof data === 'object' &&
    'suggestions' in data &&
    Array.isArray((data as { suggestions: unknown }).suggestions)
  ) {
    const list = (data as { suggestions: unknown[] }).suggestions.filter(
      (s): s is string => typeof s === 'string',
    );
    if (list.length > 0) return list.slice(0, 4);
  }
  return fallback();
}
