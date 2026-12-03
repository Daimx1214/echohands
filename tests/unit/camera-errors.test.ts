import { describe, expect, it } from 'vitest';
import { cameraStartHint } from '../../src/hooks/useHandTracking';

// The camera-error banner must name the REAL cause. Regression: the old
// copy always blamed "another app may be using it", even on machines
// with no camera at all (NotFoundError).
describe('cameraStartHint', () => {
  it('says no camera exists for NotFoundError instead of blaming another app', () => {
    const hint = cameraStartHint('NotFoundError');
    expect(hint).toContain('No camera was found');
    expect(hint).not.toContain('Another app');
  });

  it('blames a busy camera only for NotReadableError / TrackStartError', () => {
    expect(cameraStartHint('NotReadableError')).toContain('Another app may be using it');
    expect(cameraStartHint('TrackStartError')).toContain('Another app may be using it');
  });

  it('covers settings and interruption failures', () => {
    expect(cameraStartHint('OverconstrainedError')).toContain('did not accept');
    expect(cameraStartHint('AbortError')).toContain('interrupted');
  });

  it('falls back to a neutral glitch message for unknown or missing names', () => {
    expect(cameraStartHint(null)).toBe('The camera may have glitched.');
    expect(cameraStartHint('SomethingElseError')).toBe('The camera may have glitched.');
  });
});
