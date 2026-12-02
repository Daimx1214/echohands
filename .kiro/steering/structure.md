# EchoHands — Structure Steering

```
src/
  components/   UI components (AvatarStage, CameraStage, TokenStrip, …)
  features/     route-level screens (Converse, Learn, Teach, Dictionary,
                Emergency, Settings, Home, About)
  hooks/        useHandTracking
  lib/          pure logic, by area: vision, classify, face, language,
                speech, avatar, storage
  data/         curated sign definitions (signs.json, alphabet.json),
                phrase presets, real-data galleries (letter-means.json,
                word-means.json, word-templates.json, gallery.ts)
  styles/       Tailwind + theme tokens
tests/
  unit/         vitest unit tests
  property/     fast-check property tests
  benchmark/    classifier accuracy benchmark + regression baseline
public/
  models/       MediaPipe model files / wasm (cached by the PWA)
.kiro/
  steering/     product.md, tech.md, structure.md
  specs/        echohands, vision, classifiers, conversation, teach,
                emergency, mcp (each: requirements.md, design.md, tasks.md)
  hooks/        agent hook definitions
  agents/       custom agent configs (a11y-reviewer)
```

Rules:
- `lib/` never imports React. `components/` never import MediaPipe directly.
- One sign = one entry in `src/data/signs.json` (id, gloss, type: static|motion,
  avatar animation key, category).
- The MCP sign-dictionary server lives in `mcp-server/` and reads the same
  `src/data/signs.json` + `alphabet.json` files the app uses.
