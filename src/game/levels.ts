import {
  BOARD_TOP,
  BUBBLE_R,
  COLS_EVEN,
  COLS_ODD,
  DIAMETER,
  MAX_ROWS,
  ROW_H,
  TOTAL_LEVELS,
} from './constants';
import { getTodayDateKey } from './storage';
import { BubbleItem, LevelConfig, PortalPair, ThemeId } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function maxColsForRow(row: number): number {
  return row % 2 === 0 ? COLS_EVEN : COLS_ODD;
}

export function createEmptyGrid(): (BubbleItem | null)[][] {
  const grid: (BubbleItem | null)[][] = [];
  for (let r = 0; r < MAX_ROWS; r++) {
    grid.push(new Array<BubbleItem | null>(maxColsForRow(r)).fill(null));
  }
  return grid;
}

export function getThemeForLevel(levelId: number): ThemeId {
  if (levelId <= 0) return 'night';
  const block = Math.floor((levelId - 1) / 5) % 4;
  const order: ThemeId[] = ['ocean', 'sunset', 'night', 'candy'];
  return order[block];
}

const WORLD_TITLES: Record<ThemeId, string[]> = {
  ocean: ['Coral Shallow', 'Tidal Drift', 'Reef Maze', 'Pearl Surge', 'Kraken Core'],
  sunset: ['Amber Waves', 'Horizon Arch', 'Tropic Glow', 'Crimson Tide', 'Solar Leviathan'],
  night: ['Starlight Bay', 'Moonlit Reef', 'Nebula Drift', 'Eclipse Gate', 'Abyssal Titan'],
  candy: ['Sugar Splash', 'Berry Swirl', 'Mint Cascade', 'Fizz Fortress', 'Gummy Colossus'],
};

function getLevelName(levelId: number, theme: ThemeId): string {
  const idx = (levelId - 1) % 5;
  const base = WORLD_TITLES[theme][idx];
  return levelId % 5 === 0 ? `Boss: ${base}` : base;
}

function getSlotXY(r: number, c: number): { x: number; y: number } {
  const offsetX = r % 2 === 1 ? BUBBLE_R : 0;
  return {
    x: 12 + BUBBLE_R + offsetX + c * DIAMETER,
    y: BOARD_TOP + BUBBLE_R + r * ROW_H,
  };
}

function makePortalPair(levelId: number, isBoss: boolean): PortalPair {
  if (isBoss) {
    return {
      a: { x: 76, y: 458, radius: 22, color: 'blue' },
      b: { x: 366, y: 412, radius: 22, color: 'orange' },
    };
  }
  const flip = levelId % 2 === 0;
  return {
    a: { x: flip ? 84 : 358, y: 454, radius: 22, color: 'blue' },
    b: { x: flip ? 358 : 84, y: 392, radius: 22, color: 'orange' },
  };
}

