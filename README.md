# EchoHands

**A real-time sign-language communication bridge** — built for **Kiroween 2026** (Frankenstein category).

A deaf user signs to the webcam and EchoHands speaks the sentence aloud. A hearing user speaks (or types), and an animated avatar signs it back. No interpreter, no special hardware, and no video ever leaves the device: all vision runs locally in the browser.

## What works today

- **Converse** (`/converse`) — webcam hand tracking (MediaPipe, self-hosted), static kNN + motion DTW recognition over the 30 launch signs and A–Z fingerspelling, a confidence gate (≥ 0.80 confidence, ≥ 0.20 margin) that stays silent rather than guessing, token smoothing, one-tap SEND that builds a sentence and speaks it, a Speak mode (speech-to-text → avatar) and a Type mode, next-sign predictions, and raised-eyebrow question detection that adds the "?" and question intonation.
- **Emergency** (`/emergency`) — works fully offline; the help message speaks aloud on open where the browser allows sound, and on the first tap where it doesn't (browsers block audio before any interaction, e.g. on a deep link); giant tap targets, an avatar playing the emergency script, and one-tap dialling of the number saved in Settings.
- **Learn** (`/learn`, `/learn/:id`) — all 30 signs plus the alphabet, with live per-finger scoring and plain-language hints ("Straighten your index finger").
- **Teach** (`/teach`) — record 3–5 samples of your own sign, name it, and it is recognized immediately (on-device kNN over IndexedDB). Conflict warnings when a new sign is too close to an existing one. Export everything as JSON.
- **Dictionary** (`/dictionary`) — search every sign, watch the avatar perform it, fingerspell any word.
- **Offline PWA** — after the first load, the app shell, fonts, sign data, MediaPipe models and wasm are precached; conversations, learning and the emergency page work with no connection.
- **MCP server** (`mcp-server/`) — `lookup_sign`, `list_signs` and `fingerspell` tools over the same sign data, so Kiro (or any MCP client) can answer sign questions. Registered in `.kiro/settings/mcp.json`.

## Honest limits — read this before judging accuracy

- **Letter recognition is now built from, and measured on, real hands.** The original gallery was synthetic (hand-modelled canonical poses), and when it was finally measured against real MediaPipe samples it scored 25.9% top-1 with a 65.3% gated-wrong rate — the authored poses were the closest match for their own letter in only 6 of 24 letters. Since 2026-12-02 the letter gallery's canonical poses are per-letter means of 1,874 real HandLandmarker samples (the ASLNow fingerspelling dataset, MIT; derivation in `scripts/realdata/`, poses in `src/data/letter-means.json`). **Measured on the held-out half of that dataset (931 real samples the means never saw): top-1 accuracy 78.6%, gated-correct 76.7%, abstain 5.7%, gated-wrong 17.6%** for single frames; the production smoother (majority over 8 frames + 600 ms hold) filters single-frame errors further. Weak letters are the genuinely confusable clusters (Q 12%, G 45%, P 50% in that data — its signers signed even P/Q upright, so canonical downward P/Q remain a known gap). Word and motion signs still use synthetic templates: their real-hand accuracy is **unproven**, and the Teach recorder + JSON export remain the route to real word data.
- **Benchmark (held-out synthetic session, `npm run bench`)**: static letters accepted accuracy 99.3% at 98.7% coverage (n=608); static words 100.0% at 98.7% (n=228); motion signs 100.0% at 100.0% (n=78). "Coverage" is the share of samples the confidence gate accepts; the gate prefers silence over a wrong guess. These numbers measure pipeline consistency under augmentation — for letters, the real-hand numbers above are the honest accuracy claim.
- **Vocabulary is deliberately small**: 30 everyday signs + fingerspelling, American Sign Language (ASL) handshapes. This is not a full ASL translator and does not claim to be.
- **Speech-to-text uses the browser's Web Speech API**, which streams audio to the browser vendor's servers in Chrome and needs internet. It is the one feature that is neither offline nor on-device; the UI labels it as such. Text-to-speech is on-device.
- **The avatar is a stylized SVG figure**, not a realistic 3D signer; some signs are simplified to their handshape and movement path. A native signer should review the poses before any real-world deployment.
- **The optional LLM sentence polish is off unless configured.** With no `LLM_API_KEY` set, `/api/sentence` uses the built-in grammar rules only — which already guarantee that no signed token is ever dropped from the sentence. With a key, the LLM reply is only accepted if it passes the same token-preservation check; otherwise the rules output is used.

## Run it

```bash
npm install --legacy-peer-deps
npm run dev        # local dev server
npm run build      # production build (dist/)
npm test           # unit + property + benchmark suites (66 tests)
npm run bench      # classifier benchmark with regression guard
npm run check:contrast   # WCAG contrast audit of the design tokens
```

MCP server:

```bash
cd mcp-server && npm install && npm run build
# then it is available to Kiro via .kiro/settings/mcp.json (stdio)
```

Optional server config (Vercel environment variables, see `.env.example`): `LLM_API_KEY`, `LLM_MODEL`, `LLM_API_BASE` for LLM sentence polish. Without them the app is fully functional on rules alone.

## Rate limiting in production

The `/api/*` functions limit each IP to 20 requests per minute (spec 8.2). How exact that limit is depends on the deployment:

- **With a shared store connected** — set `KV_REST_API_URL` + `KV_REST_API_TOKEN` (Vercel KV) or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (Upstash Redis) in the Vercel project environment. The counter then lives in the store, and the 20/min/IP limit is **exact across all serverless instances**. If the store errors or times out on a request, that request degrades to the in-memory guard below instead of failing.
- **Without a store** the limiter is a per-instance in-memory **best-effort burst guard**: serverless instances are ephemeral and one IP's requests spread across them, so the effective ceiling is higher than 20/min. That is the current state of the public deployment — no store is connected yet. Connecting a free Vercel KV / Upstash database and setting the two env vars above is all it takes to make the limit exact; no code change is needed.

## Privacy

Camera frames are processed on-device and never uploaded, recorded or stored. The only data that persists is what the user creates deliberately: preferences, custom signs (IndexedDB) and learn progress — all local, all deletable from Settings in one tap. The `/api/*` functions receive only the text tokens of a finished sentence, never images.

## How it is built

React 18 + TypeScript (strict) + Vite + Tailwind, MediaPipe Tasks Vision (self-hosted wasm + models), zustand, idb, zod, Vitest + fast-check. The vision pipeline normalizes every hand (wrist origin, palm scale, clamped rotation alignment, mirror correction) into a 68-dimension feature vector; static signs use cosine kNN, motion signs use banded DTW with wrist-trajectory weighting, and everything passes through the same confidence gate and temporal smoother.

## How Kiro was used

The `/.kiro` directory is committed in full: steering files (product, tech, structure), specs with EARS-style requirements + design + tasks for each subsystem (vision, classifiers, conversation, teach, emergency, mcp), hooks that run the tests on save, guard the classifier benchmark against regressions over 2 points, and audit color contrast, plus a custom accessibility-reviewer agent. The MCP server above was built so Kiro itself can look up sign data while working on the project.

## License

MIT — see `LICENSE`.
