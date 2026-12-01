# Spec: Emergency — Design

- `src/features/Emergency.tsx` — script built from prefs (phone optional), auto-TTS on mount (navigation was a user gesture), Speak again + Back, avatar plan from planSigns(script).
- The header EmergencyButton is a plain router link — no state, no confirmation, 56 px tall, danger tokens only here and in error states.
