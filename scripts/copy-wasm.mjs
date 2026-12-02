// Copies the MediaPipe tasks-vision wasm runtime from node_modules into
// public/wasm so it is self-hosted (spec 7.1: no CDN dependency, offline use).
//
// Only ONE variant is copied: vision_wasm_internal.{js,wasm}.
// Evidence (tasks-vision 1.2.3, vision_bundle.mjs): FilesetResolver builds
// the fileset as `${path}/vision_wasm${useModule ? '_module' : ''}_internal.js`
// and forVisionTasks(path, useModule = false) defaults to the non-module
// build. The app calls forVisionTasks('/wasm') with no second argument
// (src/lib/vision/tracker.ts), so vision_wasm_module_internal.* is never
// requested — shipping it would add ~14.7 MB of dead payload.
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dst = join(root, 'public', 'wasm');

const USED_FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
const UNUSED_FILES = [
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
];

if (existsSync(src)) {
  mkdirSync(dst, { recursive: true });
  for (const file of USED_FILES) {
    copyFileSync(join(src, file), join(dst, file));
  }
  // Remove the unused variant if an older full-directory copy left it behind.
  for (const file of UNUSED_FILES) {
    rmSync(join(dst, file), { force: true });
  }
  console.log('[copy-wasm] MediaPipe wasm (non-module variant) copied to public/wasm');
} else {
  console.warn('[copy-wasm] @mediapipe/tasks-vision not installed yet; skipped');
}
