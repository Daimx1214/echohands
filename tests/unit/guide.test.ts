import { describe, expect, it } from 'vitest';
import {
  GUIDE_SEEN_KEY,
  guideSeen,
  markGuideSeen,
  shouldShowGuide,
  type GuideStorage,
} from '../../src/lib/guide';

class FakeStorage implements GuideStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

const throwingStorage: GuideStorage = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
};

describe('first-run guide visibility', () => {
  it('shows on a first visit (never dismissed, not forced)', () => {
    const s = new FakeStorage();
    expect(guideSeen(s)).toBe(false);
    expect(shouldShowGuide(guideSeen(s), false)).toBe(true);
  });

  it('stays hidden after dismissal', () => {
    const s = new FakeStorage();
    markGuideSeen(s);
    expect(guideSeen(s)).toBe(true);
    expect(shouldShowGuide(guideSeen(s), false)).toBe(false);
  });

  it('the deep link (?guide=1) reopens it even after dismissal', () => {
    const s = new FakeStorage();
    markGuideSeen(s);
    expect(shouldShowGuide(guideSeen(s), true)).toBe(true);
  });

  it('records the dismissal under the namespaced key only', () => {
    const s = new FakeStorage();
    markGuideSeen(s);
    expect(s.getItem(GUIDE_SEEN_KEY)).toBe('1');
    expect(s.getItem('guide-seen')).toBeNull();
  });

  it('an unrelated stored value does not count as seen', () => {
    const s = new FakeStorage();
    s.setItem(GUIDE_SEEN_KEY, 'yes');
    expect(guideSeen(s)).toBe(false);
  });

  it('blocked storage degrades: unseen, and marking never throws', () => {
    expect(guideSeen(throwingStorage)).toBe(false);
    expect(() => markGuideSeen(throwingStorage)).not.toThrow();
    expect(shouldShowGuide(guideSeen(throwingStorage), false)).toBe(true);
  });

  it('missing storage (non-browser) degrades the same way', () => {
    expect(guideSeen(null)).toBe(false);
    expect(() => markGuideSeen(null)).not.toThrow();
  });
});
