export type SpecialType = 'bomb' | 'rainbow' | 'lightning' | 'freeze' | 'magnet';

export type BubbleKind = 'normal' | SpecialType;

export type ThemeId = 'ocean' | 'sunset' | 'night' | 'candy';

export type TwistTipId =
  | 'water'
  | 'boss'
  | 'wind'
  | 'ice'
  | 'portal'
  | 'storm'
  | 'magnet';

export type ScreenState =
  | 'MENU'
  | 'LEVEL_SELECT'
  | 'SHOP'
  | 'SETTINGS'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_COMPLETE'
  | 'GAME_OVER';

export interface BubbleItem {
  color: number; // 0..5 for normal & magnet; -1 for bomb/rainbow/lightning/freeze
  kind: BubbleKind;
  iceStage?: 0 | 1 | 2; // 0 = normal, 1 = cracked ice (1 more match pops), 2 = solid ice (2 matches needed)
}

export interface PortalNode {
  x: number;
  y: number;
  radius: number;
  color: 'blue' | 'orange';
}

export interface PortalPair {
  a: PortalNode;
  b: PortalNode;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bubble: BubbleItem;
  portalCooldown: number;
}

export interface FallingBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  bubble: BubbleItem;
  splashed: boolean;
}

export interface MagnetPullBubble {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  bubble: BubbleItem;
  progress: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface LightningFlash {
  y: number;
  alpha: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface BossState {
  x: number;
  y: number;
  baseX: number;
  radius: number;
  weakRadius: number;
  weakOffsetY: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  pulsePhase: number;
  moveAmp: number;
  moveSpeed: number;
}

export interface LevelConfig {
  id: number; // 1..30, or 0 for Daily
  isDaily: boolean;
  dailyDateKey?: string;
  name: string;
  theme: ThemeId;
  rows: number;
  colorCount: number; // 5 or 6
  waterRiseSpeed: number; // px per second
  missSurge: number; // px surge when shot pops nothing
  windAccel: number; // px/s^2 horizontal wind acceleration (0 = calm)
  portals: PortalPair | null;
  isBoss: boolean;
  bossHp: number;
  bossMoveAmp: number;
  bossMoveSpeed: number;
  parShots: number;
  grid: (BubbleItem | null)[][];
}

export interface HudSnapshot {
  score: number;
  bestScore: number;
  coinsEarned: number;
  levelId: number;
  levelName: string;
  isDaily: boolean;
  isBoss: boolean;
  bossHp: number;
  bossMaxHp: number;
  waterPercent: number; // 0..100
  isDanger: boolean;
  freezeRemaining: number; // seconds
  stormCharge: number; // 0..100
  stormRemaining: number; // seconds
  windAccel: number;
  longAimActive: boolean;
  comboCount: number;
  shotsFired: number;
  currentBubble: BubbleItem;
  nextBubble: BubbleItem;
  theme: ThemeId;
}

export interface EndSummary {
  won: boolean;
  score: number;
  bestScore: number;
  coinsEarned: number;
  stars: number; // 0..3
  shotsFired: number;
  bubblesPopped: number;
  maxCombo: number;
  reason: string;
  isDaily: boolean;
  levelId: number;
}

export interface ShopInventory {
  extraBombs: number;
  extraFreezes: number;
  longAimPasses: number;
}

export interface SavedProgress {
  bestScore: number;
  coins: number;
  unlockedLevel: number;
  levelStars: Record<number, number>;
  levelBestScores: Record<number, number>;
  dailyBestScores: Record<string, number>;
  inventory: ShopInventory;
  seenTips: Partial<Record<TwistTipId, boolean>>;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}