export function generateLevel(levelId: number): LevelConfig {
  const clampedId = Math.max(1, Math.min(TOTAL_LEVELS, levelId));
  const rng = mulberry32(0x9e3779b9 ^ (clampedId * 2654435761));
  const theme = getThemeForLevel(clampedId);
  const isBoss = clampedId % 5 === 0;

  // Color progression: 5 bright colors on Lv 1-6, 6th color introduced on Lv 7+
  const colorCount = clampedId >= 7 ? 6 : 5;

  const rows = isBoss
    ? Math.min(6 + Math.floor(clampedId / 10), 8)
    : Math.min(4 + Math.floor((clampedId - 1) / 3), 10);

  const waterRiseSpeed = Number((1.55 + clampedId * 0.13).toFixed(2));
  const missSurge = Math.round(11 + clampedId * 0.35);

  // Wind twist: introduced on Level 6, appears on selected levels from 6 onward
  const hasWind =
    clampedId === 6 ||
    (clampedId >= 9 && !isBoss && clampedId % 3 === 0) ||
    clampedId === 20 ||
    clampedId === 30;
  let windAccel = 0;
  if (hasWind) {
    const dir = clampedId % 2 === 0 ? 1 : -1;
    const mag = 135 + Math.min(clampedId * 4, 105);
    windAccel = dir * mag;
  }

  // Portals twist: introduced on Level 10, appears on selected levels from 10 onward
  const hasPortals =
    clampedId === 10 ||
    clampedId === 11 ||
    (clampedId >= 13 && (clampedId % 4 === 1 || clampedId === 20 || clampedId === 25 || clampedId === 30));
  const portals = hasPortals ? makePortalPair(clampedId, isBoss) : null;

  // Ice bubbles twist: introduced on Level 8, appears on selected levels from 8 onward
  const hasIce =
    clampedId === 8 ||
    (clampedId >= 9 && (clampedId % 2 === 0 || clampedId >= 18));
  const iceChance = hasIce ? Math.min(0.16 + (clampedId - 8) * 0.008, 0.32) : 0;

  const bossTier = Math.floor(clampedId / 5); // 1..6
  const bossHp = isBoss ? 5 + bossTier * 3 : 0;
  const bossMoveAmp = isBoss && clampedId >= 15 ? Math.min(44 + bossTier * 7, 76) : 0;
  const bossMoveSpeed = isBoss && clampedId >= 15 ? 0.65 + bossTier * 0.1 : 0;

  const grid = createEmptyGrid();

  if (isBoss) {
    for (let r = 0; r < rows; r++) {
      const cols = maxColsForRow(r);
      for (let c = 0; c < cols; c++) {
        const centerDist = Math.abs(c - (cols - 1) / 2);
        if (r >= 1 && r <= 4 && centerDist < 2.2) continue;
        if (r === 5 && centerDist < 1.1) continue;
        if (r === 0 || rng() < 0.86) {
          const clusterColor = Math.floor(rng() * colorCount);
          const iced = r > 0 && hasIce && rng() < iceChance * 0.7;
          grid[r][c] = {
            color: clusterColor,
            kind: 'normal',
            iceStage: iced ? 2 : 0,
          };
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      const cols = maxColsForRow(r);
      for (let c = 0; c < cols - 1; c++) {
        if (grid[r][c] && grid[r][c + 1] && rng() < 0.45) {
          grid[r][c + 1]!.color = grid[r][c]!.color;
        }
      }
    }
  } else {
    const patternType = (clampedId - 1) % 6;
    for (let r = 0; r < rows; r++) {
      const cols = maxColsForRow(r);
      for (let c = 0; c < cols; c++) {
        let place = true;
        const centerDist = Math.abs(c - (cols - 1) / 2);

        if (patternType === 1 && r > 1) {
          place = centerDist >= Math.max(0, rows - 1 - r) * 0.65 || r < 2;
        } else if (patternType === 2 && r > 0) {
          place = !(r >= 2 && centerDist < 1.4);
        } else if (patternType === 3 && r > 1) {
          place = (r + c) % 4 !== 0;
        } else if (patternType === 4 && r > 0) {
          place = (r + Math.round(centerDist)) % 3 !== 2 || r === 0;
        } else if (patternType === 5 && r > 1) {
          place = rng() > 0.18;
        }

        if (r === 0) place = true;

        // Ensure portals never overlap initial bubbles
        if (place && portals) {
          const xy = getSlotXY(r, c);
          if (
            Math.hypot(xy.x - portals.a.x, xy.y - portals.a.y) < 56 ||
            Math.hypot(xy.x - portals.b.x, xy.y - portals.b.y) < 56
          ) {
            place = false;
          }
        }

        if (place) {
          const clusterChance = Math.max(0.22, 0.72 - clampedId * 0.015);
          let color = Math.floor(rng() * colorCount);
          if (c > 0 && grid[r][c - 1] && rng() < clusterChance) {
            color = grid[r][c - 1]!.color;
          } else if (
            r > 0 &&
            grid[r - 1][Math.min(c, maxColsForRow(r - 1) - 1)] &&
            rng() < clusterChance * 0.8
          ) {
            color = grid[r - 1][Math.min(c, maxColsForRow(r - 1) - 1)]!.color;
          }
          const iced = r > 0 && hasIce && rng() < iceChance;
          grid[r][c] = {
            color,
            kind: 'normal',
            iceStage: iced ? 2 : 0,
          };
        }
      }
    }
  }

  let totalBubbles = 0;
  for (let r = 0; r < rows; r++) {
    for (const cell of grid[r]) {
      if (cell) totalBubbles++;
    }
  }
  const parShots = isBoss
    ? Math.max(14, bossHp * 2 + 8)
    : Math.max(10, Math.round(totalBubbles * 0.42));

  return {
    id: clampedId,
    isDaily: false,
    name: getLevelName(clampedId, theme),
    theme,
    rows,
    colorCount,
    waterRiseSpeed,
    missSurge,
    windAccel,
    portals,
    isBoss,
    bossHp,
    bossMoveAmp,
    bossMoveSpeed,
    parShots,
    grid,
  };
}

export function generateDailyLevel(dateKey = getTodayDateKey()): LevelConfig {
  const seed = hashString(`bubble-storm-daily-${dateKey}`);
  const rng = mulberry32(seed);
  const themes: ThemeId[] = ['ocean', 'sunset', 'night', 'candy'];
  const theme = themes[seed % themes.length];
  const colorCount = 6;
  const rows = 8;
  const grid = createEmptyGrid();

  const hasWind = seed % 2 === 0;
  const windAccel = hasWind ? ((seed % 4 === 0 ? 1 : -1) * 165) : 0;
  const hasPortals = seed % 3 !== 0;
  const portals = hasPortals ? makePortalPair(seed, false) : null;

  for (let r = 0; r < rows; r++) {
    const cols = maxColsForRow(r);
    const half = Math.ceil(cols / 2);
    for (let c = 0; c < half; c++) {
      const mirrorC = cols - 1 - c;
      let keep = r === 0 || (r > 1 && (r + c) % 5 !== 0 && rng() > 0.14) || r <= 1;

      if (keep && portals) {
        const xy = getSlotXY(r, c);
        const mxy = getSlotXY(r, mirrorC);
        if (
          Math.hypot(xy.x - portals.a.x, xy.y - portals.a.y) < 56 ||
          Math.hypot(xy.x - portals.b.x, xy.y - portals.b.y) < 56 ||
          Math.hypot(mxy.x - portals.a.x, mxy.y - portals.a.y) < 56 ||
          Math.hypot(mxy.x - portals.b.x, mxy.y - portals.b.y) < 56
        ) {
          keep = false;
        }
      }

      if (keep) {
        let color = Math.floor(rng() * colorCount);
        if (c > 0 && grid[r][c - 1] && rng() < 0.42) {
          color = grid[r][c - 1]!.color;
        }
        const iced = r > 1 && rng() < 0.16;
        grid[r][c] = { color, kind: 'normal', iceStage: iced ? 2 : 0 };
        grid[r][mirrorC] = { color, kind: 'normal', iceStage: iced ? 2 : 0 };
      }
    }
  }

  let totalBubbles = 0;
  for (let r = 0; r < rows; r++) {
    for (const cell of grid[r]) {
      if (cell) totalBubbles++;
    }
  }

  return {
    id: 0,
    isDaily: true,
    dailyDateKey: dateKey,
    name: `Daily · ${dateKey}`,
    theme,
    rows,
    colorCount,
    waterRiseSpeed: 2.85,
    missSurge: 15,
    windAccel,
    portals,
    isBoss: false,
    bossHp: 0,
    bossMoveAmp: 0,
    bossMoveSpeed: 0,
    parShots: Math.max(16, Math.round(totalBubbles * 0.4)),
    grid,
  };
}
