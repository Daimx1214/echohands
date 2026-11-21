# EchoHands — Implementation Tasks

Execute in order. Check off each task as it is completed. Keep the benchmark
suite green throughout.

## 1. Foundation
- [ ] 1.1 Tailwind + theme tokens (dark spooky-clean), app shell with mode
      tabs: Conversation / Learn / Emergency / Settings
- [ ] 1.2 PWA setup: manifest, service worker caching app + MediaPipe wasm +
      models for offline core (R11)
- [ ] 1.3 `src/data/signs.ts`: the ~30-sign dictionary + A–Z entries (R3.1)

## 2. Vision pipeline
- [ ] 2.1 `useHandTracking`: camera, HandLandmarker, skeleton overlay (R1)
- [ ] 2.2 `landmarks.ts` normaliser + unit/property tests
- [ ] 2.3 `useFaceGrammar` + `faceGrammar.ts` question/emphasis flags (R4)

## 3. Recognition
- [ ] 3.1 Static classifier: fingerspelling A–Z (minus J/Z), hold-to-commit
      with dedupe (R2.1, R2.2)
- [ ] 3.2 Sequence classifier: motion signs + J/Z (R2.3, R3.2)
- [ ] 3.3 Static word signs from the dictionary (R3.1)
- [ ] 3.4 Low-confidence two-guess correction chips (R3.3)
- [ ] 3.5 Benchmark fixtures + `npm run bench` accuracy report

## 4. Conversation (sign → speech)
- [ ] 4.1 Token buffer UI: current word, sentence strip, clear/send
- [ ] 4.2 `sentence.ts` + `llm.ts` with rule-based fallback (R5)
- [ ] 4.3 TTS output + large captions; question intonation (R5.3, R4.2)
- [ ] 4.4 Prediction bar (R8)

## 5. Reply direction (speech → sign)
- [ ] 5.1 `speech.ts` STT with live captions (R6.1)
- [ ] 5.2 Sign mapper: words → dictionary, fingerspell fallback (R6.2)
- [ ] 5.3 Avatar player: sign animations + letter poses, speed control (R6.3)

## 6. Signature features
- [ ] 6.1 Teach-your-own-sign: record 3–5 samples, kNN store, manage list
      (R7)
- [ ] 6.2 Learn mode: avatar demo + mirror skeleton overlay + per-finger
      scoring feedback (R9)
- [ ] 6.3 Emergency mode: full-volume script, giant text, avatar, offline
      (R10)

## 7. Data, settings, polish
- [ ] 7.1 `storage.ts`: settings, history, erase-everything (R12)
- [ ] 7.2 Online/offline indicator; LLM-offline wording badge (R11.2)
- [ ] 7.3 Accessibility pass: contrast, focus order, captions everywhere
- [ ] 7.4 Deploy to Vercel; verify offline core on a phone

## 8. Stretch + submission assets
- [ ] 8.1 MCP sign-dictionary server in `tools/sign-mcp/` (R13)
- [ ] 8.2 README: screenshots, setup, architecture, "How Kiro was used"
- [ ] 8.3 Demo script rehearsal (<3 min) — see plan doc
