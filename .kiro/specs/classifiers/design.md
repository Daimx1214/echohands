# Spec: Classifiers — Design

- `src/lib/classify/static-knn.ts` — KnnClassifier; confidence = winning vote share, margin = best minus second (weight-normalised).
- `src/lib/classify/motion-dtw.ts` — Sakoe-Chiba band 8; per-class score = mean of 3 closest templates; confidence/margin derived from best vs second distance.
- `src/lib/classify/gate.ts` — the single accept/reject rule (0.80 / 0.20).
- `src/lib/classify/smoothing.ts` — TokenSmoother: 8-frame majority, 600 ms hold, 400 ms cooldown, 300 ms absence re-arms a repeated letter, 1.2 s absence = word boundary.
- `src/lib/classify/fewshot.ts` — UserSignGallery over IndexedDB + conflict similarity helpers.
- `src/lib/classify/scoring.ts` — Learn-mode overall + per-finger scoring.
- `src/data/gallery.ts` — SYNTHETIC starter gallery: canonical poses from the hand model + spec 9.2 augmentation, 4 sessions. Documented honestly: it measures pipeline consistency, not real-hand accuracy.
