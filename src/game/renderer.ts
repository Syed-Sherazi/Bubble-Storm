import {
  BOARD_LEFT,
  BOARD_RIGHT,
  BOARD_TOP,
  BUBBLE_COLORS,
  BUBBLE_R,
  CANNON_X,
  CANNON_Y,
  CANVAS_H,
  CANVAS_W,
  COLS_EVEN,
  COLS_ODD,
  DANGER_LINE_Y,
  DIAMETER,
  ROW_H,
  THEMES,
} from './constants';
import {
  BossState,
  BubbleItem,
  FallingBubble,
  FloatingText,
  LightningFlash,
  MagnetPullBubble,
  Particle,
  PortalNode,
  PortalPair,
  Projectile,
  Shockwave,
  ThemeId,
} from './types';

export interface RenderState {
  time: number;
  theme: ThemeId;
  grid: (BubbleItem | null)[][];
  boss: BossState | null;
  portals: PortalPair | null;
  windAccel: number;
  stormRemaining: number;
  projectile: Projectile | null;
  falling: FallingBubble[];
  magnetPulling: MagnetPullBubble[];
  particles: Particle[];
  shockwaves: Shockwave[];
  lightningFlashes: LightningFlash[];
  floatingTexts: FloatingText[];
  currentBubble: BubbleItem;
  nextBubble: BubbleItem;
  aimAngle: number;
  aimPath: { x: number; y: number }[];
  isAiming: boolean;
  cannonRecoil: number;
  swapAnim: number;
  waterY: number;
  freezeRemaining: number;
  isDanger: boolean;
  shakeX: number;
  shakeY: number;
  poppingCells: { x: number; y: number; bubble: BubbleItem; progress: number }[];
}

const STARS = Array.from({ length: 42 }, (_, i) => ({
  x: ((i * 97 + 31) % 420) + 11,
  y: ((i * 173 + 53) % 580) + 20,
  r: (i % 3) * 0.65 + 0.8,
  phase: i * 0.7,
}));

const BOKEH = Array.from({ length: 14 }, (_, i) => ({
  x: ((i * 137 + 41) % 410) + 16,
  y: ((i * 211 + 29) % 560) + 30,
  r: 18 + (i % 5) * 9,
  phase: i * 1.1,
}));

export function getSlotCenter(row: number, col: number): { x: number; y: number } {
  const offsetX = row % 2 === 1 ? BUBBLE_R : 0;
  return {
    x: BOARD_LEFT + BUBBLE_R + offsetX + col * DIAMETER,
    y: BOARD_TOP + BUBBLE_R + row * ROW_H,
  };
}

// VISIBILITY RULE: All bubbles in grid, falling, or magnet-pulling are ALWAYS drawn 100% opaque & clearly visible!
export function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  bubble: BubbleItem,
  time: number
): void {
  ctx.save();
  ctx.globalAlpha = 1;

  if (bubble.kind === 'normal' || bubble.kind === 'magnet') {
    const pal = BUBBLE_COLORS[Math.max(0, bubble.color) % BUBBLE_COLORS.length];

    // Soft drop shadow
    ctx.beginPath();
    ctx.arc(x + 1.5, y + 3, r * 0.96, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fill();

    // Main glossy sphere gradient
    const grad = ctx.createRadialGradient(
      x - r * 0.34,
      y - r * 0.36,
      r * 0.08,
      x,
      y,
      r
    );
    grad.addColorStop(0, pal.light);
    grad.addColorStop(0.38, pal.mid);
    grad.addColorStop(0.92, pal.dark);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.5)');

    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.stroke();

    // Specular highlight
    ctx.save();
    ctx.translate(x - r * 0.34, y - r * 0.36);
    ctx.rotate(-0.55);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.33, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fill();
    ctx.restore();

    if (bubble.kind === 'magnet') {
      drawMagnetEmblem(ctx, x, y, r, time);
    }

    if (bubble.iceStage && bubble.iceStage > 0) {
      drawIceShell(ctx, x, y, r, bubble.iceStage);
    }
  } else {
    drawSpecialBubble(ctx, x, y, r, bubble.kind, time);
  }

  ctx.restore();
}

function drawMagnetEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  time: number
): void {
  ctx.save();
  // Pulsing outer magnetic ring
  const pulse = 1 + Math.sin(time * 7) * 0.08;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.85 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  // Bright U-shaped horseshoe magnet icon
  ctx.translate(x, y + r * 0.05);
  ctx.lineCap = 'butt';
  ctx.lineWidth = r * 0.24;
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI, true);
  ctx.moveTo(-r * 0.34, 0);
  ctx.lineTo(-r * 0.34, r * 0.28);
  ctx.moveTo(r * 0.34, 0);
  ctx.lineTo(r * 0.34, r * 0.28);
  ctx.stroke();

  // Magnet tips
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-r * 0.46, r * 0.2, r * 0.24, r * 0.16);
  ctx.fillRect(r * 0.22, r * 0.2, r * 0.24, r * 0.16);
  ctx.restore();
}

function drawIceShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  iceStage: 1 | 2
): void {
  ctx.save();

  // Faceted hexagonal frost rim around the bubble so color inside stays vivid
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    const px = x + Math.cos(a) * (r + 1.2);
    const py = y + Math.sin(a) * (r + 1.2);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  ctx.fillStyle = iceStage === 2 ? 'rgba(186, 230, 253, 0.34)' : 'rgba(186, 230, 253, 0.2)';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#e0f2fe';
  ctx.stroke();

  // Frost corner glints
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y - r * 0.2);
  ctx.lineTo(x - r * 0.25, y - r * 0.52);
  ctx.moveTo(x + r * 0.25, y + r * 0.52);
  ctx.lineTo(x + r * 0.55, y + r * 0.2);
  ctx.stroke();

  if (iceStage === 1) {
    // Bold visible fracture cracks across the ice shell after first match!
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.65, y - r * 0.45);
    ctx.lineTo(x - r * 0.15, y - r * 0.08);
    ctx.lineTo(x + r * 0.22, y - r * 0.35);
    ctx.moveTo(x - r * 0.15, y - r * 0.08);
    ctx.lineTo(x + r * 0.12, y + r * 0.38);
    ctx.lineTo(x + r * 0.55, y + r * 0.55);
    ctx.moveTo(x - r * 0.15, y - r * 0.08);
    ctx.lineTo(x - r * 0.52, y + r * 0.42);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.restore();
}

function drawSpecialBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  kind: Exclude<BubbleItem['kind'], 'normal' | 'magnet'>,
  time: number
): void {
  const pulse = 1 + Math.sin(time * 6) * 0.06;

  ctx.save();
  let glowColor = 'rgba(255,255,255,0.45)';
  if (kind === 'bomb') glowColor = 'rgba(255, 95, 45, 0.55)';
  else if (kind === 'lightning') glowColor = 'rgba(250, 204, 21, 0.6)';
  else if (kind === 'freeze') glowColor = 'rgba(56, 224, 255, 0.6)';
  else if (kind === 'rainbow') glowColor = 'rgba(244, 114, 182, 0.55)';

  const aura = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 1.38 * pulse);
  aura.addColorStop(0, glowColor);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(x, y, r * 1.38 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = aura;
  ctx.fill();

  if (kind === 'bomb') {
    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.45, '#1e293b');
    grad.addColorStop(1, '#090d16');
    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#fb923c';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + r * 0.25, y - r * 0.55);
    ctx.quadraticCurveTo(x + r * 0.55, y - r * 0.85, x + r * 0.72, y - r * 0.65);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#fdba74';
    ctx.stroke();

    const sparkR = r * (0.22 + 0.08 * Math.sin(time * 18));
    ctx.beginPath();
    ctx.arc(x + r * 0.72, y - r * 0.65, sparkR, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();

    ctx.fillStyle = '#ff6b35';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 + time * 1.4;
      const rad = i % 2 === 0 ? r * 0.48 : r * 0.22;
      const px = x + Math.cos(ang) * rad;
      const py = y + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'rainbow') {
    const angle = time * 2.2;
    const grad = ctx.createConicGradient(angle, x, y);
    grad.addColorStop(0, '#ff3366');
    grad.addColorStop(0.18, '#ffb81c');
    grad.addColorStop(0.35, '#18d975');
    grad.addColorStop(0.54, '#00d9f5');
    grad.addColorStop(0.72, '#3b6eff');
    grad.addColorStop(0.88, '#b44dff');
    grad.addColorStop(1, '#ff3366');

    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    const sheen = ctx.createRadialGradient(x - r * 0.3, y - r * 0.32, r * 0.1, x, y, r);
    sheen.addColorStop(0, 'rgba(255,255,255,0.72)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.1)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = sheen;
    ctx.fill();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 0.45 : r * 0.14;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'lightning') {
    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    grad.addColorStop(0, '#fef9c3');
    grad.addColorStop(0.42, '#facc15');
    grad.addColorStop(1, '#a16207');
    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#fef08a';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.12, y - r * 0.55);
    ctx.lineTo(x - r * 0.3, y + r * 0.06);
    ctx.lineTo(x + r * 0.02, y + r * 0.06);
    ctx.lineTo(x - r * 0.14, y + r * 0.55);
    ctx.lineTo(x + r * 0.32, y - r * 0.08);
    ctx.lineTo(x - r * 0.02, y - r * 0.08);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'freeze') {
    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    grad.addColorStop(0, '#ecfeff');
    grad.addColorStop(0.42, '#22d3ee');
    grad.addColorStop(1, '#0e7490');
    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#cffafe';
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + time * 0.6;
      const dx = Math.cos(a) * r * 0.48;
      const dy = Math.sin(a) * r * 0.48;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  ctx.restore();
}

export function renderGame(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { time, theme } = state;
  const themePal = THEMES[theme];

  ctx.save();
  ctx.translate(state.shakeX, state.shakeY);

  // 1. Background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bg.addColorStop(0, themePal.bgTop);
  bg.addColorStop(0.55, themePal.bgMid);
  bg.addColorStop(1, themePal.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(-10, -10, CANVAS_W + 20, CANVAS_H + 20);

  // Ambient theme details
  if (theme === 'night') {
    for (const s of STARS) {
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.4 + s.phase));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(224, 231, 255, ${tw * 0.7})`;
      ctx.fill();
    }
  } else if (theme === 'candy') {
    for (const b of BOKEH) {
      const driftY = Math.sin(time * 0.7 + b.phase) * 8;
      ctx.beginPath();
      ctx.arc(b.x, b.y + driftY, b.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.fill();
    }
  } else if (theme === 'ocean') {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const xBase = 65 + i * 105 + Math.sin(time * 0.5 + i) * 14;
      const rayGrad = ctx.createLinearGradient(xBase, 0, xBase + 40, 460);
      rayGrad.addColorStop(0, 'rgba(125, 211, 252, 0.08)');
      rayGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(xBase - 18, 0);
      ctx.lineTo(xBase + 22, 0);
      ctx.lineTo(xBase + 72, 460);
      ctx.lineTo(xBase - 36, 460);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'sunset') {
    const sunGrad = ctx.createRadialGradient(CANVAS_W / 2, 160, 10, CANVAS_W / 2, 160, 220);
    sunGrad.addColorStop(0, 'rgba(251, 146, 60, 0.22)');
    sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, CANVAS_W, 420);
  }

  // Animated wind streaks if Wind is active
  if (state.windAccel !== 0) {
    drawWindStreaks(ctx, time, state.windAccel);
  }

  // Side wall rails & ceiling frame
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(0, 0, BOARD_LEFT, CANVAS_H);
  ctx.fillRect(BOARD_RIGHT, 0, CANVAS_W - BOARD_RIGHT, CANVAS_H);
  ctx.fillRect(BOARD_LEFT, 0, BOARD_RIGHT - BOARD_LEFT, BOARD_TOP);

  ctx.strokeStyle = state.stormRemaining > 0 ? '#facc15' : themePal.railColor;
  ctx.lineWidth = state.stormRemaining > 0 ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(BOARD_LEFT, BOARD_TOP);
  ctx.lineTo(BOARD_LEFT, CANVAS_H);
  ctx.moveTo(BOARD_RIGHT, BOARD_TOP);
  ctx.lineTo(BOARD_RIGHT, CANVAS_H);
  ctx.moveTo(BOARD_LEFT, BOARD_TOP);
  ctx.lineTo(BOARD_RIGHT, BOARD_TOP);
  ctx.stroke();

  // Danger line at cannon threshold
  const dangerAlpha = state.isDanger
    ? 0.55 + 0.45 * Math.abs(Math.sin(time * 8))
    : 0.28;
  ctx.save();
  ctx.setLineDash([7, 7]);
  ctx.strokeStyle = state.isDanger
    ? `rgba(248, 113, 113, ${dangerAlpha})`
    : `rgba(255, 255, 255, ${dangerAlpha})`;
  ctx.lineWidth = state.isDanger ? 2.2 : 1.2;
  ctx.beginPath();
  ctx.moveTo(BOARD_LEFT + 4, DANGER_LINE_Y);
  ctx.lineTo(BOARD_RIGHT - 4, DANGER_LINE_Y);
  ctx.stroke();
  ctx.restore();

  // Portals (drawn clearly as swirling rings!)
  if (state.portals) {
    drawPortal(ctx, state.portals.a, time);
    drawPortal(ctx, state.portals.b, time);
  }

  // Boss Entity
  if (state.boss) {
    drawBoss(ctx, state.boss, time);
  }

  // Grid Bubbles (ALWAYS 100% opaque & visible)
  for (let r = 0; r < state.grid.length; r++) {
    const maxC = r % 2 === 0 ? COLS_EVEN : COLS_ODD;
    for (let c = 0; c < maxC; c++) {
      const bubble = state.grid[r][c];
      if (!bubble) continue;
      const pos = getSlotCenter(r, c);
      drawBubble(ctx, pos.x, pos.y, BUBBLE_R, bubble, time);
    }
  }

  // Magnet pull animations (solid full-visibility bubbles snapping inward)
  for (const mp of state.magnetPulling) {
    const t = Math.min(1, mp.progress);
    const ease = t * t;
    const px = mp.x + (mp.targetX - mp.x) * ease;
    const py = mp.y + (mp.targetY - mp.y) * ease;
    drawBubble(ctx, px, py, BUBBLE_R * (1 - ease * 0.25), mp.bubble, time);
  }

  // Popping burst shrink (stays solid opaque as it shrinks quickly to burst!)
  for (const pop of state.poppingCells) {
    const scale = Math.max(0.15, 1 - pop.progress);
    drawBubble(ctx, pop.x, pop.y, BUBBLE_R * scale, pop.bubble, time);
  }

  // Lightning row flashes
  for (const lf of state.lightningFlashes) {
    ctx.save();
    ctx.globalAlpha = lf.alpha;
    const grad = ctx.createLinearGradient(BOARD_LEFT, lf.y - 18, BOARD_LEFT, lf.y + 18);
    grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
    grad.addColorStop(0.5, 'rgba(254, 249, 195, 0.95)');
    grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(BOARD_LEFT, lf.y - 18, BOARD_RIGHT - BOARD_LEFT, 36);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(BOARD_LEFT, lf.y);
    for (let x = BOARD_LEFT + 20; x < BOARD_RIGHT; x += 26) {
      ctx.lineTo(x, lf.y + Math.sin(x * 0.4 + time * 40) * 8);
    }
    ctx.lineTo(BOARD_RIGHT, lf.y);
    ctx.stroke();
    ctx.restore();
  }

  // Aiming Guide (curved if wind active, bounces off walls & portals)
  if (!state.projectile && state.aimPath.length >= 2) {
    drawAimGuide(ctx, state.aimPath, state.currentBubble, time, state.isAiming);
  }

  // Falling disconnected bubbles (100% opaque!)
  for (const fb of state.falling) {
    ctx.save();
    ctx.translate(fb.x, fb.y);
    ctx.rotate(fb.angle);
    drawBubble(ctx, 0, 0, BUBBLE_R * 0.96, fb.bubble, time);
    ctx.restore();
  }

  // Flying Projectile
  if (state.projectile) {
    drawBubble(
      ctx,
      state.projectile.x,
      state.projectile.y,
      BUBBLE_R,
      state.projectile.bubble,
      time
    );
  }

  // Rising Translucent Water
  drawWater(ctx, state.waterY, time, themePal, state.freezeRemaining > 0, state.isDanger);

  // Cannon & Next Bubble Preview Pod
  drawCannon(ctx, state);

  // Shockwaves & Particles
  for (const sw of state.shockwaves) {
    ctx.save();
    ctx.globalAlpha = sw.alpha;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = sw.lineWidth;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Floating Combo / Score Text
  for (const ft of state.floatingTexts) {
    const progress = 1 - ft.life / ft.maxLife;
    const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(ft.x, ft.y);
    ctx.scale(ft.scale, ft.scale);
    ctx.font = '800 20px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(6, 15, 32, 0.9)';
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);
    if (ft.subText) {
      ctx.font = '700 13px ui-rounded, system-ui, sans-serif';
      ctx.strokeText(ft.subText, 0, 22);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(ft.subText, 0, 22);
    }
    ctx.restore();
  }

  // Storm Mode golden/electric screen glow
  if (state.stormRemaining > 0) {
    const sPulse = 0.24 + 0.14 * Math.sin(time * 12);
    const sGlow = ctx.createRadialGradient(
      CANVAS_W / 2,
      CANVAS_H / 2,
      CANVAS_W * 0.32,
      CANVAS_W / 2,
      CANVAS_H / 2,
      CANVAS_H * 0.65
    );
    sGlow.addColorStop(0, 'rgba(250, 204, 21, 0)');
    sGlow.addColorStop(1, `rgba(250, 204, 21, ${sPulse})`);
    ctx.fillStyle = sGlow;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  // Red Danger Screen Glow Vignette
  if (state.isDanger) {
    const pulse = 0.22 + 0.2 * Math.sin(time * 8);
    const vig = ctx.createRadialGradient(
      CANVAS_W / 2,
      CANVAS_H / 2,
      CANVAS_W * 0.28,
      CANVAS_W / 2,
      CANVAS_H / 2,
      CANVAS_H * 0.65
    );
    vig.addColorStop(0, 'rgba(239, 68, 68, 0)');
    vig.addColorStop(1, `rgba(239, 68, 68, ${pulse})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  ctx.restore();
}

function drawWindStreaks(ctx: CanvasRenderingContext2D, time: number, windAccel: number): void {
  const dir = windAccel > 0 ? 1 : -1;
  const speed = Math.min(260, Math.abs(windAccel) * 1.15);
  ctx.save();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const y = 140 + i * 68;
    const rawX = ((time * speed + i * 117) % (BOARD_RIGHT - BOARD_LEFT + 80)) - 40;
    const x = dir > 0 ? BOARD_LEFT + rawX : BOARD_RIGHT - rawX;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dir * 32, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPortal(ctx: CanvasRenderingContext2D, portal: PortalNode, time: number): void {
  const { x, y, radius, color } = portal;
  const isBlue = color === 'blue';
  const outer = isBlue ? '#38bdf8' : '#fb923c';
  const inner = isBlue ? '#0284c7' : '#ea580c';
  const glow = isBlue ? 'rgba(56, 189, 248, 0.45)' : 'rgba(251, 146, 60, 0.45)';

  ctx.save();

  // Outer aura
  const aura = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * 1.65);
  aura.addColorStop(0, glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.65, 0, Math.PI * 2);
  ctx.fillStyle = aura;
  ctx.fill();

  // Deep swirling core
  const core = ctx.createRadialGradient(x, y, 2, x, y, radius);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(0.35, outer);
  core.addColorStop(0.85, inner);
  core.addColorStop(1, '#090d16');
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = core;
  ctx.fill();

  // Rotating spiral arcs
  const dir = isBlue ? 1 : -1;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const start = time * 3.8 * dir + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.72, start, start + Math.PI * 0.42);
    ctx.stroke();
  }

  // Outer bright ring
  ctx.strokeStyle = outer;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawBoss(ctx: CanvasRenderingContext2D, boss: BossState, time: number): void {
  const { x, y, radius, weakRadius, weakOffsetY, hitFlash, pulsePhase } = boss;
  const breath = 1 + Math.sin(pulsePhase) * 0.04;
  const r = radius * breath;

  ctx.save();

  const aura = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.65);
  aura.addColorStop(0, hitFlash > 0 ? 'rgba(255, 255, 255, 0.7)' : 'rgba(236, 72, 153, 0.42)');
  aura.addColorStop(1, 'rgba(236, 72, 153, 0)');
  ctx.beginPath();
  ctx.arc(x, y, r * 1.65, 0, Math.PI * 2);
  ctx.fillStyle = aura;
  ctx.fill();

  const lobeCount = 8;
  for (let i = 0; i < lobeCount; i++) {
    const ang = (i * Math.PI * 2) / lobeCount + time * 0.55;
    const lx = x + Math.cos(ang) * (r * 0.62);
    const ly = y + Math.sin(ang) * (r * 0.58);
    const lr = r * 0.44;
    const lobeGrad = ctx.createRadialGradient(lx - lr * 0.3, ly - lr * 0.3, 2, lx, ly, lr);
    lobeGrad.addColorStop(0, hitFlash > 0 ? '#ffffff' : '#f472b6');
    lobeGrad.addColorStop(0.55, hitFlash > 0 ? '#fbcfe8' : '#be185d');
    lobeGrad.addColorStop(1, '#500724');
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fillStyle = lobeGrad;
    ctx.fill();
  }

  const bodyGrad = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.1, x, y, r);
  bodyGrad.addColorStop(0, hitFlash > 0 ? '#ffffff' : '#f9a8d4');
  bodyGrad.addColorStop(0.45, hitFlash > 0 ? '#fde047' : '#db2777');
  bodyGrad.addColorStop(1, '#4c0519');
  ctx.beginPath();
  ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 228, 230, 0.55)';
  ctx.stroke();

  const wx = x;
  const wy = y + weakOffsetY;
  const wPulse = 1 + Math.sin(time * 9) * 0.1;

  const weakGlow = ctx.createRadialGradient(wx, wy, 2, wx, wy, weakRadius * 1.8);
  weakGlow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
  weakGlow.addColorStop(0.5, 'rgba(250, 204, 21, 0.45)');
  weakGlow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.beginPath();
  ctx.arc(wx, wy, weakRadius * 1.8, 0, Math.PI * 2);
  ctx.fillStyle = weakGlow;
  ctx.fill();

  const orbGrad = ctx.createRadialGradient(
    wx - weakRadius * 0.3,
    wy - weakRadius * 0.3,
    2,
    wx,
    wy,
    weakRadius * wPulse
  );
  orbGrad.addColorStop(0, '#ffffff');
  orbGrad.addColorStop(0.45, '#fde047');
  orbGrad.addColorStop(1, '#ea580c');
  ctx.beginPath();
  ctx.arc(wx, wy, weakRadius * wPulse, 0, Math.PI * 2);
  ctx.fillStyle = orbGrad;
  ctx.fill();

  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(time * 1.6);
  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, weakRadius + 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const eyeY = y - r * 0.2;
  for (const side of [-1, 1]) {
    const ex = x + side * r * 0.34;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 8, 6, side * -0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + side * -1.5, eyeY + 1, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#1f2937';
    ctx.fill();
  }

  ctx.restore();
}

