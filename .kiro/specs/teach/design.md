# Spec: Teach — Design

- Recorder: 3-2-1 countdown, then 1.5 s of frames averaged into one normalised sample (the same recorder pattern the dataset protocol in spec 9.2 uses).
- `src/lib/storage/db.ts` — idb wrapper; all failures degrade to empty/false, never throw to the UI.
- `src/lib/classify/fewshot.ts` — UserSignGallery (add/remove/list/classifier) + meanSimilarity + intraClassSpread for the conflict check and label thresholds.
- Live test readout classifies the current hand against new + saved custom signs through the same gate as Conversation.
