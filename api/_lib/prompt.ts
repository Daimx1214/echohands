// LLM access for the API routes — spec 8.2. The key lives ONLY in server
// env (Vercel): LLM_API_KEY, LLM_MODEL, optional LLM_API_BASE for any
// OpenAI-compatible endpoint. No key -> callers use the rules fallback.
declare const process: { env: Record<string, string | undefined> };

export const SENTENCE_SYSTEM_PROMPT =
  'Convert sign-language gloss tokens into ONE short natural English sentence. ' +
  "Keep every token's meaning. Do not add facts. If isQuestion is true end with " +
  'a question mark. Return only JSON: {"sentence": string}.';

export const SUGGEST_SYSTEM_PROMPT =
  'A deaf user is signing gloss tokens and may tap a suggested next phrase. ' +
  'Given the partial tokens and context, return up to 4 short natural English ' +
  'phrases they are likely to mean. Return only JSON: {"suggestions": string[]}.';

export function llmConfigured(): boolean {
  return Boolean(process.env['LLM_API_KEY']);
}

/**
 * One chat completion with a hard 5 s timeout. Returns the message content
 * or null on any failure (callers always fall back to the rules result).
 * Timeout budget: the browser client waits up to 6 s (llm-client.ts), so
 * the server gives the LLM 5 s — enough headroom for a slow free-tier
 * model while keeping the total wait on Send under ~6 s.
 */
export async function callLlm(
  system: string,
  user: string,
): Promise<string | null> {
  const key = process.env['LLM_API_KEY'];
  if (!key) return null;
  const base = process.env['LLM_API_BASE'] ?? 'https://api.openai.com/v1';
  const model = process.env['LLM_MODEL'] ?? 'gpt-4o-mini';
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.2,
        max_tokens: 200,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

/** Extract a JSON object from an LLM reply (tolerates code fences). */
export function parseLlmJson(content: string): Record<string, unknown> | null {
  try {
    const cleaned = content.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    return null;
  } catch {
    return null;
  }
}
