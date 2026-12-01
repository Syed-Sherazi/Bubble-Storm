import { ThemeId } from './types';

export const CANVAS_W = 442;
export const CANVAS_H = 740;

export const BOARD_LEFT = 12;
export const BOARD_RIGHT = 430;
export const BOARD_TOP = 14;
export const BOARD_WIDTH = BOARD_RIGHT - BOARD_LEFT; // 418

export const COLS_EVEN = 11;
export const COLS_ODD = 10;
export const MAX_ROWS = 19;

export const BUBBLE_R = 19;
export const DIAMETER = BUBBLE_R * 2; // 38
export const ROW_H = BUBBLE_R * Math.sqrt(3); // ~32.909

export const CANNON_X = CANVAS_W / 2; // 221
export const CANNON_Y = 668;
export const DANGER_LINE_Y = 616;
export const WATER_START_Y = 724;

export const PROJECTILE_SPEED = 1180;
export const FREEZE_DURATION = 8.0; // seconds
export const STORM_DURATION = 10.0; // seconds
export const STORM_MAX = 100;
export const TOTAL_LEVELS = 30;

export const SHOP_PRICES = {
  bomb: 45,
  freeze: 35,
  longAim: 30,
} as const;

export interface BubblePalette {
  name: string;
  light: string;
  mid: string;
  dark: string;
  rim: string;
  particle: string;
}

export const BUBBLE_COLORS: BubblePalette[] = [
  {
    name: 'Ruby',
    light: '#ffb3c4',
    mid: '#ff2e58',
    dark: '#9e0b2a',
    rim: '#ffd6e0',
    particle: '#ff476c',
  },
  {
    name: 'Cobalt',
    light: '#a8cbff',
    mid: '#2868ff',
    dark: '#0c309e',
    rim: '#d4e5ff',
    particle: '#4784ff',
  },
  {
    name: 'Emerald',
    light: '#a6ffd2',
    mid: '#14d673',
    dark: '#06733b',
    rim: '#d4ffea',
    particle: '#2ae888',
  },
  {
    name: 'Amber',
    light: '#fff2a6',
    mid: '#ffb814',
    dark: '#a86400',
    rim: '#fff8cf',
    particle: '#ffc938',
  },
  {
    name: 'Violet',
    light: '#deb5ff',
    mid: '#9f42ff',
    dark: '#4d1199',
    rim: '#efd9ff',
    particle: '#b366ff',
  },
  {
    name: 'Aqua',
    light: '#b8fbff',
    mid: '#00d9f5',
    dark: '#006e8a',
    rim: '#dbfeff',
    particle: '#2be7ff',
  },
];

export interface ThemePalette {
  name: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  railColor: string;
  waterTop: string;
  waterBottom: string;
  waterCrest: string;
  accentHex: string;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  ocean: {
    name: 'Ocean Reef',
    bgTop: '#061a38',
    bgMid: '#0d3666',
    bgBottom: '#082040',
    railColor: 'rgba(56, 189, 248, 0.25)',
    waterTop: 'rgba(14, 165, 233, 0.56)',
    waterBottom: 'rgba(3, 105, 161, 0.85)',
    waterCrest: 'rgba(186, 230, 253, 0.88)',
    accentHex: '#38bdf8',
  },
  sunset: {
    name: 'Sunset Lagoon',
    bgTop: '#2a0e36',
    bgMid: '#782248',
    bgBottom: '#33122b',
    railColor: 'rgba(251, 146, 60, 0.28)',
    waterTop: 'rgba(244, 114, 182, 0.50)',
    waterBottom: 'rgba(157, 23, 77, 0.82)',
    waterCrest: 'rgba(254, 215, 170, 0.88)',
    accentHex: '#fb923c',
  },
  night: {
    name: 'Night Sky',
    bgTop: '#050818',
    bgMid: '#131d47',
    bgBottom: '#090f29',
    railColor: 'rgba(129, 140, 248, 0.28)',
    waterTop: 'rgba(59, 130, 246, 0.50)',
    waterBottom: 'rgba(30, 58, 138, 0.84)',
    waterCrest: 'rgba(199, 210, 254, 0.85)',
    accentHex: '#818cf8',
  },
  candy: {
    name: 'Candy World',
    bgTop: '#361047',
    bgMid: '#6b2170',
    bgBottom: '#2d1140',
    railColor: 'rgba(244, 114, 182, 0.30)',
    waterTop: 'rgba(232, 121, 249, 0.50)',
    waterBottom: 'rgba(134, 25, 143, 0.84)',
    waterCrest: 'rgba(251, 207, 232, 0.90)',
    accentHex: '#f472b6',
  },
};
