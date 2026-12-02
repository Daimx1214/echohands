// POST /api/sentence — spec 8.2.
// validate (zod) -> rate-limit -> LLM (5 s) -> fidelity check -> rules.
// ANY LLM failure degrades to the rules sentence with 200 — never a 502:
// the configured model is a free tier that is often slow or rate-limited,
// and the user is waiting on Send with a correct rules answer in hand.
import {
  buildSentence,
  sentencePreservesTokens,
} from './_lib/sentence-rules.js';
import { bodySize, clientIp, parseBody, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { checkRateLimit } from './_lib/ratelimit.js';
import { sentenceRequestSchema, wireToGloss } from './_lib/validate.js';
import { SENTENCE_SYSTEM_PROMPT, callLlm, llmConfigured, parseLlmJson } from './_lib/prompt.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const started = Date.now();
  if (req.method !== 'POST') {
    res.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'POST only' } });
    return;
  }
  if (bodySize(req) > 4096) {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'body must be <= 4 KB' } });
    return;
  }
  const parsed = sentenceRequestSchema.safeParse(parseBody(req));
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message: parsed.error.issues[0]?.message ?? 'invalid request body',
      },
    });
    return;
  }
  const limit = await checkRateLimit(clientIp(req));
  if (limit.limited) {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', retryAfterSec: limit.retryAfterSec },
    });
    return;
  }

  const tokens = parsed.data.tokens.map(wireToGloss);
  const question = parsed.data.isQuestion;
  const rulesResult = () => ({
    sentence: buildSentence(tokens, { question }),
    source: 'rules' as const,
    latencyMs: Date.now() - started,
  });

  if (!llmConfigured()) {
    res.status(200).json(rulesResult());
    return;
  }
  const content = await callLlm(
    SENTENCE_SYSTEM_PROMPT,
    JSON.stringify({
      tokens,
      isQuestion: question,
      context: parsed.data.context,
    }),
  );
  if (content !== null) {
    const json = parseLlmJson(content);
    const sentence = json && typeof json['sentence'] === 'string' ? (json['sentence'] as string) : null;
    // Fidelity check (spec 7.5/8.2): every content token's lemma must survive,
    // <= 200 chars, no new facts we can detect. Fail -> rules sentence.
    if (sentence && sentence.length <= 200 && sentencePreservesTokens(sentence, tokens)) {
      res.status(200).json({ sentence, source: 'llm', latencyMs: Date.now() - started });
      return;
    }
  }
  // LLM unreachable/timed out (null), unparseable, or fidelity-failed:
  // fall back to the rules sentence — an upstream LLM problem is never
  // surfaced to the client as an error.
  res.status(200).json(rulesResult());
}
