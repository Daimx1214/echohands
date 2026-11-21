# EchoHands — Design

## Architecture (all in-browser, no backend)

```
Webcam ──► HandLandmarker ──► normaliser ──► static classifier ─┐
              │                     └──────► sequence classifier ├─► token stream
FaceLandmarker ─► blendshape reader ─► face flags ───────────────┘        │
                                                                          ▼
Mic ──► Web Speech STT ──► text ──► sign mapper ──► avatar player   sentence builder
                                                                          │ (LLM | rules)
Custom-sign store (IndexedDB) ──► kNN matcher ──► token stream            ▼
                                                              captions + TTS out
```

## Key components
- `useHandTracking` — owns the camera + HandLandmarker; emits normalised
  landmark frames via callback; draws the skeleton overlay on a canvas.
- `landmarks.ts` — normalisation: translate to wrist origin, scale by
  wrist→middle-MCP distance, optional mirror correction. Pure functions.
- `staticClassifier.ts` — geometric features (finger curl angles, tip
  distances) + a small trained logistic model for A–Z and static word signs.
- `sequenceClassifier.ts` — sliding window (e.g. 30 frames), trajectory
  features + DTW against stored templates for motion signs, J, Z.
- `customSigns.ts` — few-shot store: per custom sign, 3–5 template sequences;
  kNN/DTW match at runtime; IndexedDB persistence.
- `faceGrammar.ts` — FaceLandmarker blendshapes: `browInnerUp` +
  `browOuterUp*` average + head pitch → `question`; `browDown*` → `emphasis`.
  Debounced over the sentence window.
- `sentence.ts` — builds the prompt (tokens, flags, last N exchanges, mode
  context: general/medical/class/home) and calls `llm.ts`; falls back to
  rule-based joining (dedupe, capitalise, apply "?").
- `avatar.ts` — animation queue: per-sign keyframe animations (SVG/Lottie
  style) + per-letter fingerspelling poses; plays at adjustable speed.
- `speech.ts` — STT wrapper (continuous, interim captions) + TTS (sentence
  queue, question intonation via pitch where supported).
- `predict.ts` — next-phrase suggestions from context + frequency; local
  n-gram over phrase presets + optional LLM call.
- `storage.ts` — settings, custom signs, history; export/erase.

## Data model
- `SignDef { id, gloss, type: 'static'|'motion', category, avatarKey,
  fingerspellFallback: boolean }` in `src/data/signs.ts` (~30 entries + A–Z).
- `CustomSign { id, label, templates: number[][][] , createdAt }`.
- `Exchange { id, direction: 'sign'|'speech', tokens?, text, at }`.

## Error handling
- Camera denied → full-screen explainer + demo mode with sample video.
- Low light / no hand → hint states, never exceptions.
- LLM failure/timeout → rule-based sentence, badge "offline wording".
- Low classifier confidence → two-guess correction chips (R3.3).

## Testing
- Unit: normaliser, classifiers on fixture frames, sentence builder, mapper.
- Property (fast-check): normaliser invariance (translation/scale),
  sentence builder never drops tokens, mapper covers every dictionary word.
- Benchmarks: recorded landmark fixtures per sign; accuracy report generated
  by `npm run bench`; hook blocks classifier changes on regression.

## Correctness properties
1. Video frames are never serialised to network calls (only token strings).
2. A held sign commits exactly once.
3. Every dictionary word is avatar-playable (sign animation or fingerspell).
4. Offline core works with network disabled after first load.
