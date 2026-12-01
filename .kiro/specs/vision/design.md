# Spec: Vision — Design

- `src/lib/vision/tracker.ts` — MediaPipeTracker implements the Tracker contract (build spec 8.1). Self-hosted `/wasm` (copied from the npm package at install time) and `/models/*.task` committed under `public/`.
- `src/lib/vision/normalize.ts` — `normalize()` returns the 68-dim feature vector (63 coords + 5 fingertip distances); `motionVector()` adds the wrist trajectory for DTW; `resampleSequence()` fixes sequences at 32 frames.
- `src/lib/vision/quality.ts` — brightness sampling on a 32x24 scratch canvas; quality gate constants.
- `src/lib/vision/handModel.ts` — parametric hand model shared by the synthetic gallery, the avatar, and Learn targets.
- `src/hooks/useHandTracking.ts` — the only component-facing bridge (steering rule: components never import MediaPipe).
- `src/components/CameraStage.tsx` — mirrored video + canvas skeleton drawn from a ref at rAF, corner status chip.
