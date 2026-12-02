// POST /api/suggest — spec 8.3. Same error shapes as /api/sentence;
// rules fallback filters the phrasebook by role and signed prefix.
import { ruleSuggestions } from './_lib/suggestions.js';
import { bodySize, clientIp, parseBody, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { checkRateLimit } from './_lib/ratelimit.js';
import { suggestRequestSchema, wireToGloss } from './_lib/validate.js';
import { SUGGEST_SYSTEM_PROMPT, callLlm, llmConfigured, parseLlmJson } from './_lib/prompt.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'POST only' } });
    return;
  }
  if (bodySize(req) > 4096) {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'body must be <= 4 KB' } });
    return;
  }
  const parsed = suggestRequestSchema.safeParse(parseBody(req));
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

  const partial = parsed.data.partial.map(wireToGloss);
  const role = parsed.data.context.role;
  const rulesResult = () => ({
    suggestions: ruleSuggestions(partial, role),
    source: 'rules' as const,
  });

  if (!llmConfigured()) {
    res.status(200).json(rulesResult());
    return;
  }
  const content = await callLlm(
    SUGGEST_SYSTEM_PROMPT,
    JSON.stringify({ partial, context: parsed.data.context }),
  );
  if (content !== null) {
    const json = parseLlmJson(content);
    const raw = json && Array.isArray(json['suggestions']) ? (json['suggestions'] as unknown[]) : null;
    const suggestions = raw
      ? raw.filter((s): s is string => typeof s === 'string' && s.length <= 120).slice(0, 4)
      : [];
    if (suggestions.length > 0) {
      res.status(200).json({ suggestions, source: 'llm' });
      return;
    }
  }
  // LLM unreachable/timed out (null) or unusable reply: fall back to the
  // rules suggestions — an upstream LLM problem is never a client error.
  res.status(200).json(rulesResult());
}
