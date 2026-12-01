import {
  BOARD_LEFT,
  BOARD_RIGHT,
  BOARD_TOP,
  BUBBLE_COLORS,
  BUBBLE_R,
  CANNON_X,
  CANNON_Y,
  DANGER_LINE_Y,
  DIAMETER,
  FREEZE_DURATION,
  MAX_ROWS,
  PROJECTILE_SPEED,
  ROW_H,
  STORM_DURATION,
  STORM_MAX,
  WATER_START_Y,
} from './constants';
import { createEmptyGrid, maxColsForRow } from './levels';
import { getSlotCenter, RenderState } from './renderer';
import { soundEngine } from './sound';
import {
  BossState,
  BubbleItem,
  EndSummary,
  FallingBubble,
  FloatingText,
  HudSnapshot,
  LevelConfig,
  LightningFlash,
  MagnetPullBubble,
  Particle,
  PortalPair,
  Projectile,
  SpecialType,
} from './types';

const SPECIAL_TYPES: SpecialType[] = ['bomb', 'rainbow', 'lightning', 'freeze', 'magnet'];

export class BubbleStormEngine {
  private level!: LevelConfig;
  private grid: (BubbleItem | null)[][] = createEmptyGrid();
  private boss: BossState | null = null;
  private portals: PortalPair | null = null;
  private projectile: Projectile | null = null;
  private falling: FallingBubble[] = [];
  private magnetPulling: MagnetPullBubble[] = [];
  private particles: Particle[] = [];
  private shockwaves: RenderState['shockwaves'] = [];
  private lightningFlashes: LightningFlash[] = [];
  private floatingTexts: FloatingText[] = [];
  private poppingCells: RenderState['poppingCells'] = [];

  private currentBubble: BubbleItem = { color: 0, kind: 'normal' };
  private nextBubble: BubbleItem = { color: 1, kind: 'normal' };

  private aimAngle = 0;
  private isAiming = false;
  private cannonRecoil = 0;
  private swapAnim = 0;

  private waterY = WATER_START_Y;
  private freezeRemaining = 0;
  private isDanger = false;

  private stormCharge = 0;
  private stormRemaining = 0;
  private longAimActive = false;

  private score = 0;
  private bestScore = 0;
  private coinsEarned = 0;
  private comboCount = 0;
  private maxCombo = 0;
  private shotsFired = 0;
  private bubblesPopped = 0;

  private time = 0;
  private timeScale = 1;
  private slowMoTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private ended = false;

  private onHudUpdate: (hud: HudSnapshot) => void;
  private onLevelEnd: (summary: EndSummary) => void;
  private onSpecialTriggered?: (kind: SpecialType | 'storm') => void;
  private lastHudEmit = 0;

  constructor(
    onHudUpdate: (hud: HudSnapshot) => void,
    onLevelEnd: (summary: EndSummary) => void,
    onSpecialTriggered?: (kind: SpecialType | 'storm') => void
  ) {
    this.onHudUpdate = onHudUpdate;
    this.onLevelEnd = onLevelEnd;
    this.onSpecialTriggered = onSpecialTriggered;
  }

  public startLevel(
    level: LevelConfig,
    bestScore: number,
    options?: { longAimActive?: boolean }
  ): void {
    this.level = level;
    this.bestScore = bestScore;
    this.grid = level.grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
    this.portals = level.portals
      ? { a: { ...level.portals.a }, b: { ...level.portals.b } }
      : null;

    this.projectile = null;
    this.falling = [];
    this.magnetPulling = [];
    this.particles = [];
    this.shockwaves = [];
    this.lightningFlashes = [];
    this.floatingTexts = [];
    this.poppingCells = [];

    this.aimAngle = 0;
    this.isAiming = false;
    this.cannonRecoil = 0;
    this.swapAnim = 0;

    this.waterY = WATER_START_Y;
    this.freezeRemaining = 0;
    this.isDanger = false;

    this.stormCharge = 0;
    this.stormRemaining = 0;
    this.longAimActive = Boolean(options?.longAimActive);
    soundEngine.setStormMode(false);

    this.score = 0;
    this.coinsEarned = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.shotsFired = 0;
    this.bubblesPopped = 0;
    this.time = 0;
    this.timeScale = 1;
    this.slowMoTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.ended = false;

    if (level.isBoss) {
      this.boss = {
        x: CANNON_X,
        baseX: CANNON_X,
        y: BOARD_TOP + 106,
        radius: 50,
        weakRadius: 23,
        weakOffsetY: 28,
        hp: level.bossHp,
        maxHp: level.bossHp,
        hitFlash: 0,
        pulsePhase: 0,
        moveAmp: level.bossMoveAmp,
        moveSpeed: level.bossMoveSpeed,
      };
    } else {
      this.boss = null;
    }

    this.currentBubble = this.pickNextBubble(false);
    this.nextBubble = this.pickNextBubble(false);
    this.emitHud(true);
  }

  public getNextPodCenter(): { x: number; y: number } {
    return { x: CANNON_X + 94, y: CANNON_Y + 14 };
  }

  public swapBubbles(): void {
    if (this.ended || this.projectile) return;
    const temp = this.currentBubble;
    this.currentBubble = this.nextBubble;
    this.nextBubble = temp;
    this.swapAnim = 1;
    soundEngine.playSwap();
    this.emitHud(true);
  }

  public activateStormMode(): boolean {
    if (this.ended || this.stormCharge < STORM_MAX || this.stormRemaining > 0) return false;
    this.stormCharge = 0;
    this.stormRemaining = STORM_DURATION;
    this.currentBubble = { color: -1, kind: 'rainbow' };
    this.nextBubble = { color: -1, kind: 'rainbow' };
    soundEngine.setStormMode(true);
    soundEngine.playStormActivate();
    this.triggerShake(5, 0.25);
    this.addFloatingText(CANNON_X, CANNON_Y - 76, 'STORM MODE!', '10s Rainbow Surge', '#fde047');
    this.emitHud(true);
    return true;
  }

