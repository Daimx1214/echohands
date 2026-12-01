// Contrast guard — spec 4.3/11: parse src/styles/tokens.css and verify
// every text colour pair meets WCAG AA (>= 4.5:1). Run by the
// contrast-guard Kiro hook whenever tokens.css changes.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'src', 'styles', 'tokens.css'), 'utf8');

function parseBlock(selectorRe) {
  const m = css.match(selectorRe);
  if (!m) return {};
  const vars = {};
  for (const [, name, value] of m[1].matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)) {
    vars[name] = value;
  }
  return vars;
}

const light = parseBlock(/:root\s*\{([^}]*)\}/);
const dark = parseBlock(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/);

function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function ratio(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground token, background token, minimum ratio, label]
const PAIRS = [
  ['ink', 'bg', 4.5, 'body text'],
  ['muted', 'bg', 4.5, 'secondary text'],
  ['on-primary', 'primary', 4.5, 'primary button text'],
  ['primary', 'bg', 4.5, 'links / primary text'],
  ['accent', 'bg', 4.5, 'accent text'],
  ['on-danger', 'danger', 4.5, 'danger button text'],
  ['success', 'bg', 4.5, 'success text'],
  ['ink', 'surface', 4.5, 'text on cards'],
  ['muted', 'surface', 4.5, 'secondary text on cards'],
];

let failed = 0;
for (const [themeName, theme] of [['light', light], ['dark', dark]]) {
  for (const [fg, bg, min, label] of PAIRS) {
    if (!theme[fg] || !theme[bg]) {
      console.log(`MISSING token --${!theme[fg] ? fg : bg} (${themeName})`);
      failed++;
      continue;
    }
    const r = ratio(theme[fg], theme[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} [${themeName}] ${label}: ${fg} on ${bg} = ${r.toFixed(2)}:1 (needs ${min}:1)`);
  }
}
// Skeleton overlay is a large UI element on dark video: needs >= 3:1 vs black.
const overlayRatio = ratio(light.overlay ?? '#F2B84B', '#000000');
const overlayOk = overlayRatio >= 3;
if (!overlayOk) failed++;
console.log(`${overlayOk ? 'PASS' : 'FAIL'} [video] overlay on black = ${overlayRatio.toFixed(2)}:1 (needs 3:1)`);

if (failed > 0) {
  console.error(`\ncheck:contrast — ${failed} pair(s) below WCAG AA. Fix tokens.css before shipping.`);
  process.exit(1);
}
console.log('\ncheck:contrast — all pairs meet WCAG AA.');
