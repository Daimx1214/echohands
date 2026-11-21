# EchoHands — Tech Steering

## Stack
- React 18 + Vite + TypeScript (strict). Tailwind for styling.
- Vision: `@mediapipe/tasks-vision` (HandLandmarker + FaceLandmarker) running
  in-browser via WASM/GPU delegate. No server-side vision.
- Speech: Web Speech API (`SpeechRecognition` + `speechSynthesis`). No paid
  speech services.
- LLM: a single fetch-based client behind `src/lib/llm.ts`, provider read from
  `VITE_LLM_*` env vars. The app must degrade gracefully with no key: fall back
  to rule-based sentence joining.
- Storage: `localStorage`/IndexedDB only (custom signs, settings, history).
  No backend, no accounts.
- PWA: `vite-plugin-pwa` or a hand-written service worker; models cached after
  first load.

## Recognition design rules
- Never classify raw pixels. Always classify normalised landmark vectors
  (wrist-relative, scale-normalised, 21 points × 3 coords per hand).
- Static signs: geometric + small NN/logistic classifier over one frame set.
- Motion signs: sequence classifier over a sliding window of landmark frames
  (normalised trajectories; DTW or a compact temporal model).
- Custom (user-taught) signs: few-shot kNN over stored landmark sequences,
  computed on-device. Keep the kNN store under `src/lib/customSigns.ts`.
- Face grammar: FaceLandmarker blendshapes — brow raise + head pitch →
  question flag; brow lower → emphasis/negation flag. Flags modify the
  sentence, never the token stream.
- Every classifier change must keep the benchmark in `tests/benchmarks/`
  green (see hooks). Accuracy regressions block merge.

## Code rules
- TypeScript strict; no `any` in `src/lib/`.
- All recognition code is pure and unit-testable without a camera: functions
  take landmark arrays, never DOM elements.
- Property-based tests (fast-check) for the landmark normaliser and the
  sentence builder.
- Components never call MediaPipe directly; they use `useHandTracking` /
  `useFaceGrammar` hooks.
