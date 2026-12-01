// Global app state (zustand): user preferences, applied everywhere.
import { create } from 'zustand';
import { loadPrefs, savePrefs, type Prefs } from '../lib/storage/prefs';

interface AppState {
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  prefs: loadPrefs(),
  setPrefs: (patch) => {
    const next = { ...get().prefs, ...patch };
    savePrefs(next);
    applyTheme(next.theme);
    set({ prefs: next });
  },
}));

export function applyTheme(theme: Prefs['theme']): void {
  const root = document.documentElement;
  if (theme === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.dataset['theme'] = theme;
  }
}
