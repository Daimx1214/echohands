// Object-cover overlay mapping tests (FIX PASS 7, 2026-12-02).
//
// Defect pinned here (original audit #8, the last MAJOR): CameraStage
// drew landmarks across the full stage box while the <video> rendered
// with object-cover, so whenever the stream aspect differed from the
// box aspect the skeleton drifted off the hand — on desktop (640x480
// stream in a 16:9 stage) by up to ~10% of the stage height, with
// landmarks in the cropped bands drawn over empty space.
//
// The mapping under test is lib/vision/cover: cover scale =
// max(boxW/streamW, boxH/streamH), visible source region centered.

import { describe, expect, it } from 'vitest';
import { coverPoint, coverTransform, modelPointToBox } from '../../src/lib/vision/cover';

describe('coverTransform / coverPoint', () => {
  it('(a) 640x480 stream in a 1280x720 (16:9) box crops top/bottom symmetrically', () => {
    const t = coverTransform(640, 480, 1280, 720);
    // scale = max(1280/640, 720/480) = max(2, 1.5) = 2; the scaled
    // stream is 1280x960, so (960 - 720) / 2 = 120 box px crop per side.
    expect(t.scale).toBeCloseTo(2, 10);
    expect(t.cropX).toBeCloseTo(0, 10);
    expect(t.cropY).toBeCloseTo(120, 10);

    const map = (x: number, y: number) => coverPoint(t, 640, 480, 1280, 720, x, y);
    // The audit's example: y = 0.20 in the source appears at 10% of
    // stage height in the cover-rendered video.
    expect(map(0.5, 0.2).bx).toBeCloseTo(0.5, 10);
    expect(map(0.5, 0.2).by).toBeCloseTo(0.1, 10);
    // Center stays center.
    expect(map(0.5, 0.5).bx).toBeCloseTo(0.5, 10);
    expect(map(0.5, 0.5).by).toBeCloseTo(0.5, 10);
    // Source top edge is inside the cropped band: negative box y.
    expect(map(0.5, 0).by).toBeCloseTo(-1 / 6, 10);
    expect(map(0.5, 0).by).toBeLessThan(0);
    // Bottom edge symmetrically beyond the box.
    expect(map(0.5, 1).by).toBeCloseTo(7 / 6, 10);
    expect(map(0.5, 1).by).toBeGreaterThan(1);
    // Width fits exactly: x is the identity.
    expect(map(0, 0.5).bx).toBeCloseTo(0, 10);
    expect(map(1, 0.5).bx).toBeCloseTo(1, 10);
  });

  it('(b) matching aspects are the identity mapping', () => {
    for (const [sw, sh, bw, bh] of [
      [640, 480, 800, 600], // 4:3 into 4:3 (mobile stage)
      [1280, 720, 640, 360], // 16:9 into 16:9
      [640, 480, 640, 480], // exact size
    ] as const) {
      const t = coverTransform(sw, sh, bw, bh);
      expect(t.cropX).toBeCloseTo(0, 10);
      expect(t.cropY).toBeCloseTo(0, 10);
      for (const [x, y] of [
        [0, 0],
        [0.2, 0.85],
        [0.5, 0.5],
        [1, 1],
      ] as const) {
        const p = coverPoint(t, sw, sh, bw, bh, x, y);
        expect(p.bx).toBeCloseTo(x, 10);
        expect(p.by).toBeCloseTo(y, 10);
      }
    }
  });

  it('(c) portrait stream into a landscape box: width fits, height crops symmetrically', () => {
    // 480x640 stream, 1280x720 box: scale = max(1280/480, 720/640) = 8/3,
    // scaled stream is 1280 x 5120/3, so width fits exactly and height
    // overflows — the crop moves to the vertical axis.
    const t = coverTransform(480, 640, 1280, 720);
    expect(t.scale).toBeCloseTo(8 / 3, 10);
    expect(t.cropX).toBeCloseTo(0, 10);
    expect(t.cropY).toBeCloseTo(1480 / 3, 10);

    const map = (x: number, y: number) => coverPoint(t, 480, 640, 1280, 720, x, y);
    expect(map(0.5, 0.5).bx).toBeCloseTo(0.5, 10);
    expect(map(0.5, 0.5).by).toBeCloseTo(0.5, 10);
    expect(map(0, 0.5).bx).toBeCloseTo(0, 10);
    expect(map(1, 0.5).bx).toBeCloseTo(1, 10);
    expect(map(0.5, 0).by).toBeLessThan(0);
    expect(map(0.5, 1).by).toBeGreaterThan(1);
  });

  it('(c) landscape stream into a portrait box crops left/right symmetrically', () => {
    // 640x480 stream, 360x640 box: scale = max(360/640, 640/480) = 4/3,
    // scaled stream is 2560/3 x 640, so height fits exactly and width
    // overflows: cropX = 740/3 box px per side, and the visible source
    // window is x in [740/2560, 1 - 740/2560] = [0.2890625, 0.7109375].
    const t = coverTransform(640, 480, 360, 640);
    expect(t.scale).toBeCloseTo(4 / 3, 10);
    expect(t.cropX).toBeCloseTo(740 / 3, 10);
    expect(t.cropY).toBeCloseTo(0, 10);

    const map = (x: number, y: number) => coverPoint(t, 640, 480, 360, 640, x, y);
    expect(map(0.5, 0.5).bx).toBeCloseTo(0.5, 10);
    expect(map(0.5, 0.5).by).toBeCloseTo(0.5, 10);
    expect(map(0, 0.5).bx).toBeLessThan(0);
    expect(map(1, 0.5).bx).toBeGreaterThan(1);
    // Edges of the visible source window land exactly on the box edges.
    expect(map(0.2890625, 0.5).bx).toBeCloseTo(0, 10);
    expect(map(0.7109375, 0.5).bx).toBeCloseTo(1, 10);
    // Height fits exactly: y is the identity.
    expect(map(0.5, 0).by).toBeCloseTo(0, 10);
    expect(map(0.5, 1).by).toBeCloseTo(1, 10);
  });

  it('degenerate sizes yield the identity transform, never NaN', () => {
    const t = coverTransform(0, 480, 1280, 720);
    expect(t).toEqual({ scale: 1, cropX: 0, cropY: 0 });
    const p = coverPoint(t, 0, 480, 1280, 720, 0.5, 0.5);
    expect(Number.isFinite(p.bx)).toBe(true);
    expect(Number.isFinite(p.by)).toBe(true);
  });
});