  public equipShopBomb(): boolean {
    if (this.ended || this.projectile) return false;
    this.currentBubble = { color: -1, kind: 'bomb' };
    soundEngine.playSwap();
    this.addFloatingText(CANNON_X, CANNON_Y - 52, 'BOMB EQUIPPED!', undefined, '#fb923c');
    this.emitHud(true);
    return true;
  }

  public useShopFreeze(): boolean {
    if (this.ended) return false;
    this.activateFreeze(CANNON_X, CANNON_Y - 40);
    this.emitHud(true);
    return true;
  }

  public activateLongAim(): boolean {
    if (this.ended || this.longAimActive) return false;
    this.longAimActive = true;
    soundEngine.playSwap();
    this.addFloatingText(CANNON_X, CANNON_Y - 52, 'LONG AIM ACTIVE!', '5x Bounce Guide', '#38bdf8');
    this.emitHud(true);
    return true;
  }

  public setAimFromCanvasPoint(cx: number, cy: number, active: boolean): void {
    this.isAiming = active;
    if (cy > CANNON_Y - 14) {
      const dx = cx - CANNON_X;
      this.aimAngle = dx >= 0 ? 1.33 : -1.33;
      return;
    }
    const dx = cx - CANNON_X;
    const dy = CANNON_Y - cy;
    let angle = Math.atan2(dx, dy);
    const maxAngle = 1.34;
    if (angle < -maxAngle) angle = -maxAngle;
    if (angle > maxAngle) angle = maxAngle;
    this.aimAngle = angle;
  }

  public clearAiming(): void {
    this.isAiming = false;
  }

  public shoot(): void {
    if (this.ended || this.projectile) return;
    const vx = Math.sin(this.aimAngle) * PROJECTILE_SPEED;
    const vy = -Math.cos(this.aimAngle) * PROJECTILE_SPEED;

    this.projectile = {
      x: CANNON_X + Math.sin(this.aimAngle) * 28,
      y: CANNON_Y - Math.cos(this.aimAngle) * 28,
      vx,
      vy,
      bubble: { ...this.currentBubble },
      portalCooldown: 0,
    };

    this.cannonRecoil = 1;
    this.shotsFired += 1;
    soundEngine.playShoot();

    if (this.stormRemaining > 0) {
      this.currentBubble = { color: -1, kind: 'rainbow' };
      this.nextBubble = { color: -1, kind: 'rainbow' };
    } else {
      this.currentBubble = this.nextBubble;
      this.nextBubble = this.pickNextBubble(true);
      this.ensureValidColorsInQueue();
    }
    this.emitHud(true);
  }

  public update(rawDt: number): void {
    if (this.ended) {
      this.updateVfxOnly(rawDt);
      return;
    }

    const clampedDt = Math.min(rawDt, 0.05);

    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= clampedDt;
      this.timeScale = 0.42;
      if (this.slowMoTimer <= 0) {
        this.timeScale = 1;
      }
    } else {
      this.timeScale = 1;
    }

    const dt = clampedDt * this.timeScale;
    this.time += dt;

    if (this.cannonRecoil > 0) {
      this.cannonRecoil = Math.max(0, this.cannonRecoil - clampedDt * 7);
    }
    if (this.swapAnim > 0) {
      this.swapAnim = Math.max(0, this.swapAnim - clampedDt * 6);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
    }

    // Update Storm Mode countdown
    if (this.stormRemaining > 0) {
      this.stormRemaining = Math.max(0, this.stormRemaining - clampedDt);
      if (this.stormRemaining <= 0) {
        soundEngine.setStormMode(false);
        this.ensureValidColorsInQueue();
        this.emitHud(true);
      }
    }

    if (this.boss) {
      this.boss.pulsePhase += dt * 3.5;
      if (this.boss.hitFlash > 0) {
        this.boss.hitFlash = Math.max(0, this.boss.hitFlash - clampedDt * 4);
      }
      if (this.boss.moveAmp > 0) {
        this.boss.x =
          this.boss.baseX + Math.sin(this.time * this.boss.moveSpeed) * this.boss.moveAmp;
      }
    }

    if (this.freezeRemaining > 0) {
      this.freezeRemaining = Math.max(0, this.freezeRemaining - dt);
    } else {
      this.waterY -= this.level.waterRiseSpeed * dt;
    }

    if (this.projectile) {
      this.stepProjectile(dt);
    }

    this.updateVfxOnly(dt);
    this.checkDangerAndGameOver();