function drawAimGuide(
  ctx: CanvasRenderingContext2D,
  path: { x: number; y: number }[],
  bubble: BubbleItem,
  time: number,
  isAiming: boolean
): void {
  let dotColor = '#e2e8f0';
  if (bubble.kind === 'normal' || bubble.kind === 'magnet') {
    dotColor = BUBBLE_COLORS[Math.max(0, bubble.color) % BUBBLE_COLORS.length].light;
  } else if (bubble.kind === 'lightning') {
    dotColor = '#fef08a';
  } else if (bubble.kind === 'freeze') {
    dotColor = '#a5f3fc';
  } else if (bubble.kind === 'bomb') {
    dotColor = '#fdba74';
  } else if (bubble.kind === 'rainbow') {
    dotColor = '#f9a8d4';
  }

  ctx.save();
  const spacing = 18;
  let accum = -((time * 55) % spacing);

  for (let s = 0; s < path.length - 1; s++) {
    const p0 = path[s];
    const p1 = path[s + 1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.5) continue;

    // Skip drawing dotted segment across a portal teleport jump
    if (segLen > 45) {
      accum = 0;
      continue;
    }

    const ux = dx / segLen;
    const uy = dy / segLen;

    let d = accum < 0 ? 0 : accum;
    while (d <= segLen) {
      const px = p0.x + ux * d;
      const py = p0.y + uy * d;
      ctx.beginPath();
      ctx.arc(px, py, isAiming ? 3.2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.globalAlpha = isAiming ? 0.92 : 0.6;
      ctx.fill();
      d += spacing;
    }
    accum = d - segLen;
  }

  // Crisp small target reticle dot (not a ghost bubble!)
  const endPt = path[path.length - 1];
  ctx.globalAlpha = isAiming ? 0.9 : 0.55;
  ctx.strokeStyle = dotColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(endPt.x, endPt.y, 7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawWater(
  ctx: CanvasRenderingContext2D,
  waterY: number,
  time: number,
  themePal: (typeof THEMES)['ocean'],
  isFrozen: boolean,
  isDanger: boolean
): void {
  ctx.save();
  const amp = isFrozen ? 1.5 : 5;
  const startX = BOARD_LEFT;
  const endX = BOARD_RIGHT;

  ctx.beginPath();
  ctx.moveTo(startX, CANVAS_H + 10);
  ctx.lineTo(startX, waterY);

  for (let x = startX; x <= endX; x += 10) {
    const w1 = Math.sin(x * 0.032 + time * 3.1) * amp;
    const w2 = Math.cos(x * 0.055 - time * 2.2) * (amp * 0.45);
    ctx.lineTo(x, waterY + w1 + w2);
  }

  ctx.lineTo(endX, CANVAS_H + 10);
  ctx.closePath();

  const wGrad = ctx.createLinearGradient(0, waterY, 0, CANVAS_H);
  if (isFrozen) {
    wGrad.addColorStop(0, 'rgba(165, 243, 252, 0.74)');
    wGrad.addColorStop(1, 'rgba(14, 116, 144, 0.9)');
  } else if (isDanger) {
    wGrad.addColorStop(0, 'rgba(248, 113, 113, 0.58)');
    wGrad.addColorStop(1, 'rgba(153, 27, 27, 0.85)');
  } else {
    wGrad.addColorStop(0, themePal.waterTop);
    wGrad.addColorStop(1, themePal.waterBottom);
  }
  ctx.fillStyle = wGrad;
  ctx.fill();

  ctx.beginPath();
  for (let x = startX; x <= endX; x += 10) {
    const w1 = Math.sin(x * 0.032 + time * 3.1) * amp;
    const w2 = Math.cos(x * 0.055 - time * 2.2) * (amp * 0.45);
    if (x === startX) ctx.moveTo(x, waterY + w1 + w2);
    else ctx.lineTo(x, waterY + w1 + w2);
  }
  ctx.lineWidth = isFrozen ? 3.5 : 2.5;
  ctx.strokeStyle = isFrozen ? '#ecfeff' : isDanger ? '#fecaca' : themePal.waterCrest;
  ctx.stroke();

  ctx.restore();
}

function drawCannon(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { time, aimAngle, cannonRecoil, currentBubble, nextBubble, swapAnim, stormRemaining } = state;

  ctx.save();

  // Cannon platform pedestal
  const baseGrad = ctx.createLinearGradient(CANNON_X - 54, CANNON_Y, CANNON_X + 54, CANNON_Y + 46);
  baseGrad.addColorStop(0, 'rgba(30, 41, 59, 0.95)');
  baseGrad.addColorStop(1, 'rgba(15, 23, 42, 0.98)');
  ctx.beginPath();
  ctx.arc(CANNON_X, CANNON_Y + 6, 36, Math.PI, 0);
  ctx.lineTo(CANNON_X + 46, CANNON_Y + 42);
  ctx.lineTo(CANNON_X - 46, CANNON_Y + 42);
  ctx.closePath();
  ctx.fillStyle = baseGrad;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = stormRemaining > 0 ? '#facc15' : 'rgba(148, 163, 184, 0.35)';
  ctx.stroke();

  // Rotating barrel
  ctx.save();
  ctx.translate(CANNON_X, CANNON_Y);
  ctx.rotate(aimAngle);
  const recoilOffset = cannonRecoil * 9;

  ctx.beginPath();
  ctx.roundRect(-14, -46 + recoilOffset, 28, 46, 8);
  const barrelGrad = ctx.createLinearGradient(-14, 0, 14, 0);
  barrelGrad.addColorStop(0, '#334155');
  barrelGrad.addColorStop(0.5, '#94a3b8');
  barrelGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = barrelGrad;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(-17, -49 + recoilOffset, 34, 8, 4);
  ctx.fillStyle = stormRemaining > 0 ? '#facc15' : '#38bdf8';
  ctx.fill();
  ctx.restore();

  // Current bubble sitting in cannon
  const popScale = 1 + swapAnim * 0.22;
  drawBubble(ctx, CANNON_X, CANNON_Y, BUBBLE_R * popScale, currentBubble, time);

  // Next bubble preview pod on the right of cannon (tap to swap)
  const podX = CANNON_X + 94;
  const podY = CANNON_Y + 14;

  ctx.beginPath();
  ctx.arc(podX, podY, 27, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.stroke();

  drawBubble(ctx, podX, podY, BUBBLE_R * 0.84 * (1 + swapAnim * 0.18), nextBubble, time);

  const midX = (CANNON_X + podX) / 2 + 6;
  const midY = CANNON_Y + 12;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.font = '700 10px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT', podX, podY + 37);

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(midX, midY, 8, Math.PI * 0.15, Math.PI * 0.95);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(midX, midY, 8, Math.PI * 1.15, Math.PI * 1.95);
  ctx.stroke();

  ctx.restore();
}
