// Learn-mode progress in localStorage: passes per sign/letter id.
// Pass = a practice score >= 80 (spec 5.3); 3 passes = mastered.
const KEY = 'echohands:learn-progress';

export function loadProgress(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function recordPass(id: string): Record<string, number> {
  const next = { ...loadProgress(), [id]: (loadProgress()[id] ?? 0) + 1 };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // blocked storage: progress just will not persist
  }
  return next;
}

export function masteryDots(id: string, progress: Record<string, number>): number {
  return Math.min(3, progress[id] ?? 0);
}
