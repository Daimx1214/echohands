# Spec: Classifiers — Requirements (EARS)

- WHEN a static hand frame is normalised, the system SHALL classify it with kNN (k=5, cosine) over the starter gallery and report label, confidence, and margin.
- WHEN a motion sequence is available, the system SHALL classify it with band-limited DTW over 32-frame resampled motion vectors.
- WHEN a prediction's confidence is below 0.80 or its margin below 0.20, the system SHALL reject it (no token) via the decision gate.
- WHEN one label holds the majority of the last 8 frames for at least 600 ms, the system SHALL commit exactly one token for it.
- WHEN the hand leaves the frame for 1.2 s during fingerspelling, the system SHALL close the current word.
- WHEN the user teaches a sign with 3-5 samples, the system SHALL add it to the same kNN gallery immediately, without retraining.
- The benchmark SHALL split the gallery by session and report per-class accepted accuracy, coverage, and confusions.
