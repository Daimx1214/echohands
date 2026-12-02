# EchoHands — Implementation Tasks

Execute in order. Check off each task as it is completed. Keep the benchmark
suite green throughout.

## 1. Foundation
- [x] 1.1 Tailwind + theme tokens (dark spooky-clean), app shell with mode
      tabs: Conversation / Learn / Emergency / Settings
- [x] 1.2 PWA setup: manifest, service worker caching app + MediaPipe wasm +
      models for offline core (R11)
- [x] 1.3 `src/data/signs.json + alphabet.json`: the ~30-sign dictionary + A–Z entries (R3.1)

## 2. Vision pipeline
- [x] 2.1 `useHandTracking`: camera, HandLandmarker, skeleton overlay (R1)
- [x] 2.2 `landmarks.ts` normaliser + unit/property tests
- [x] 2.3 `useFaceGrammar` + `faceGrammar.ts` question/emphasis flags (R4)

## 3. Recognition
- [x] 3.1 Static classifier: fingerspelling A–Z (minus J/Z), hold-to-commit
      with dedupe (R2.1, R2.2)
- [x] 3.2 Sequence classifier: motion signs + J/Z (R2.3, R3.2)
- [x] 3.3 Static word signs from the dictionary (R3.1)
- [ ] 3.4 Low-confidence two-guess correction chips (R3.3)
- [x] 3.5 Benchmark fixtures + `npm run bench` accuracy report

## 4. Conversation (sign → speech)
- [x] 4.1 Token buffer UI: current word, sentence strip, clear/send
- [x] 4.2 `sentence.ts` + `llm.ts` with rule-based fallback (R5)
- [x] 4.3 TTS output + large captions; question intonation (R5.3, R4.2)
- [x] 4.4 Prediction bar (R8)

## 5. Reply direction (speech → sign)
- [x] 5.1 `speech.ts` STT with live captions (R6.1)
- [x] 5.2 Sign mapper: words → dictionary, fingerspell fallback (R6.2)
- [x] 5.3 Avatar player: sign animations + letter poses, speed control (R6.3)

## 6. Signature features
- [x] 6.1 Teach-your-own-sign: record 3–5 samples, kNN store, manage list
      (R7)
- [x] 6.2 Learn mode: avatar demo + mirror skeleton overlay + per-finger
      scoring feedback (R9)
- [x] 6.3 Emergency mode: full-volume script, giant text, avatar, offline
      (R10)

## 7. Data, settings, polish
- [x] 7.1 `storage.ts`: settings, history, erase-everything (R12)
- [x] 7.2 Online/offline indicator; LLM-offline wording badge (R11.2)
- [x] 7.3 Accessibility pass: contrast, focus order, captions everywhere
- [ ] 7.4 Deploy to Vercel; verify offline core on a phone

## 8. Stretch + submission assets
- [x] 8.1 MCP sign-dictionary server in `mcp-server/` (R13)
- [ ] 8.2 README: screenshots, setup, architecture, "How Kiro was used"
- [x] 8.3 Demo script rehearsal (<3 min) — see plan doc
