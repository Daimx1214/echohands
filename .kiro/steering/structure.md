# EchoHands — Structure Steering

```
src/
  components/   UI components (Conversation, Avatar, LearnMode, Emergency, …)
  hooks/        useHandTracking, useFaceGrammar, useSpeech, useClassifier
  lib/          pure logic: landmarks, classifiers, sentence, llm, customSigns,
                dictionary (sign metadata + avatar animation map), storage
  data/         curated sign definitions, phrase presets, avatar assets index
  styles/       Tailwind + theme tokens
tests/
  unit/         vitest unit tests
  property/     fast-check property tests
  benchmarks/   classifier accuracy benchmarks (fixtures of landmark frames)
public/
  models/       MediaPipe model files / wasm (cached by the PWA)
.kiro/
  steering/     product.md, tech.md, structure.md
  specs/echohands/  requirements.md, design.md, tasks.md
  hooks/        agent hook definitions
  agents/       custom agent configs (sign-data, a11y-reviewer)
```

Rules:
- `lib/` never imports React. `components/` never import MediaPipe directly.
- One sign = one entry in `src/data/signs.ts` (id, gloss, type: static|motion,
  avatar animation key, category).
- The MCP sign-dictionary server lives in `tools/sign-mcp/` and reads the same
  `src/data/signs.ts` export (JSON mirror in `tools/sign-mcp/signs.json`).
