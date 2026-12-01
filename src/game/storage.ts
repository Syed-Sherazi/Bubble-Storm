import { SavedProgress } from './types';

const STORAGE_KEY = 'bubble_storm_save_v2';

const DEFAULT_PROGRESS: SavedProgress = {
  bestScore: 0,
  coins: 60, // Friendly starter coins so player can try the Shop early
  unlockedLevel: 1,
  levelStars: {},
  levelBestScores: {},
  dailyBestScores: {},
  inventory: {
    extraBombs: 1,
    extraFreezes: 1,
    longAimPasses: 0,
  },
  seenTips: {},
  soundEnabled: true,
  vibrationEnabled: true,
};

// In-memory fallback when localStorage is blocked or unavailable
let memoryFallback: SavedProgress = structuredCloneSafe(DEFAULT_PROGRESS);

function structuredCloneSafe(obj: SavedProgress): SavedProgress {
  return JSON.parse(JSON.stringify(obj)) as SavedProgress;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadProgress(): SavedProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredCloneSafe(memoryFallback);
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const inv = parsed.inventory;
    const merged: SavedProgress = {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? parsed.coins : 0,
      unlockedLevel:
        typeof parsed.unlockedLevel === 'number' && parsed.unlockedLevel >= 1
          ? parsed.unlockedLevel
          : 1,
      levelStars:
        parsed.levelStars && typeof parsed.levelStars === 'object' ? parsed.levelStars : {},
      levelBestScores:
        parsed.levelBestScores && typeof parsed.levelBestScores === 'object'
          ? parsed.levelBestScores
          : {},
      dailyBestScores:
        parsed.dailyBestScores && typeof parsed.dailyBestScores === 'object'
          ? parsed.dailyBestScores
          : {},
      inventory: {
        extraBombs:
          inv && typeof inv.extraBombs === 'number' && inv.extraBombs >= 0 ? inv.extraBombs : 0,
        extraFreezes:
          inv && typeof inv.extraFreezes === 'number' && inv.extraFreezes >= 0
            ? inv.extraFreezes
            : 0,
        longAimPasses:
          inv && typeof inv.longAimPasses === 'number' && inv.longAimPasses >= 0
            ? inv.longAimPasses
            : 0,
      },
      seenTips:
        parsed.seenTips && typeof parsed.seenTips === 'object' ? parsed.seenTips : {},
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      vibrationEnabled:
        typeof parsed.vibrationEnabled === 'boolean' ? parsed.vibrationEnabled : true,
    };
    memoryFallback = structuredCloneSafe(merged);
    return merged;
  } catch {
    return structuredCloneSafe(memoryFallback);
  }
}

export function saveProgress(progress: SavedProgress): void {
  memoryFallback = structuredCloneSafe(progress);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or security errors silently
  }
}

export function resetAllProgress(keepSettings = true): SavedProgress {
  const current = loadProgress();
  const fresh: SavedProgress = {
    ...structuredCloneSafe(DEFAULT_PROGRESS),
    coins: 0,
    inventory: { extraBombs: 0, extraFreezes: 0, longAimPasses: 0 },
    soundEnabled: keepSettings ? current.soundEnabled : true,
    vibrationEnabled: keepSettings ? current.vibrationEnabled : true,
  };
  saveProgress(fresh);
  return fresh;
}
