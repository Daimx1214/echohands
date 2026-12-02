// Snapshot the CURRENT (synthetic) motion word gallery so the Phase 3
// MIX experiment can add it back alongside real templates later.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMotionGallery, buildStaticGallery } from '../../src/data/gallery';

describe('snapshot synthetic motion gallery', () => {
  it('writes word motion samples', () => {
    const words = buildMotionGallery().filter((s) => s.kind === 'word');
    const out = words.map((s) => ({ label: s.label, seq: s.seq.map((f) => [...f].map((v) => Math.round(v * 10000) / 10000)) }));
    writeFileSync(new URL('../../../echohands-realdata-words/synthetic-motion-snapshot.json', import.meta.url), JSON.stringify(out));
    console.log('snapshotted', out.length, 'synthetic word motion samples');
    expect(out.length).toBeGreaterThan(100);
  });

  it('writes word static samples', () => {
    const words = buildStaticGallery().filter((s) => s.kind === 'word');
    const out = words.map((s) => ({ label: s.label, vector: [...s.vector].map((v) => Math.round(v * 10000) / 10000) }));
    writeFileSync(new URL('../../../echohands-realdata-words/synthetic-static-snapshot.json', import.meta.url), JSON.stringify(out));
    console.log('snapshotted', out.length, 'synthetic word static samples');
    expect(out.length).toBeGreaterThan(500);
  });
});
