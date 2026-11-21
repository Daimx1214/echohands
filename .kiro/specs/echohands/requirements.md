# EchoHands — Requirements

## Introduction
EchoHands is a browser-based, real-time, two-way sign-language communication
bridge (Kiroween 2026, Frankenstein category). It combines MediaPipe hand/face
tracking, landmark classifiers, an LLM, Web Speech, and an animated signing
avatar. Video never leaves the device.

## Glossary
- **Token**: one recognised sign (a letter, a word sign, or a custom sign).
- **Gloss**: the uppercase label of a word sign, e.g. `HELP`.
- **Sequence window**: the sliding buffer of recent landmark frames used for
  motion signs.
- **Face flag**: `question` or `emphasis`, derived from facial blendshapes.

## Requirements

### R1 — Hand tracking
1. WHEN the user opens Conversation mode, the system SHALL start the webcam
   and render the live video with a landmark skeleton overlay at ≥ 20 fps on a
   mid-range laptop.
2. WHEN no hand is visible for 2 seconds, the system SHALL show a calm
   "Show me your hand" hint instead of an error.
3. The system SHALL process all video on-device; no video frame SHALL be sent
   over the network.

### R2 — Fingerspelling recognition
1. WHEN the user holds a static handshape, the system SHALL classify it into
   A–Z (excluding J/Z motion forms) with a visible confidence indicator.
2. WHEN a letter is held steady for ~600 ms, the system SHALL commit it to
   the current word buffer once (no repeats while held).
3. The system SHALL recognise the motion letters J and Z from the sequence
   window.

### R3 — Word-sign recognition (curated set)
1. The system SHALL recognise ~30 curated everyday signs (HELLO, THANK-YOU,
   PLEASE, HELP, YES, NO, WATER, FOOD, DOCTOR, EMERGENCY, FAMILY, NAME,
   WHERE, WHEN, PAIN, MEDICINE, HOME, SCHOOL, WORK, MORE, STOP, WAIT, GOOD,
   BAD, LOVE, MOTHER, FATHER, FRIEND, MONEY, TIME).
2. WHERE a sign is dynamic, the system SHALL classify it from the sequence
   window, not a single frame.
3. WHEN confidence is below threshold, the system SHALL show the best two
   guesses for one-tap correction instead of committing silently.

### R4 — Face grammar
1. WHEN the signer raises their brows with a slight head tilt while signing,
   the system SHALL mark the current sentence as a question.
2. WHEN the sentence is spoken, the system SHALL apply question intonation
   where the TTS voice supports it, and SHALL render "?" in text.

### R5 — Sentence building + speech out
1. WHEN the user ends a sentence (pause button, sign pause, or SEND), the
   system SHALL send the token sequence + face flags + conversation context
   to the sentence builder.
2. WHERE an LLM key is configured, the system SHALL use the LLM to produce a
   natural sentence; OTHERWISE it SHALL join tokens with rule-based cleanup.
3. The system SHALL speak the sentence with TTS and show it as a large,
   high-contrast caption.

### R6 — Speech → sign (reply direction)
1. WHEN the hearing user speaks, the system SHALL transcribe with Web Speech
   recognition and show live captions.
2. WHEN transcription completes, the system SHALL map words to the sign
   dictionary and play the avatar animation sequence, fingerspelling any word
   with no sign.
3. The avatar SHALL be visible at all times in Conversation mode.

### R7 — Teach-your-own-sign
1. WHEN the user records the same new sign 3–5 times with a label, the system
   SHALL store its landmark sequences on-device.
2. AFTER teaching, the system SHALL recognise the custom sign in Conversation
   mode with the same pipeline as built-in signs.
3. The user SHALL be able to rename or delete any custom sign.

### R8 — Prediction bar
1. WHILE composing, the system SHALL offer up to 4 likely next phrases based
   on context; tapping one SHALL insert its tokens without signing.

### R9 — Learn mode with mirror scoring
1. WHEN the user picks a sign to practise, the system SHALL show the avatar
   performing it and overlay the target skeleton on the user's live hand.
2. The system SHALL score finger-by-finger accuracy and name the finger(s)
   that are wrong (e.g. "Straighten your ring finger").

### R10 — Emergency mode
1. WHEN the user taps the Emergency button, the system SHALL immediately
   speak a configurable emergency script at full volume, display it in giant
   text, and sign it via the avatar — with no network required.

### R11 — Offline / PWA
1. AFTER first load, the system SHALL run fingerspelling, core signs, avatar
   playback and TTS fully offline.
2. The system SHALL indicate online/offline state unobtrusively.

### R12 — Privacy & data
1. The system SHALL store custom signs, settings and history only on-device.
2. The system SHALL provide a one-tap "Erase everything" in Settings.

### R13 — MCP sign dictionary (stretch)
1. The repo SHALL include a small MCP server exposing the sign dictionary
   (lookup by word, list by category) reading the same dictionary data.
