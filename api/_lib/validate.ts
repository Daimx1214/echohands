// Zod schemas for the HTTP API — spec 8.2/8.3, exact shapes and limits.
import { z } from 'zod';

const tokenSchema = z
  .string()
  // Gloss tokens are ALL-CAPS; fingerspelled words travel in written
  // case (see the token contract in src/lib/language/sentence-rules.ts),
  // so lowercase letters are valid token characters.
  .regex(/^[A-Za-z0-9_-]{1,32}$/, 'token must match ^[A-Za-z0-9_-]{1,32}$');

const historyItem = z.object({
  from: z.enum(['sign', 'speech']),
  text: z.string().max(200),
});

const contextSchema = z.object({
  role: z.enum(['general', 'doctor', 'pharmacy', 'school']),
  history: z.array(historyItem).max(6),
});

export const sentenceRequestSchema = z.object({
  tokens: z
    .array(tokenSchema)
    .min(1, 'tokens must have 1-24 items')
    .max(24, 'tokens must have 1-24 items'),
  isQuestion: z.boolean(),
  context: contextSchema,
  locale: z.literal('en'),
});

export const suggestRequestSchema = z.object({
  partial: z.array(tokenSchema).max(24),
  context: contextSchema,
});

export type SentenceRequest = z.infer<typeof sentenceRequestSchema>;
export type SuggestRequest = z.infer<typeof suggestRequestSchema>;

/** Wire tokens use underscores (THANK_YOU); gloss tokens use spaces. */
export function wireToGloss(token: string): string {
  return token.replace(/_/g, ' ');
}