describe('modelPointToBox (mirror flip composed with the cover crop)', () => {
  it('(d) a model-space landmark lands where the mirrored video shows that hand point', () => {
    // Scenario: 640x480 stream in a 1280x720 stage. A point of the
    // user's hand sits at image-space (0.30, 0.20). Under object-cover
    // it renders at box-normalized (0.30, 0.10) (case (a) above), and
    // because the video is CSS-mirrored it appears on screen at
    // (1 - 0.30, 0.10) = (0.70, 0.10) of the stage.
    //
    // The tracker hands us that point in model space: (1 - 0.30,
    // 1 - 0.20) = (0.70, 0.80). modelPointToBox must return the
    // canvas-bitmap position (0.30, 0.10): the canvas carries the same
    // CSS mirror as the video, so on screen the skeleton point lands
    // at (0.70, 0.10) too — exactly on the hand.
    const p = modelPointToBox(0.7, 0.8, 640, 480, 1280, 720);
    expect(p.bx).toBeCloseTo(0.3, 10);
    expect(p.by).toBeCloseTo(0.1, 10);
    // Screen position after the shared CSS mirror: (1 - bx, by).
    expect(1 - p.bx).toBeCloseTo(0.7, 10);
    expect(p.by).toBeCloseTo(0.1, 10);
  });

  it('(d) composition equals coverPoint applied to the flipped point, for assorted geometries', () => {
    const geometries = [
      [640, 480, 1280, 720],
      [640, 480, 800, 600],
      [480, 640, 1280, 720],
      [640, 480, 360, 640],
    ] as const;
    const points = [
      [0.1, 0.9],
      [0.5, 0.5],
      [0.85, 0.15],
      [0, 1],
    ] as const;
    for (const [sw, sh, bw, bh] of geometries) {
      const t = coverTransform(sw, sh, bw, bh);
      for (const [x, y] of points) {
        const composed = modelPointToBox(x, y, sw, sh, bw, bh);
        const manual = coverPoint(t, sw, sh, bw, bh, 1 - x, 1 - y);
        expect(composed.bx).toBeCloseTo(manual.bx, 12);
        expect(composed.by).toBeCloseTo(manual.by, 12);
      }
    }
  });

  it('(d) with matching aspects the composition reduces to the Pass 1 mirror point', () => {
    // 4:3 into 4:3 (mobile): no crop, so a model landmark must map to
    // exactly (1 - x, 1 - y) as it did before this pass.
    const p = modelPointToBox(0.7, 0.8, 640, 480, 800, 600);
    expect(p.bx).toBeCloseTo(0.3, 10);
    expect(p.by).toBeCloseTo(0.2, 10);
  });
});
