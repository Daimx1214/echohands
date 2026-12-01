# Spec: Vision — Requirements (EARS)

- WHEN the user starts the camera, the system SHALL load MediaPipe HandLandmarker and FaceLandmarker from self-hosted wasm and model files (no CDN), showing load progress.
- WHEN the GPU delegate fails, the system SHALL fall back to the CPU delegate without user action.
- WHILE the camera runs, the system SHALL emit hand frames every frame and a face frame every second frame.
- WHEN a hand is detected, the system SHALL expose 21 landmarks, handedness, and a detection score per hand.
- WHEN frame brightness falls below the low-light threshold, the system SHALL flag a low-light quality issue.
- WHEN no hand is present, the system SHALL report hand absence within 500 ms.
- The system SHALL normalise every landmark set to wrist origin, palm scale 1, mirrored for left hands, with rotation alignment clamped to ±30 degrees.
