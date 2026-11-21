# EchoHands 🧟🤟

**A real-time sign-language communication bridge** — built for **Kiroween 2026** (Frankenstein category).

A deaf user signs to the webcam and EchoHands speaks the sentence aloud. A hearing user speaks, and an animated avatar signs it back. No interpreter, no special hardware, no video ever leaving the device.

## The Frankenstein stitch

Four incompatible technologies, sewn into one app:

1. **Computer vision** — MediaPipe hand + face tracking in the browser
2. **An LLM** — turns recognised sign tokens into natural, grammatical sentences (and reads the conversation's context)
3. **Speech technology** — Web Speech recognition + synthesis
4. **An animated signing avatar** — plays replies back in sign, fingerspelling anything it doesn't know

Plus a fifth stitch: the sign dictionary is also exposed as an **MCP server** (`tools/sign-mcp/`).

## What makes it different

- **Motion signs, not just poses** — sequence-based recognition, so dynamic signs (and J/Z) work
- **Grammar from the face** — raised eyebrows mark a question; the sentence gets its "?" and its intonation
- **Teach-your-own-sign** — record any personal or regional sign 3–5 times; EchoHands learns it on-device, on the spot
- **Context-aware sentences + prediction bar** — faster, more natural conversations
- **Privacy-first, offline core** — video is processed on-device only; fingerspelling, core signs, avatar and speech keep working with no network
- **Emergency Mode** — one tap speaks a full help script at full volume, in giant text and in sign
- **Learn mode with mirror scoring** — see exactly which finger is wrong

## Scope (honest)

Fingerspelling A–Z, ~30 curated everyday word signs, motion sequences for those signs, face-grammar punctuation, and user-taught custom signs. Full sign-language grammar recognition is a research problem; EchoHands is a working conversation bridge, not a certified interpreter.

## Run it

```bash
npm install
npm run dev
```

Optional: copy `.env.example` to `.env` and add an LLM key for natural sentence building. Without a key, EchoHands falls back to rule-based sentence joining.

## How Kiro was used

EchoHands is built spec-first in Kiro — see `.kiro/`:

- **Steering**: `.kiro/steering/product.md`, `tech.md`, `structure.md`
- **Specs**: `.kiro/specs/echohands/` — `requirements.md` (EARS), `design.md`, `tasks.md`
- **Hooks**: tests on save; a benchmark guard that flags classifier accuracy regressions
- **Custom agent**: an accessibility reviewer (`.kiro/agents/a11y-reviewer.md`)
- **MCP**: the sign-dictionary MCP server in `tools/sign-mcp/`

## License

MIT — see `LICENSE`.
