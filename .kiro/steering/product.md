# EchoHands — Product Steering

## Vision
EchoHands is a real-time sign-language communication bridge for the Kiroween 2026
hackathon (Frankenstein category). It stitches four incompatible technologies —
computer vision, a large language model, speech technology, and an animated
signing avatar — into one web app so a deaf user and a hearing user can hold a
real conversation without a human interpreter.

## Users
- Deaf / hard-of-hearing users who sign (ASL-based vocabulary, plus personal and
  regional signs taught by the user).
- Hearing users who do not sign: family members, doctors, teachers, shop staff.
- Learners who want to practise signs with live feedback.

## Core promise
1. Sign to the webcam → the app builds a natural sentence → speaks it aloud.
2. Speak to the app → the avatar signs the reply back.
3. Teach the app a brand-new sign in under a minute → it recognises it forever.

## Non-negotiables
- Privacy: camera video is processed on-device only. Only recognised text
  tokens may leave the browser (to the LLM). No video upload, ever.
- Offline core: fingerspelling, core signs, avatar playback and TTS must work
  with no network after first load (PWA).
- Accessibility first: high contrast, large touch targets, captions for every
  spoken output, no information carried by colour alone.
- Honest scope: fingerspelling A–Z, ~30 curated word signs, motion sequences
  for those signs, face-grammar punctuation. Not full sign-language grammar.

## Tone
Warm, human, zero jargon in the UI. Halloween-spooky accents are decorative
only (Costume-grade polish) and never reduce readability.
