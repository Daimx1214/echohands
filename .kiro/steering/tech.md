# EchoHands — Tech Steering

## Stack
- React 18 + Vite + TypeScript (strict). Tailwind for styling.
- Vision: `@mediapipe/tasks-vision` (HandLandmarker + FaceLandmarker) running
  in-browser via WASM/GPU delegate. No server-side vision.
- Speech: Web Speech API (`SpeechRecognition` + `speechSynthesis`). No paid
  speech services.
- LLM: the client in `src/lib/language/llm-client.ts` calls the app's own
  `/api/sentence` and `/api/suggest` Vercel functions (`api/`); the provider
  key (`LLM_API_KEY`, `LLM_MODEL`, `LLM_API_BASE`) lives server-side in the
  Vercel environment, never in the browser. With no key the functions use the
  rule-based sentence builder, which guarantees no signed token is dropped;
  an LLM reply is accepted only if it passes the same token-preservation
  check.
- Storage: user data is `localStorage`/IndexedDB only (custom signs,
  settings, history). No accounts, no database. The only server code is the
  stateless `/api/*` functions, which receive recognised text tokens, never
  images.
- PWA: `vite-plugin-pwa` or a hand-written service worker; models cached after
  first load.

## Recognition design rules
- Never classify raw pixels. Always classify normalised landmark vectors
  (wrist-relative, scale-normalised, 21 points × 3 coords per hand).
- Static signs: cosine kNN over normalised landmark feature vectors
  (68 dimensions) from one frame set, behind a confidence gate (confidence +
  margin) that abstains rather than guessing.
- Motion signs: sequence classifier over a sliding window of landmark frames
  (normalised trajectories; banded DTW with wrist-trajectory weighting).
- Custom (user-taught) signs: few-shot kNN over stored landmark sequences,
  computed on-device (`src/lib/classify/fewshot.ts`); samples persist in
  IndexedDB (`src/lib/storage/db.ts`).
- Face grammar: FaceLandmarker blendshapes — brow raise + head pitch →
  question flag; brow lower → emphasis/negation flag. Flags modify the
  sentence, never the token stream.
- Every classifier change must keep the benchmark in `tests/benchmark/`
  green (see hooks). Accuracy regressions block merge.

## Code rules
- TypeScript strict; no `any` in `src/lib/`.
- All recognition code is pure and unit-testable without a camera: functions
  take landmark arrays, never DOM elements.
- Property-based tests (fast-check) for the landmark normaliser and the
  sentence builder.
- Components never call MediaPipe directly; they use `useHandTracking` /
  `useFaceGrammar` hooks.