    if (this.time - this.lastHudEmit >= 0.065) {
      this.emitHud(false);
    }
  }

  private updateVfxOnly(dt: number): void {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const fb = this.falling[i];
      fb.vy += 980 * dt;
      fb.x += fb.vx * dt;
      fb.y += fb.vy * dt;
      fb.angle += fb.spin * dt;

      if (fb.x - BUBBLE_R < BOARD_LEFT) {
        fb.x = BOARD_LEFT + BUBBLE_R;
        fb.vx = Math.abs(fb.vx) * 0.75;
      } else if (fb.x + BUBBLE_R > BOARD_RIGHT) {
        fb.x = BOARD_RIGHT - BUBBLE_R;
        fb.vx = -Math.abs(fb.vx) * 0.75;
      }

      if (!fb.splashed && fb.y + BUBBLE_R >= this.waterY) {
        fb.splashed = true;
        fb.vy *= 0.45;
        this.spawnBurst(fb.x, this.waterY, '#bae6fd', 6);
        soundEngine.playSplash();
      }

      if (fb.y > WATER_START_Y + 60) {
        this.falling.splice(i, 1);
      }
    }

    for (let i = this.magnetPulling.length - 1; i >= 0; i--) {
      const mp = this.magnetPulling[i];
      mp.progress += dt * 6.5;
      if (mp.progress >= 1) {
        const pColor = BUBBLE_COLORS[Math.max(0, mp.bubble.color) % BUBBLE_COLORS.length].particle;
        this.spawnBurst(mp.targetX, mp.targetY, pColor, 8);
        this.magnetPulling.splice(i, 1);
      }
    }

    for (let i = this.poppingCells.length - 1; i >= 0; i--) {
      const pc = this.poppingCells[i];
      pc.progress += dt * 8.5;
      if (pc.progress >= 1) {
        this.poppingCells.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 320 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 11);
      sw.alpha -= dt * 2.8;
      if (sw.alpha <= 0) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.lightningFlashes.length - 1; i >= 0; i--) {
      const lf = this.lightningFlashes[i];
      lf.alpha -= dt * 3.4;
      if (lf.alpha <= 0) {
        this.lightningFlashes.splice(i, 1);
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private stepProjectile(dt: number): void {
    const p = this.projectile;
    if (!p) return;

    const fixedSubDt = 0.004;
    let remaining = dt;

    while (remaining > 0.00001) {
      const subDt = Math.min(fixedSubDt, remaining);
      remaining -= subDt;

      // Apply Wind sideways acceleration
      if (this.level.windAccel !== 0) {
        p.vx += this.level.windAccel * subDt;
      }

      p.x += p.vx * subDt;
      p.y += p.vy * subDt;
      if (p.portalCooldown > 0) {
        p.portalCooldown = Math.max(0, p.portalCooldown - subDt);
      }

      // Wall bounce
      if (p.x - BUBBLE_R <= BOARD_LEFT) {
        p.x = BOARD_LEFT + BUBBLE_R;
        p.vx = Math.abs(p.vx);
        soundEngine.playBounce();
      } else if (p.x + BUBBLE_R >= BOARD_RIGHT) {
        p.x = BOARD_RIGHT - BUBBLE_R;
        p.vx = -Math.abs(p.vx);
        soundEngine.playBounce();
      }

      // Portal check
      if (this.portals && p.portalCooldown <= 0) {
        const hitA =
          Math.hypot(p.x - this.portals.a.x, p.y - this.portals.a.y) <=
          this.portals.a.radius + 4;
        const hitB =
          Math.hypot(p.x - this.portals.b.x, p.y - this.portals.b.y) <=
          this.portals.b.radius + 4;

        if (hitA || hitB) {
          const entry = hitA ? this.portals.a : this.portals.b;
          const exit = hitA ? this.portals.b : this.portals.a;
          const speed = Math.hypot(p.vx, p.vy) || 1;
          const ux = p.vx / speed;
          const uy = p.vy / speed;

          this.spawnBurst(entry.x, entry.y, entry.color === 'blue' ? '#38bdf8' : '#fb923c', 12);
          this.spawnBurst(exit.x, exit.y, exit.color === 'blue' ? '#38bdf8' : '#fb923c', 12);
          soundEngine.playPortal();

          p.x = exit.x + ux * (exit.radius + 8);
          p.y = exit.y + uy * (exit.radius + 8);
          p.portalCooldown = 0.22;
        }
      }

      // Boss collision check
      if (this.boss) {
        const weakX = this.boss.x;
        const weakY = this.boss.y + this.boss.weakOffsetY;
        if (Math.hypot(p.x - weakX, p.y - weakY) <= BUBBLE_R + this.boss.weakRadius) {
          this.handleBossWeakSpotHit(p);
          return;
        }

        if (Math.hypot(p.x - this.boss.x, p.y - this.boss.y) <= BUBBLE_R + this.boss.radius * 0.86) {
          if (p.bubble.kind === 'bomb' || p.bubble.kind === 'lightning') {
            this.handleBossWeakSpotHit(p);
            return;
          }
          if (p.bubble.kind === 'freeze') {
            this.activateFreeze(p.x, p.y);
            this.projectile = null;
            return;
          }
          this.spawnBurst(p.x, p.y, '#f472b6', 10);
          this.addFloatingText(this.boss.x, this.boss.y + 72, 'AIM AT CORE!', undefined, '#fde047');
          soundEngine.playBounce();
          this.projectile = null;
          this.comboCount = 0;
          if (this.freezeRemaining <= 0) {
            this.waterY -= this.level.missSurge * 0.65;
          }
          this.emitHud(true);
          return;
        }
      }

      // Ceiling collision
      if (p.y - BUBBLE_R <= BOARD_TOP) {
        p.y = BOARD_TOP + BUBBLE_R;
        this.landProjectile(p, null);
        return;
      }

      // Grid bubble collision
      const hitCell = this.findCollidingBubble(p.x, p.y);
      if (hitCell) {
        this.landProjectile(p, hitCell);
        return;
      }
    }
  }

  private findCollidingBubble(x: number, y: number): { row: number; col: number } | null {
    const threshold = BUBBLE_R * 1.82;
    let best: { row: number; col: number; dist: number } | null = null;

    for (let r = 0; r < MAX_ROWS; r++) {
      const cols = maxColsForRow(r);
      for (let c = 0; c < cols; c++) {
        if (!this.grid[r][c]) continue;
        const pos = getSlotCenter(r, c);
        const dist = Math.hypot(x - pos.x, y - pos.y);
        if (dist <= threshold && (!best || dist < best.dist)) {
          best = { row: r, col: c, dist };
        }
      }
    }
    return best ? { row: best.row, col: best.col } : null;
  }

  private getNeighbors(row: number, col: number): { row: number; col: number }[] {
    const even = row % 2 === 0;
    const offsets = even
      ? [
          [0, -1],
          [0, 1],
          [-1, -1],
          [-1, 0],
          [1, -1],
          [1, 0],
        ]
      : [
          [0, -1],
          [0, 1],
          [-1, 0],
          [-1, 1],
          [1, 0],
          [1, 1],
        ];

    const res: { row: number; col: number }[] = [];
    for (const [dr, dc] of offsets) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < MAX_ROWS && nc >= 0 && nc < maxColsForRow(nr)) {
        res.push({ row: nr, col: nc });
      }
    }
    return res;
  }

  private isSlotBlockedByPortal(x: number, y: number): boolean {
    if (!this.portals) return false;
    return (
      Math.hypot(x - this.portals.a.x, y - this.portals.a.y) < BUBBLE_R + this.portals.a.radius + 4 ||
      Math.hypot(x - this.portals.b.x, y - this.portals.b.y) < BUBBLE_R + this.portals.b.radius + 4
    );
  }

  private findNearestEmptySlot(
    x: number,
    y: number,
    hitCell: { row: number; col: number } | null
  ): { row: number; col: number } | null {
    const candidates: { row: number; col: number; dist: number }[] = [];

    if (hitCell) {
      for (const n of this.getNeighbors(hitCell.row, hitCell.col)) {
        if (!this.grid[n.row][n.col]) {
          const pos = getSlotCenter(n.row, n.col);
          if (!this.isSlotBlockedByPortal(pos.x, pos.y)) {
            candidates.push({ row: n.row, col: n.col, dist: Math.hypot(x - pos.x, y - pos.y) });
          }
        }
      }
    } else {
      for (let c = 0; c < maxColsForRow(0); c++) {
        if (!this.grid[0][c]) {
          const pos = getSlotCenter(0, c);
          candidates.push({ row: 0, col: c, dist: Math.hypot(x - pos.x, y - pos.y) });
        }
      }
    }

    if (candidates.length === 0) {
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < maxColsForRow(r); c++) {
          if (!this.grid[r][c]) {
            const pos = getSlotCenter(r, c);
            if (!this.isSlotBlockedByPortal(pos.x, pos.y)) {
              candidates.push({ row: r, col: c, dist: Math.hypot(x - pos.x, y - pos.y) });
            }
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return { row: candidates[0].row, col: candidates[0].col };
  }

  private landProjectile(
    p: Projectile,
    hitCell: { row: number; col: number } | null
  ): void {
    this.projectile = null;
    const slot = this.findNearestEmptySlot(p.x, p.y, hitCell);
    if (!slot) return;

    const { row, col } = slot;
    const slotPos = getSlotCenter(row, col);

    if (p.bubble.kind === 'freeze') {
      this.activateFreeze(slotPos.x, slotPos.y);
      this.emitHud(true);
      return;
    }

    if (p.bubble.kind === 'bomb') {
      this.activateBomb(slotPos.x, slotPos.y);
      return;
    }

    if (p.bubble.kind === 'lightning') {
      this.activateLightning(row, slotPos.x, slotPos.y);
      return;
    }

    if (p.bubble.kind === 'magnet') {
      this.activateMagnet(row, col, p.bubble.color, slotPos.x, slotPos.y);
      return;
    }

    if (p.bubble.kind === 'rainbow') {
      this.grid[row][col] = { ...p.bubble, iceStage: 0 };
      this.activateRainbow(row, col, slotPos.x, slotPos.y);
      return;
    }

    // Normal Bubble placement & match-3+ check
    this.grid[row][col] = { ...p.bubble, iceStage: 0 };
    const matched = this.collectSameColorCluster(row, col, p.bubble.color);

    if (matched.length >= 3) {
      this.processPopGroup(matched, slotPos.x, slotPos.y, false, false);
    } else {
      this.comboCount = 0;
      soundEngine.playStick();
      if (this.freezeRemaining <= 0) {
        this.waterY -= this.level.missSurge;
      }
      this.checkDangerAndGameOver();
      this.emitHud(true);
    }
  }

  private collectSameColorCluster(
    startR: number,
    startC: number,
    targetColor: number
  ): { row: number; col: number }[] {
    const visited = new Set<string>();
    const queue: { row: number; col: number }[] = [{ row: startR, col: startC }];
    const result: { row: number; col: number }[] = [];
    visited.add(`${startR},${startC}`);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      result.push(curr);

      for (const n of this.getNeighbors(curr.row, curr.col)) {
        const key = `${n.row},${n.col}`;
        if (visited.has(key)) continue;
        const b = this.grid[n.row][n.col];
        if (b && b.kind === 'normal' && b.color === targetColor) {
          visited.add(key);
          queue.push(n);
        }
      }
    }

    return result;
  }

  private activateMagnet(
    landR: number,
    landC: number,
    color: number,
    x: number,
    y: number
  ): void {
    const pullRadius = DIAMETER * 4.2;
    const toPop: { row: number; col: number }[] = [];

    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < maxColsForRow(r); c++) {
        const b = this.grid[r][c];
        if (!b || b.color !== color) continue;
        const pos = getSlotCenter(r, c);
        if (Math.hypot(pos.x - x, pos.y - y) <= pullRadius) {
          toPop.push({ row: r, col: c });
        }
      }
    }

    soundEngine.playSpecial('magnet');
    this.shockwaves.push({
      x,
      y,
      radius: pullRadius * 0.9,
      maxRadius: 12,
      color: BUBBLE_COLORS[color % BUBBLE_COLORS.length].light,
      alpha: 0.95,
      lineWidth: 3.5,
    });

    if (toPop.length > 0) {
      // Spawn visual pull trails for bubbles being pulled to the Magnet
      for (const cell of toPop) {
        const b = this.grid[cell.row][cell.col];
        if (b && (!b.iceStage || b.iceStage <= 1)) {
          const pos = getSlotCenter(cell.row, cell.col);
          this.magnetPulling.push({
            x: pos.x,
            y: pos.y,
            targetX: x,
            targetY: y,
            bubble: { ...b },
            progress: 0,
          });
        }
      }
      this.spawnBurst(x, y, BUBBLE_COLORS[color % BUBBLE_COLORS.length].particle, 16);
      this.processPopGroup(toPop, x, y, true, false);
    } else {
      // No nearby color bubbles: stick as normal colored bubble
      this.grid[landR][landC] = { color, kind: 'normal', iceStage: 0 };
      this.spawnBurst(x, y, BUBBLE_COLORS[color % BUBBLE_COLORS.length].particle, 10);
      this.emitHud(true);
    }
  }

  private activateRainbow(row: number, col: number, x: number, y: number): void {
    const neighborColors = new Set<number>();
    for (const n of this.getNeighbors(row, col)) {
      const b = this.grid[n.row][n.col];
      if (b && b.kind === 'normal') {
        neighborColors.add(b.color);
      }
    }

    const toPopMap = new Map<string, { row: number; col: number }>();
    for (const color of neighborColors) {
      const cluster = this.collectSameColorCluster(row, col, color);
      if (cluster.length >= 3) {
        for (const cell of cluster) {
          toPopMap.set(`${cell.row},${cell.col}`, cell);
        }
      }
    }

    if (toPopMap.size >= 3) {
      soundEngine.playSpecial('rainbow');
      this.shockwaves.push({
        x,
        y,
        radius: BUBBLE_R,
        maxRadius: 90,
        color: '#f9a8d4',
        alpha: 0.9,
        lineWidth: 3.5,
      });
      this.processPopGroup(Array.from(toPopMap.values()), x, y, true, false);
    } else if (neighborColors.size > 0) {
      const firstColor = Array.from(neighborColors)[0];
      this.grid[row][col] = { color: firstColor, kind: 'normal', iceStage: 0 };
      soundEngine.playSpecial('rainbow');
      this.spawnBurst(x, y, BUBBLE_COLORS[firstColor].particle, 10);
      this.comboCount = 0;
      this.ensureValidColorsInQueue();
      this.emitHud(true);
    } else {
      this.grid[row][col] = null;
      soundEngine.playSpecial('rainbow');
      this.spawnBurst(x, y, '#f9a8d4', 14);
      this.emitHud(true);
    }
  }

  private activateBomb(x: number, y: number): void {
    const blastRadius = BUBBLE_R * 2.55;
    const toPop: { row: number; col: number }[] = [];

    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < maxColsForRow(r); c++) {
        if (!this.grid[r][c]) continue;
        const pos = getSlotCenter(r, c);
        if (Math.hypot(pos.x - x, pos.y - y) <= blastRadius) {
          toPop.push({ row: r, col: c });
        }
      }
    }

    soundEngine.playSpecial('bomb');
    this.triggerShake(6.5, 0.28);
    this.shockwaves.push({
      x,
      y,
      radius: BUBBLE_R * 0.8,
      maxRadius: blastRadius * 1.25,
      color: '#fb923c',
      alpha: 0.95,
      lineWidth: 4,
    });
    this.spawnBurst(x, y, '#fb923c', 20);

    if (this.boss) {
      const distWeak = Math.hypot(
        x - this.boss.x,
        y - (this.boss.y + this.boss.weakOffsetY)
      );
      if (distWeak <= blastRadius + this.boss.weakRadius + 16) {
        this.damageBoss(2, x, y);
      }
    }

    if (toPop.length > 0) {
      this.processPopGroup(toPop, x, y, true, false);
    } else {
      this.emitHud(true);
    }
  }

  private activateLightning(row: number, x: number, y: number): void {
    const toPop: { row: number; col: number }[] = [];
    for (let c = 0; c < maxColsForRow(row); c++) {
      if (this.grid[row][c]) {
        toPop.push({ row, col: c });
      }
    }

    soundEngine.playSpecial('lightning');
    this.triggerShake(5, 0.22);
    this.lightningFlashes.push({ y, alpha: 1 });
    this.spawnBurst(x, y, '#fef08a', 18);

    if (this.boss) {
      const weakY = this.boss.y + this.boss.weakOffsetY;
      if (Math.abs(y - weakY) <= BUBBLE_R * 2.1 + this.boss.weakRadius) {
        this.damageBoss(2, this.boss.x, weakY);
      }
    }

    if (toPop.length > 0) {
      this.processPopGroup(toPop, x, y, true, false);
    } else {
      this.emitHud(true);
    }
  }

  private activateFreeze(x: number, y: number): void {
    this.freezeRemaining = FREEZE_DURATION;
    this.waterY = Math.min(WATER_START_Y, this.waterY + 14);
    soundEngine.playSpecial('freeze');
    this.shockwaves.push({
      x,
      y,
      radius: BUBBLE_R,
      maxRadius: 140,
      color: '#67e8f9',
      alpha: 0.9,
      lineWidth: 3.5,
    });
    this.spawnBurst(x, y, '#67e8f9', 22);
    this.addFloatingText(x, Math.max(80, y), 'WATER FROZEN!', '8s Frost Shield', '#67e8f9');
  }

  private handleBossWeakSpotHit(p: Projectile): void {
    this.projectile = null;
    if (!this.boss) return;

    if (p.bubble.kind === 'freeze') {
      this.activateFreeze(p.x, p.y);
    }

    const dmg = p.bubble.kind === 'bomb' || p.bubble.kind === 'lightning' ? 2 : 1;
    this.damageBoss(dmg, p.x, p.y);
  }

  private damageBoss(dmg: number, hitX: number, hitY: number): void {
    if (!this.boss || this.ended) return;
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.boss.hitFlash = 1;
    this.comboCount += 1;
    this.maxCombo = Math.max(this.maxCombo, this.comboCount);
    this.score += 250 * dmg;
    this.coinsEarned += 5 * dmg;
    this.addStormCharge(18 * dmg);
    this.waterY = Math.min(WATER_START_Y, this.waterY + 18 * dmg);

    soundEngine.playBossHit();
    this.triggerShake(7, 0.25);
    this.triggerSlowMo(0.18);
    this.shockwaves.push({
      x: hitX,
      y: hitY,
      radius: 14,
      maxRadius: 96,
      color: '#fde047',
      alpha: 1,
      lineWidth: 4,
    });
    this.spawnBurst(hitX, hitY, '#fde047', 22);
    this.addFloatingText(
      this.boss.x,
      this.boss.y + this.boss.weakOffsetY + 26,
      `CORE HIT -${dmg}!`,
      `+${250 * dmg}`,
      '#fde047'
    );

    if (this.boss.hp <= 0) {
      this.score += 1500;
      this.coinsEarned += 35;
      this.spawnBurst(this.boss.x, this.boss.y, '#f472b6', 40);
      this.spawnBurst(this.boss.x, this.boss.y, '#fde047', 35);
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < maxColsForRow(r); c++) {
          const b = this.grid[r][c];
          if (b) {
            const pos = getSlotCenter(r, c);
            this.grid[r][c] = null;
            this.bubblesPopped += 1;
            this.score += 40;
            this.coinsEarned += 1;
            this.falling.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 180,
              vy: -60 - Math.random() * 110,
              angle: 0,
              spin: (Math.random() - 0.5) * 8,
              bubble: b,
              splashed: false,
            });
          }
        }
      }
      this.boss = null;
      this.winLevel();
    } else {
      this.emitHud(true);
    }
  }

  private addStormCharge(amount: number): void {
    if (this.stormRemaining > 0) return;
    const prev = this.stormCharge;
    this.stormCharge = Math.min(STORM_MAX, this.stormCharge + amount);
    if (prev < STORM_MAX && this.stormCharge >= STORM_MAX) {
      this.onSpecialTriggered?.('storm');
    }
  }

  private processPopGroup(
    cells: { row: number; col: number }[],
    originX: number,
    originY: number,
    isSpecial: boolean,
    bypassIce: boolean
  ): void {
    this.comboCount += 1;
    this.maxCombo = Math.max(this.maxCombo, this.comboCount);

    let chainIdx = 0;
    let crackedCount = 0;
    let poppedDirect = 0;

    for (const cell of cells) {
      const b = this.grid[cell.row][cell.col];
      if (!b) continue;
      const pos = getSlotCenter(cell.row, cell.col);

      // Ice bubble: 1st match cracks ice (stage 2 -> 1); 2nd match pops it!
      if (!bypassIce && b.iceStage === 2) {
        b.iceStage = 1;
        crackedCount++;
        this.spawnBurst(pos.x, pos.y, '#e0f2fe', 10);
        soundEngine.playIceCrack();
        continue;
      }

      this.grid[cell.row][cell.col] = null;
      poppedDirect++;
      this.poppingCells.push({ x: pos.x, y: pos.y, bubble: b, progress: 0 });
      const pColor =
        b.kind === 'normal' || b.kind === 'magnet'
          ? BUBBLE_COLORS[Math.max(0, b.color) % BUBBLE_COLORS.length].particle
          : '#fef08a';
      this.spawnBurst(pos.x, pos.y, pColor, 8);
      soundEngine.playPop(chainIdx, this.comboCount);
      chainIdx++;
    }

    const dropped = this.detachFloatingBubbles();
    for (const d of dropped) {
      soundEngine.playPop(chainIdx, this.comboCount);
      chainIdx++;
    }

    const totalCleared = poppedDirect + dropped.length;
    this.bubblesPopped += totalCleared;

    // Earn Coins & Storm charge
    const earnedCoins = poppedDirect + dropped.length * 2 + crackedCount;
    this.coinsEarned += earnedCoins;
    this.addStormCharge(totalCleared * 6 + crackedCount * 4 + this.comboCount * 5);

    const comboMult = Math.min(this.comboCount, 6);
    const points =
      poppedDirect * 30 * comboMult + dropped.length * 55 * comboMult + crackedCount * 20;
    this.score += points;

    const pushDown = poppedDirect * 3.4 + dropped.length * 4.8 + crackedCount * 1.8;
    this.waterY = Math.min(WATER_START_Y, this.waterY + pushDown);

    if (this.comboCount >= 2 || totalCleared >= 6) {
      let label = `Combo x${this.comboCount}!`;
      let color = '#fde047';
      if (this.comboCount >= 5 || totalCleared >= 12) {
        label = 'Unstoppable!';
        color = '#f472b6';
      } else if (this.comboCount >= 3 || totalCleared >= 8) {
        label = 'Awesome!';
        color = '#38bdf8';
      }
      this.addFloatingText(
        Math.min(Math.max(originX, 85), BOARD_RIGHT - 85),
        Math.max(70, originY),
        label,
        `+${points}`,
        color
      );
    } else if (crackedCount > 0 && poppedDirect === 0) {
      this.addFloatingText(
        Math.min(Math.max(originX, 75), BOARD_RIGHT - 75),
        Math.max(70, originY),
        'ICE CRACKED!',
        undefined,
        '#bae6fd'
      );
    } else if (!isSpecial && points > 0) {
      this.addFloatingText(
        Math.min(Math.max(originX, 65), BOARD_RIGHT - 65),
        Math.max(70, originY),
        `+${points}`,
        undefined,
        '#ffffff'
      );
    }

    if (this.comboCount >= 3 || totalCleared >= 8) {
      this.triggerSlowMo(0.24);
      this.triggerShake(5.5, 0.24);
      soundEngine.vibrate([20, 25, 25]);
    } else {
      soundEngine.vibrate(14);
    }

    // Earn a Special Bubble every 3 combos (unless already in Storm Mode)
    if (this.stormRemaining <= 0 && this.comboCount > 0 && this.comboCount % 3 === 0) {
      const earned = SPECIAL_TYPES[Math.floor(Math.random() * SPECIAL_TYPES.length)];
      this.currentBubble = this.createSpecialBubble(earned);
      this.addFloatingText(
        CANNON_X,
        CANNON_Y - 56,
        `${earned.toUpperCase()} READY!`,
        '3x Combo Bonus',
        '#a5f3fc'
      );
      if (earned === 'magnet') {
        this.onSpecialTriggered?.('magnet');
      }
    }

    this.ensureValidColorsInQueue();

    if (!this.boss && this.countRemainingBubbles() === 0) {
      this.winLevel();
      return;
    }

    this.checkDangerAndGameOver();
    this.emitHud(true);
  }

  private detachFloatingBubbles(): FallingBubble[] {
    const anchored = new Set<string>();
    const queue: { row: number; col: number }[] = [];

    for (let c = 0; c < maxColsForRow(0); c++) {
      if (this.grid[0][c]) {
        anchored.add(`0,${c}`);
        queue.push({ row: 0, col: c });
      }
    }

    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const n of this.getNeighbors(curr.row, curr.col)) {
        const key = `${n.row},${n.col}`;
        if (anchored.has(key)) continue;
        if (this.grid[n.row][n.col]) {
          anchored.add(key);
          queue.push(n);
        }
      }
    }

    const dropped: FallingBubble[] = [];
    for (let r = 1; r < MAX_ROWS; r++) {
      for (let c = 0; c < maxColsForRow(r); c++) {
        const b = this.grid[r][c];
        if (!b) continue;
        if (!anchored.has(`${r},${c}`)) {
          this.grid[r][c] = null;
          const pos = getSlotCenter(r, c);
          const fb: FallingBubble = {
            x: pos.x,
            y: pos.y,
            vx: (Math.random() - 0.5) * 140,
            vy: -45 - Math.random() * 75,
            angle: 0,
            spin: (Math.random() - 0.5) * 9,
            bubble: b,
            splashed: false,
          };
          this.falling.push(fb);
          dropped.push(fb);
        }
      }
    }
    return dropped;
  }

  private countRemainingBubbles(): number {
    let count = 0;
    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < maxColsForRow(r); c++) {
        if (this.grid[r][c]) count++;
      }
    }
    return count;
  }

  private getBoardColors(): number[] {
    const set = new Set<number>();
    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < maxColsForRow(r); c++) {
        const b = this.grid[r][c];
        if (b && b.kind === 'normal') {
          set.add(b.color);
        }
      }
    }
    return Array.from(set);
  }

  private createSpecialBubble(kind: SpecialType): BubbleItem {
    if (kind === 'magnet') {
      const colors = this.getBoardColors();
      const color =
        colors.length > 0
          ? colors[Math.floor(Math.random() * colors.length)]
          : Math.floor(Math.random() * this.level.colorCount);
      return { color, kind: 'magnet' };
    }
    return { color: -1, kind };
  }

  private pickNextBubble(allowOccasionalSpecial: boolean): BubbleItem {
    if (this.stormRemaining > 0) {
      return { color: -1, kind: 'rainbow' };
    }
    if (allowOccasionalSpecial && this.level.id !== 1 && Math.random() < 0.09) {
      const spec = SPECIAL_TYPES[Math.floor(Math.random() * SPECIAL_TYPES.length)];
      if (spec === 'magnet') {
        this.onSpecialTriggered?.('magnet');
      }
      return this.createSpecialBubble(spec);
    }
    const colors = this.getBoardColors();
    if (colors.length === 0) {
      return {
        color: Math.floor(Math.random() * this.level.colorCount),
        kind: 'normal',
      };
    }
    return {
      color: colors[Math.floor(Math.random() * colors.length)],
      kind: 'normal',
    };
  }

  private ensureValidColorsInQueue(): void {
    if (this.stormRemaining > 0) return;
    const colors = this.getBoardColors();
    if (colors.length === 0) return;

    if (
      (this.currentBubble.kind === 'normal' || this.currentBubble.kind === 'magnet') &&
      !colors.includes(this.currentBubble.color)
    ) {
      this.currentBubble = {
        color: colors[Math.floor(Math.random() * colors.length)],
        kind: this.currentBubble.kind,
      };
    }
    if (
      (this.nextBubble.kind === 'normal' || this.nextBubble.kind === 'magnet') &&
      !colors.includes(this.nextBubble.color)
    ) {
      this.nextBubble = {
        color: colors[Math.floor(Math.random() * colors.length)],
        kind: this.nextBubble.kind,
      };
    }
  }

  private checkDangerAndGameOver(): void {
    if (this.ended) return;

    let lowestBubbleBottom = 0;
    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < maxColsForRow(r); c++) {
        if (this.grid[r][c]) {
          const pos = getSlotCenter(r, c);
          lowestBubbleBottom = Math.max(lowestBubbleBottom, pos.y + BUBBLE_R);
        }
      }
    }

    const waterNear = this.waterY - DANGER_LINE_Y <= 34;
    const bubblesNear = DANGER_LINE_Y - lowestBubbleBottom <= ROW_H * 1.25;
    this.isDanger = waterNear || bubblesNear;

    if (this.isDanger) {
      soundEngine.playWarningBeep();
    }

    if (this.waterY <= DANGER_LINE_Y) {
      this.loseLevel('The rising water reached the cannon!');
      return;
    }

    if (lowestBubbleBottom >= DANGER_LINE_Y) {
      this.loseLevel('The bubbles reached the cannon line!');
      return;
    }
  }

  private winLevel(): void {
    if (this.ended) return;
    this.ended = true;
    this.isDanger = false;
    this.stormRemaining = 0;
    soundEngine.setStormMode(false);

    const waterBonus = Math.round(Math.max(0, this.waterY - DANGER_LINE_Y) * 6);
    this.score += waterBonus;
    this.coinsEarned += 15; // Level clear coin bonus

    let stars = 1;
    if (this.shotsFired <= this.level.parShots * 1.45) stars = 2;
    if (this.shotsFired <= this.level.parShots * 1.15 && this.waterY - DANGER_LINE_Y > 36) {
      stars = 3;
    }

    soundEngine.playLevelComplete();
    this.emitHud(true);

    this.onLevelEnd({
      won: true,
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      coinsEarned: this.coinsEarned,
      stars,
      shotsFired: this.shotsFired,
      bubblesPopped: this.bubblesPopped,
      maxCombo: this.maxCombo,
      reason: this.level.isBoss ? 'Boss defeated!' : 'Board cleared!',
      isDaily: this.level.isDaily,
      levelId: this.level.id,
    });
  }

  private loseLevel(reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.isDanger = true;
    this.stormRemaining = 0;
    soundEngine.setStormMode(false);
    soundEngine.playGameOver();
    this.emitHud(true);

    this.onLevelEnd({
      won: false,
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      coinsEarned: this.coinsEarned,
      stars: 0,
      shotsFired: this.shotsFired,
      bubblesPopped: this.bubblesPopped,
      maxCombo: this.maxCombo,
      reason,
      isDaily: this.level.isDaily,
      levelId: this.level.id,
    });
  }

  // Exact physics-matched aiming trajectory (curves in wind, bounces off walls, warps through portals!)
  private computeAimPath(): { x: number; y: number }[] {
    const pts: { x: number; y: number }[] = [{ x: CANNON_X, y: CANNON_Y }];
    let x = CANNON_X + Math.sin(this.aimAngle) * 28;
    let y = CANNON_Y - Math.cos(this.aimAngle) * 28;
    let vx = Math.sin(this.aimAngle) * PROJECTILE_SPEED;
    let vy = -Math.cos(this.aimAngle) * PROJECTILE_SPEED;

    let bounces = 0;
    const maxBounces = this.longAimActive ? 5 : 2;
    let portalCooldown = 0;
    const stepDt = 0.004;
    const maxSteps = this.longAimActive ? 460 : 280;

    for (let i = 0; i < maxSteps; i++) {
      if (this.level.windAccel !== 0) {
        vx += this.level.windAccel * stepDt;
      }
      x += vx * stepDt;
      y += vy * stepDt;
      if (portalCooldown > 0) portalCooldown -= stepDt;

      if (x - BUBBLE_R <= BOARD_LEFT) {
        x = BOARD_LEFT + BUBBLE_R;
        vx = Math.abs(vx);
        pts.push({ x, y });
        bounces++;
        if (bounces > maxBounces) break;
      } else if (x + BUBBLE_R >= BOARD_RIGHT) {
        x = BOARD_RIGHT - BUBBLE_R;
        vx = -Math.abs(vx);
        pts.push({ x, y });
        bounces++;
        if (bounces > maxBounces) break;
      }

      if (this.portals && portalCooldown <= 0) {
        const hitA =
          Math.hypot(x - this.portals.a.x, y - this.portals.a.y) <= this.portals.a.radius + 4;
        const hitB =
          Math.hypot(x - this.portals.b.x, y - this.portals.b.y) <= this.portals.b.radius + 4;
        if (hitA || hitB) {
          const entry = hitA ? this.portals.a : this.portals.b;
          const exit = hitA ? this.portals.b : this.portals.a;
          const spd = Math.hypot(vx, vy) || 1;
          pts.push({ x: entry.x, y: entry.y });
          x = exit.x + (vx / spd) * (exit.radius + 8);
          y = exit.y + (vy / spd) * (exit.radius + 8);
          pts.push({ x, y });
          portalCooldown = 0.22;
        }
      }

      if (y - BUBBLE_R <= BOARD_TOP) {
        pts.push({ x, y: BOARD_TOP + BUBBLE_R });
        break;
      }

      if (this.boss) {
        const weakY = this.boss.y + this.boss.weakOffsetY;
        if (Math.hypot(x - this.boss.x, y - weakY) <= BUBBLE_R + this.boss.weakRadius) {
          pts.push({ x, y });
          break;
        }
        if (Math.hypot(x - this.boss.x, y - this.boss.y) <= BUBBLE_R + this.boss.radius * 0.86) {
          pts.push({ x, y });
          break;
        }
      }

      if (this.findCollidingBubble(x, y)) {
        pts.push({ x, y });
        break;
      }

      if (i % 3 === 0 || i === maxSteps - 1) {
        pts.push({ x, y });
      }
    }

    return pts;
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 70 + Math.random() * 190;
      const maxLife = 0.35 + Math.random() * 0.32;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        radius: 2.4 + Math.random() * 3.4,
        color,
        life: maxLife,
        maxLife,
      });
    }
  }

  private addFloatingText(
    x: number,
    y: number,
    text: string,
    subText: string | undefined,
    color: string
  ): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      subText,
      color,
      scale: 1,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  private triggerSlowMo(duration: number): void {
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
  }

  private triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private emitHud(force: boolean): void {
    if (!force && this.time - this.lastHudEmit < 0.065) return;
    this.lastHudEmit = this.time;

    const totalRange = WATER_START_Y - DANGER_LINE_Y;
    const currentRise = Math.max(0, WATER_START_Y - this.waterY);
    const waterPercent = Math.min(100, Math.round((currentRise / totalRange) * 100));

    this.onHudUpdate({
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      coinsEarned: this.coinsEarned,
      levelId: this.level.id,
      levelName: this.level.name,
      isDaily: this.level.isDaily,
      isBoss: this.level.isBoss,
      bossHp: this.boss ? this.boss.hp : 0,
      bossMaxHp: this.boss ? this.boss.maxHp : 0,
      waterPercent,
      isDanger: this.isDanger,
      freezeRemaining: this.freezeRemaining,
      stormCharge: this.stormCharge,
      stormRemaining: this.stormRemaining,
      windAccel: this.level.windAccel,
      longAimActive: this.longAimActive,
      comboCount: this.comboCount,
      shotsFired: this.shotsFired,
      currentBubble: this.currentBubble,
      nextBubble: this.nextBubble,
      theme: this.level.theme,
    });
  }

  public getRenderState(): RenderState {
    const shakeMag = this.shakeTimer > 0 ? this.shakeIntensity * (this.shakeTimer / 0.25) : 0;
    const shakeX = shakeMag > 0 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
    const shakeY = shakeMag > 0 ? (Math.random() - 0.5) * 2 * shakeMag : 0;

    return {
      time: this.time,
      theme: this.level.theme,
      grid: this.grid,
      boss: this.boss,
      portals: this.portals,
      windAccel: this.level.windAccel,
      stormRemaining: this.stormRemaining,
      projectile: this.projectile,
      falling: this.falling,
      magnetPulling: this.magnetPulling,
      particles: this.particles,
      shockwaves: this.shockwaves,
      lightningFlashes: this.lightningFlashes,
      floatingTexts: this.floatingTexts,
      currentBubble: this.currentBubble,
      nextBubble: this.nextBubble,
      aimAngle: this.aimAngle,
      aimPath: this.computeAimPath(),
      isAiming: this.isAiming,
      cannonRecoil: this.cannonRecoil,
      swapAnim: this.swapAnim,
      waterY: this.waterY,
      freezeRemaining: this.freezeRemaining,
      isDanger: this.isDanger,
      shakeX,
      shakeY,
      poppingCells: this.poppingCells,
    };
  }
}
