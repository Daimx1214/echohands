// User preferences in localStorage — spec 5.3/10.2. Corrupt or blocked
// storage resets to defaults instead of crashing (spec 9.5 edge case).
export interface Prefs {
  emergencyPhone: string;
  theme: 'system' | 'light' | 'dark';
  captionSize: 28 | 40 | 56;
  smartSentences: boolean;
  skeletonVisible: boolean;
  avatarSpeed: 0.75 | 1 | 1.25;
  contextRole: 'general' | 'doctor' | 'pharmacy' | 'school';
}

export const DEFAULT_PREFS: Prefs = {
  emergencyPhone: '',
  theme: 'system',
  captionSize: 40,
  smartSentences: true,
  skeletonVisible: true,
  avatarSpeed: 1,
  contextRole: 'general',
};

const KEY = 'echohands:prefs';

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Blocked storage: settings simply will not persist.
  }
}
