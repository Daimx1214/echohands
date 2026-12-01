# Spec: Conversation — Requirements (EARS)

- WHEN the user signs tokens and presses SEND, the system SHALL build one sentence, display it in the caption bar at the user's chosen size, and speak it when speak-aloud is on.
- WHEN the sentence builder runs, it SHALL preserve every content token's meaning (token-preservation invariant), whether the sentence came from the LLM or the rules.
- WHEN Smart Sentences is on and the network is available, the system SHALL ask /api/sentence and SHALL fall back to on-device rules on any error, timeout (2.5 s), or fidelity-check failure, without showing the user an error.
- WHEN the hearing user speaks or types, the system SHALL add the message to the thread and play it on the avatar, fingerspelling words that have no sign.
- WHILE the user signs, the system SHALL show up to 4 tappable phrase suggestions from the phrasebook (offline) or /api/suggest.
- WHEN the user raises their eyebrows (held 300 ms) within 2 s before SEND, the system SHALL end the sentence with '?' and use question intonation.
- The system SHALL never send video or images to the server — only gloss tokens and text.
