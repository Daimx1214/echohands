# Spec: Conversation — Design

- `src/lib/language/sentence-rules.ts` — rule builder + lemma map + fidelity check (`sentencePreservesTokens`).
- `src/lib/language/llm-client.ts` — 2.5 s timeout fetch, wire tokens use underscores, silent rules fallback.
- `api/sentence.ts`, `api/suggest.ts` — zod validation, 4 KB limit, 20 req/min/IP rate limit, LLM via env key only, fidelity check server-side, rules fallback, 502 on upstream failure.
- `src/lib/speech/tts.ts` / `stt.ts` — Web Speech wrappers with feature detection; STT unsupported returns null and the UI offers typing.
- `src/lib/face/grammar.ts` — QuestionDetector with neutral calibration, 0.25 raise threshold, 300 ms hold, 2 s window.
- `src/features/Converse.tsx` — modes Sign | Speak | Type; sub-modes Word signs | Fingerspell; motion buffer checked twice a second; undo stack for tokens.
