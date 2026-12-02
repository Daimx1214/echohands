// First-run guide visibility — same storage discipline as prefs.ts and
// the Converse message history: a namespaced localStorage key, and
// blocked/corrupt storage degrades gracefully instead of crashing
// (spec 9.5). The storage is injectable so the logic is unit-testable
// in Node, where there is no localStorage.
export const GUIDE_SEEN_KEY = 'echohands:guide-seen';

export interface GuideStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): GuideStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** True once the visitor has dismissed the guide on this device. */
export function guideSeen(storage: GuideStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Record the dismissal. If storage is blocked the guide will simply
 *  be offered again next visit — annoying, never fatal. */
export function markGuideSeen(storage: GuideStorage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(GUIDE_SEEN_KEY, '1');
  } catch {
    // Blocked storage: nothing to record.
  }
}

/**
 * The guide shows when the visitor has never dismissed it, OR when it
 * was explicitly requested — Home's "Try your first sign" deep link
 * passes ?guide=1 so a returning visitor can reopen it on demand.
 */
export function shouldShowGuide(seen: boolean, forceOpen: boolean): boolean {
  return forceOpen || !seen;
}
