import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bomb,
  Calendar,
  ChevronLeft,
  Coins,
  Crosshair,
  Crown,
  Download,
  Droplets,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  Shield,
  ShoppingBag,
  Snowflake,
  Star,
  Trash2,
  Vibrate,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import {
  CANNON_X,
  CANNON_Y,
  CANVAS_H,
  CANVAS_W,
  SHOP_PRICES,
  STORM_MAX,
  TOTAL_LEVELS,
} from './game/constants';
import { BubbleStormEngine } from './game/engine';
import { generateDailyLevel, generateLevel, getThemeForLevel } from './game/levels';
import { renderGame } from './game/renderer';
import { soundEngine } from './game/sound';
import {
  getTodayDateKey,
  loadProgress,
  resetAllProgress,
  saveProgress,
} from './game/storage';
import {
  EndSummary,
  HudSnapshot,
  LevelConfig,
  SavedProgress,
  ScreenState,
  TwistTipId,
} from './game/types';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';

const TWIST_TIPS: Record<TwistTipId, { title: string; body: string }> = {
  water: {
    title: 'Rising Water',
    body: 'Pop bubbles to push the rising water back down. Shots that pop nothing make it rise faster. Do not let water or bubbles reach the cannon line!',
  },
  boss: {
    title: 'Boss Battle',
    body: 'Clear the shield bubbles around the boss, then aim straight or bounce shots into its glowing yellow weak spot to damage it!',
  },
  wind: {
    title: 'Windy Skies',
    body: 'Watch the wind arrow at the top! Wind gently curves flying bubbles sideways, and your dotted aiming guide shows the real curved path.',
  },
  ice: {
    title: 'Ice Bubbles',
    body: 'Bubbles encased in ice need two matches: the first match cracks the ice shell, and the second match pops them!',
  },
  portal: {
    title: 'Swirling Portals',
    body: 'Shoot into the blue or orange portal ring to warp out of the matching portal in the exact same direction.',
  },
  storm: {
    title: 'Storm Mode Ready',
    body: 'Your Storm meter is full! Tap the glowing Storm button for 10 seconds of unlimited Rainbow bubbles.',
  },
  magnet: {
    title: 'Magnet Bubble',
    body: 'Shoot the Magnet bubble near bubbles of the same color to pull the group together and pop them all!',
  },
};

function BubbleEmblem() {
  return (
    <svg viewBox="0 0 160 112" className="w-32 h-24 mx-auto drop-shadow-xl" aria-hidden="true">
      <defs>
        <radialGradient id="emCoral" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#ffc4d0" />
          <stop offset="40%" stopColor="#ff3b6b" />
          <stop offset="100%" stopColor="#9e0b2a" />
        </radialGradient>
        <radialGradient id="emGold" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#fff4b8" />
          <stop offset="40%" stopColor="#ffb814" />
          <stop offset="100%" stopColor="#a86400" />
        </radialGradient>
        <radialGradient id="emCyan" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#c4f9ff" />
          <stop offset="40%" stopColor="#00d9f5" />
          <stop offset="100%" stopColor="#006e8a" />
        </radialGradient>
      </defs>
      <circle cx="54" cy="44" r="27" fill="url(#emCoral)" />
      <ellipse cx="44" cy="34" rx="9" ry="5" transform="rotate(-30 44 34)" fill="#fff" opacity="0.68" />
      <circle cx="106" cy="44" r="27" fill="url(#emGold)" />
      <ellipse cx="96" cy="34" rx="9" ry="5" transform="rotate(-30 96 34)" fill="#fff" opacity="0.68" />
      <circle cx="80" cy="70" r="33" fill="url(#emCyan)" />
      <ellipse cx="68" cy="57" rx="11" ry="6" transform="rotate(-30 68 57)" fill="#fff" opacity="0.72" />
    </svg>
  );
}

export default function App() {
  const [progress, setProgress] = useState<SavedProgress>(() => loadProgress());
  const [screen, setScreen] = useState<ScreenState>('MENU');
  const [activeLevelId, setActiveLevelId] = useState<number>(1);
  const [isDailyMode, setIsDailyMode] = useState<boolean>(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [endSummary, setEndSummary] = useState<EndSummary | null>(null);
  const [activeTip, setActiveTip] = useState<TwistTipId | null>(null);

  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showIOSInstallModal, setShowIOSInstallModal] = useState(false);
  const [isLandscapeMobile, setIsLandscapeMobile] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BubbleStormEngine | null>(null);
  const screenRef = useRef<ScreenState>(screen);
  const activeTipRef = useRef<TwistTipId | null>(activeTip);
  const progressRef = useRef<SavedProgress>(progress);
  const pointerDownRef = useRef<boolean>(false);
  const pointerOnSwapRef = useRef<boolean>(false);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const todayDailyBest = progress.dailyBestScores[todayKey] ?? 0;

  const totalStarsEarned = useMemo(
    () => Object.values(progress.levelStars).reduce((acc, s) => acc + s, 0),
    [progress.levelStars]
  );

  useEffect(() => {
    progressRef.current = progress;
    soundEngine.setSoundEnabled(progress.soundEnabled);
    soundEngine.setVibrationEnabled(progress.vibrationEnabled);
  }, [progress]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    activeTipRef.current = activeTip;
  }, [activeTip]);

  // Background synth music lifecycle
  useEffect(() => {
    const shouldPlayMusic =
      screen === 'PLAYING' && !activeTip && !isLandscapeMobile && progress.soundEnabled;
    if (shouldPlayMusic) {
      soundEngine.startMusic();
    } else {
      soundEngine.stopMusic();
    }
    return () => {
      soundEngine.stopMusic();
    };
  }, [screen, activeTip, isLandscapeMobile, progress.soundEnabled]);

  useEffect(() => {
    const checkOrientation = () => {
      setIsLandscapeMobile(window.innerWidth > window.innerHeight && window.innerHeight < 480);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  // Auto-pause on background / hidden tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && screenRef.current === 'PLAYING') {
        soundEngine.stopMusic();
        setScreen('PAUSED');
      }
    };
    const handleBlur = () => {
      if (screenRef.current === 'PLAYING') {
        soundEngine.stopMusic();
        setScreen('PAUSED');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const navigateTo = useCallback((next: ScreenState) => {
    setScreen(next);
    try {
      if (next !== 'MENU') {
        window.history.pushState({ screen: next }, '');
      }
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (showPrivacyModal) {
        setShowPrivacyModal(false);
        return;
      }
      if (showResetConfirm) {
        setShowResetConfirm(false);
        return;
      }
      if (showIOSInstallModal) {
        setShowIOSInstallModal(false);
        return;
      }
      if (activeTipRef.current) {
        setActiveTip(null);
        return;
      }
      const cur = screenRef.current;
      if (cur === 'PLAYING') {
        setScreen('PAUSED');
        try {
          window.history.pushState({ screen: 'PAUSED' }, '');
        } catch {
          // Ignore
        }
      } else if (
        cur === 'PAUSED' ||
        cur === 'LEVEL_COMPLETE' ||
        cur === 'GAME_OVER' ||
        cur === 'LEVEL_SELECT' ||
        cur === 'SHOP' ||
        cur === 'SETTINGS'
      ) {
        setScreen('MENU');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [showPrivacyModal, showResetConfirm, showIOSInstallModal]);

  const triggerTipIfUnseen = useCallback((tipId: TwistTipId) => {
    setProgress((prev) => {
      if (prev.seenTips[tipId]) return prev;
      const next: SavedProgress = {
        ...prev,
        seenTips: { ...prev.seenTips, [tipId]: true },
      };
      saveProgress(next);
      setActiveTip(tipId);
      return next;
    });
  }, []);

  const detectFirstTwistTip = useCallback(
    (cfg: LevelConfig) => {
      const seen = progressRef.current.seenTips;
      if (!seen.water) {
        triggerTipIfUnseen('water');
        return;
      }
      if (cfg.isBoss && !seen.boss) {
        triggerTipIfUnseen('boss');
        return;
      }
      if (cfg.windAccel !== 0 && !seen.wind) {
        triggerTipIfUnseen('wind');
        return;
      }
      const hasIce = cfg.grid.some((row) => row.some((b) => b && b.iceStage && b.iceStage > 0));
      if (hasIce && !seen.ice) {
        triggerTipIfUnseen('ice');
        return;
      }
      if (cfg.portals && !seen.portal) {
        triggerTipIfUnseen('portal');
      }
    },
    [triggerTipIfUnseen]
  );

  const handleLevelEnd = useCallback(
    (summary: EndSummary) => {
      soundEngine.stopMusic();
      setEndSummary(summary);
      setProgress((prev) => {
        const next: SavedProgress = {
          ...prev,
          bestScore: Math.max(prev.bestScore, summary.score),
          coins: prev.coins + summary.coinsEarned,
          levelStars: { ...prev.levelStars },
          levelBestScores: { ...prev.levelBestScores },
          dailyBestScores: { ...prev.dailyBestScores },
        };

        if (summary.isDaily) {
          const prevDaily = prev.dailyBestScores[todayKey] ?? 0;
          if (summary.score > prevDaily) {
            next.dailyBestScores[todayKey] = summary.score;
          }
        } else {
          const prevLvlBest = prev.levelBestScores[summary.levelId] ?? 0;
          if (summary.score > prevLvlBest) {
            next.levelBestScores[summary.levelId] = summary.score;
          }
          if (summary.won) {
            const prevStars = prev.levelStars[summary.levelId] ?? 0;
            if (summary.stars > prevStars) {
              next.levelStars[summary.levelId] = summary.stars;
            }
            if (summary.levelId >= prev.unlockedLevel && summary.levelId < TOTAL_LEVELS) {
              next.unlockedLevel = summary.levelId + 1;
            }
          }
        }

        saveProgress(next);
        return next;
      });

      setScreen(summary.won ? 'LEVEL_COMPLETE' : 'GAME_OVER');
    },
    [todayKey]
  );

  // Initialize persistent engine once
  if (!engineRef.current) {
    engineRef.current = new BubbleStormEngine(
      (snapshot) => setHud(snapshot),
      (summary) => handleLevelEnd(summary),
      (specialEvent) => {
        if (specialEvent === 'storm') {
          triggerTipIfUnseen('storm');
        } else if (specialEvent === 'magnet') {
          triggerTipIfUnseen('magnet');
        }
      }
    );
  }

  const startGameLevel = useCallback(
    (levelId: number, daily: boolean) => {
      soundEngine.unlock();
      soundEngine.playClick();
      const cfg = daily ? generateDailyLevel(todayKey) : generateLevel(levelId);
      const best = daily
        ? progressRef.current.dailyBestScores[todayKey] ?? 0
        : progressRef.current.levelBestScores[levelId] ?? progressRef.current.bestScore;

      setActiveLevelId(levelId);
      setIsDailyMode(daily);
      setEndSummary(null);
      setActiveTip(null);
      engineRef.current?.startLevel(cfg, best);
      navigateTo('PLAYING');
      detectFirstTwistTip(cfg);
    },
    [detectFirstTwistTip, navigateTo, todayKey]
  );

  // Main 60FPS render/simulation loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const engine = engineRef.current;
      const canvas = canvasRef.current;
      const inGameView =
        screenRef.current === 'PLAYING' ||
        screenRef.current === 'PAUSED' ||
        screenRef.current === 'LEVEL_COMPLETE' ||
        screenRef.current === 'GAME_OVER';

      if (engine && canvas && inGameView) {
        if (screenRef.current === 'PLAYING' && !activeTipRef.current && !isLandscapeMobile) {
          engine.update(dt);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.round(CANVAS_W * dpr);
          const targetH = Math.round(CANVAS_H * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          ctx.save();
          ctx.scale(dpr, dpr);
          renderGame(ctx, engine.getRenderState());
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isLandscapeMobile]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current === 'PLAYING' && !activeTipRef.current) {
        if (e.key === ' ' || e.key === 's' || e.key === 'S') {
          e.preventDefault();
          engineRef.current?.swapBubbles();
        } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
          setScreen('PAUSED');
        }
      } else if (screenRef.current === 'PAUSED' && (e.key === 'Escape' || e.key === 'p')) {
        setScreen('PLAYING');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const clientToCanvas = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const isPointInSwapPod = (cx: number, cy: number): boolean => {
    const pod = engineRef.current?.getNextPodCenter();
    if (!pod) return false;
    return Math.hypot(cx - pod.x, cy - pod.y) <= 42;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (screen !== 'PLAYING' || activeTip || !engineRef.current) return;
    soundEngine.unlock();
    const pt = clientToCanvas(e.clientX, e.clientY);
    if (!pt) return;

    if (isPointInSwapPod(pt.x, pt.y)) {
      pointerOnSwapRef.current = true;
      pointerDownRef.current = false;
      engineRef.current.swapBubbles();
      return;
    }

    pointerOnSwapRef.current = false;
    pointerDownRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    engineRef.current.setAimFromCanvasPoint(pt.x, pt.y, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (screen !== 'PLAYING' || activeTip || !engineRef.current) return;
    const pt = clientToCanvas(e.clientX, e.clientY);
    if (!pt) return;
    if (pointerDownRef.current) {
      engineRef.current.setAimFromCanvasPoint(pt.x, pt.y, true);
    } else if (e.pointerType === 'mouse' && !isPointInSwapPod(pt.x, pt.y)) {
      engineRef.current.setAimFromCanvasPoint(pt.x, pt.y, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (screen !== 'PLAYING' || activeTip || !engineRef.current) return;
    if (pointerOnSwapRef.current) {
      pointerOnSwapRef.current = false;
      return;
    }
    if (!pointerDownRef.current) return;
    pointerDownRef.current = false;
    const pt = clientToCanvas(e.clientX, e.clientY);
    if (pt) {
      if (pt.y > CANNON_Y + 48 && Math.abs(pt.x - CANNON_X) < 120) {
        engineRef.current.clearAiming();
        return;
      }
      engineRef.current.setAimFromCanvasPoint(pt.x, pt.y, false);
    }
    engineRef.current.clearAiming();
    engineRef.current.shoot();
  };

  const handlePointerCancel = () => {
    pointerDownRef.current = false;
    pointerOnSwapRef.current = false;
    engineRef.current?.clearAiming();
  };

  // Shop purchase handlers
  const buyItem = (item: 'bomb' | 'freeze' | 'longAim') => {
    soundEngine.unlock();
    const price = SHOP_PRICES[item];
    if (progress.coins < price) return;
    soundEngine.playCoin();
    setProgress((prev) => {
      if (prev.coins < price) return prev;
      const inv = { ...prev.inventory };
      if (item === 'bomb') inv.extraBombs += 1;
      else if (item === 'freeze') inv.extraFreezes += 1;
      else inv.longAimPasses += 1;
      const next: SavedProgress = {
        ...prev,
        coins: prev.coins - price,
        inventory: inv,
      };
      saveProgress(next);
      return next;
    });
  };

  // Use Shop items mid-level
  const handleUseBomb = () => {
    if (progress.inventory.extraBombs <= 0 || !engineRef.current) return;
    if (engineRef.current.equipShopBomb()) {
      setProgress((prev) => {
        const next: SavedProgress = {
          ...prev,
          inventory: {
            ...prev.inventory,
            extraBombs: Math.max(0, prev.inventory.extraBombs - 1),
          },
        };
        saveProgress(next);
        return next;
      });
    }
  };

  const handleUseFreeze = () => {
    if (progress.inventory.extraFreezes <= 0 || !engineRef.current) return;
    if (engineRef.current.useShopFreeze()) {
      setProgress((prev) => {
        const next: SavedProgress = {
          ...prev,
          inventory: {
            ...prev.inventory,
            extraFreezes: Math.max(0, prev.inventory.extraFreezes - 1),
          },
        };
        saveProgress(next);
        return next;
      });
    }
  };

  const handleUseLongAim = () => {
    if (progress.inventory.longAimPasses <= 0 || hud?.longAimActive || !engineRef.current) return;
    if (engineRef.current.activateLongAim()) {
      setProgress((prev) => {
        const next: SavedProgress = {
          ...prev,
          inventory: {
            ...prev.inventory,
            longAimPasses: Math.max(0, prev.inventory.longAimPasses - 1),
          },
        };
        saveProgress(next);
        return next;
      });
    }
  };

  const toggleSound = () => {
    soundEngine.unlock();
    setProgress((prev) => {
      const next = { ...prev, soundEnabled: !prev.soundEnabled };
      saveProgress(next);
      return next;
    });
    soundEngine.playClick();
  };

  const toggleVibration = () => {
    soundEngine.unlock();
    setProgress((prev) => {
      const nextVal = !prev.vibrationEnabled;
      const next = { ...prev, vibrationEnabled: nextVal };
      saveProgress(next);
      if (nextVal) {
        soundEngine.setVibrationEnabled(true);
        soundEngine.vibrate(25);
      }
      return next;
    });
    soundEngine.playClick();
  };

  const handleConfirmReset = () => {
    soundEngine.playClick();
    const fresh = resetAllProgress(true);
    setProgress(fresh);
    setShowResetConfirm(false);
  };

  const showInstallBtn = !isInstalled && (isInstallable || isIOS);

  const handleInstallClick = async () => {
    soundEngine.playClick();
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSInstallModal(true);
    }
  };

  const renderPlayableLevels = () => {
    const levels = [];
    for (let id = 1; id <= TOTAL_LEVELS; id++) {
      const unlocked = id <= progress.unlockedLevel;
      const stars = progress.levelStars[id] ?? 0;
      const isBoss = id % 5 === 0;
      const theme = getThemeForLevel(id);

      let themeRing = 'border-sky-400/35 bg-sky-950/65';
      if (theme === 'sunset') themeRing = 'border-orange-400/35 bg-rose-950/65';
      else if (theme === 'night') themeRing = 'border-indigo-400/35 bg-indigo-950/70';
      else if (theme === 'candy') themeRing = 'border-pink-400/35 bg-fuchsia-950/65';

      levels.push(
        <button
          key={id}
          disabled={!unlocked}
          onClick={() => startGameLevel(id, false)}
          className={`relative flex flex-col items-center justify-center rounded-2xl border p-2.5 min-h-[78px] transition-transform active:scale-95 ${
            unlocked
              ? `${themeRing} text-white shadow-md hover:brightness-110`
              : 'border-slate-700/50 bg-slate-900/60 text-slate-500 cursor-not-allowed'
          }`}
        >
          {isBoss && (
            <span className="absolute top-1.5 right-1.5 text-amber-400" title="Boss Level">
              <Crown className="w-3.5 h-3.5" />
            </span>
          )}
          {unlocked ? (
            <>
              <span className="text-lg font-extrabold tabular-nums leading-tight">{id}</span>
              <div className="flex items-center gap-0.5 mt-1">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${
                      s <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <Lock className="w-4 h-4 mb-1 opacity-70" />
              <span className="text-xs font-semibold tabular-nums">{id}</span>
            </>
          )}
        </button>
      );
    }
    return levels;
  };

  const windStrengthLabel = hud && hud.windAccel !== 0 ? (Math.abs(hud.windAccel) / 80).toFixed(1) : '0';

  return (
    <div className="relative h-full w-full flex items-center justify-center bg-gradient-to-b from-[#040d1c] via-[#091f3d] to-[#051024] overflow-hidden">
      <div className="relative h-full w-full max-w-[460px] flex flex-col bg-[#07162c] sm:border-x sm:border-white/10 shadow-2xl overflow-hidden">
        {/* MAIN MENU */}
        {screen === 'MENU' && (
          <div className="flex-1 flex flex-col justify-between px-6 py-4 safe-top safe-bottom bg-gradient-to-b from-[#0a2346] via-[#0c2d59] to-[#071830]">
            {/* Top Coin Counter bar */}
            <div className="flex items-center justify-between pt-1">
              <div className="text-xs font-semibold text-sky-200/75 tabular-nums">
                Best {progress.bestScore.toLocaleString()} · {totalStarsEarned}/{TOTAL_LEVELS * 3} Stars
              </div>
              <div className="flex items-center gap-1.5 text-amber-300 font-extrabold text-sm tabular-nums">
                <Coins className="w-4 h-4 text-amber-400" />
                <span>{progress.coins.toLocaleString()}</span>
              </div>
            </div>

            <div className="text-center pt-1">
              <BubbleEmblem />
              <h1 className="mt-1 text-4xl font-black tracking-tight text-white">
                Bubble Storm
              </h1>
            </div>

            <div className="flex flex-col gap-3 w-full max-w-xs mx-auto my-auto py-2">
              <button
                onClick={() => startGameLevel(progress.unlockedLevel, false)}
                className="w-full min-h-[52px] flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950 font-extrabold text-lg shadow-lg shadow-cyan-500/25 active:scale-[0.98] transition-transform"
              >
                <Play className="w-5 h-5 fill-slate-950" />
                <span>
                  {progress.unlockedLevel > 1
                    ? `Play · Level ${progress.unlockedLevel}`
                    : 'Play'}
                </span>
              </button>

              <button
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playClick();
                  navigateTo('LEVEL_SELECT');
                }}
                className="w-full min-h-[48px] flex items-center justify-center gap-2.5 rounded-2xl bg-slate-800/85 border border-white/12 text-white font-bold text-base hover:bg-slate-800 active:scale-[0.98] transition-transform"
              >
                <Award className="w-5 h-5 text-amber-400" />
                <span>Level Select</span>
              </button>

              <button
                onClick={() => startGameLevel(0, true)}
                className="w-full min-h-[54px] flex items-center justify-between px-4 py-2 rounded-2xl bg-indigo-950/85 border border-indigo-400/30 text-white hover:bg-indigo-900/80 active:scale-[0.98] transition-transform"
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-5 h-5 text-indigo-300" />
                  <div className="text-left">
                    <div className="font-bold text-base leading-tight">Daily Puzzle</div>
                    <div className="text-xs text-indigo-200/80 tabular-nums">{todayKey}</div>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-[11px] text-indigo-300 font-medium">Best Today</div>
                  <div className="text-sm font-extrabold text-amber-300">
                    {todayDailyBest.toLocaleString()}
                  </div>
                </div>
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playClick();
                    navigateTo('SHOP');
                  }}
                  className="min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-200 font-bold text-base hover:bg-amber-500/25 active:scale-[0.98] transition-transform"
                >
                  <ShoppingBag className="w-5 h-5 text-amber-300" />
                  <span>Shop</span>
                </button>

                <button
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playClick();
                    navigateTo('SETTINGS');
                  }}
                  className="min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-slate-800/75 border border-white/10 text-slate-100 font-bold text-base hover:bg-slate-800 active:scale-[0.98] transition-transform"
                >
                  <SettingsIcon className="w-5 h-5 text-sky-300" />
                  <span>Settings</span>
                </button>
              </div>

              {showInstallBtn && (
                <button
                  onClick={handleInstallClick}
                  className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 font-bold text-base hover:bg-emerald-500/30 active:scale-[0.98] transition-transform"
                >
                  <Download className="w-5 h-5" />
                  <span>Install</span>
                </button>
              )}
            </div>

            <div className="text-center text-xs text-sky-200/60 pb-1">
              {!isOnline
                ? 'Offline Mode · Playing Locally'
                : 'Drag to aim · Release to shoot · Tap Next to swap'}
            </div>
          </div>
        )}

        {/* LEVEL SELECT */}
        {screen === 'LEVEL_SELECT' && (
          <div className="flex-1 flex flex-col bg-gradient-to-b from-[#0a2346] to-[#07162c] safe-top safe-bottom overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setScreen('MENU');
                }}
                aria-label="Back to menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-800/80 text-white active:scale-95 transition-transform"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <div className="text-center">
                <h2 className="text-lg font-extrabold text-white">Level Select</h2>
                <p className="text-xs text-sky-200/75 tabular-nums">
                  {totalStarsEarned} / {TOTAL_LEVELS * 3} Stars
                </p>
              </div>
              <div className="w-[44px]" />
            </div>

            <div className="flex-1 level-scroll px-4 py-4">
              <div className="grid grid-cols-4 gap-2.5 pb-6">{renderPlayableLevels()}</div>
            </div>
          </div>
        )}

        {/* SHOP SCREEN */}
        {screen === 'SHOP' && (
          <div className="flex-1 flex flex-col bg-gradient-to-b from-[#0a2346] to-[#07162c] safe-top safe-bottom overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setScreen('MENU');
                }}
                aria-label="Back to menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-800/80 text-white active:scale-95 transition-transform"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <h2 className="text-lg font-extrabold text-white">Power-Up Shop</h2>
              <div className="flex items-center gap-1.5 text-amber-300 font-extrabold text-sm tabular-nums">
                <Coins className="w-4 h-4 text-amber-400" />
                <span>{progress.coins.toLocaleString()}</span>
              </div>
            </div>

            <div className="flex-1 px-5 py-5 flex flex-col gap-3.5 max-w-sm mx-auto w-full level-scroll">
              <p className="text-xs text-sky-200/80 text-center">
                Earn coins by popping bubbles! Spend coins here on power-ups to use during any level.
              </p>

              {/* Extra Bomb */}
              <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-slate-800/80 border border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-orange-500/20 border border-orange-400/40 flex items-center justify-center shrink-0">
                    <Bomb className="w-6 h-6 text-orange-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-white text-base">Extra Bomb</div>
                    <div className="text-xs text-slate-300">
                      Blasts nearby bubbles · Owned: {progress.inventory.extraBombs}
                    </div>
                  </div>
                </div>
                <button
                  disabled={progress.coins < SHOP_PRICES.bomb}
                  onClick={() => buyItem('bomb')}
                  className={`min-h-[44px] px-3.5 rounded-xl font-extrabold text-sm flex items-center gap-1.5 shrink-0 tabular-nums transition-transform active:scale-95 ${
                    progress.coins >= SHOP_PRICES.bomb
                      ? 'bg-amber-400 text-slate-950 shadow-md'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Coins className="w-4 h-4" />
                  <span>{SHOP_PRICES.bomb}</span>
                </button>
              </div>

              {/* Extra Freeze */}
              <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-slate-800/80 border border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                    <Snowflake className="w-6 h-6 text-cyan-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-white text-base">Extra Freeze</div>
                    <div className="text-xs text-slate-300">
                      Stops water for 8s · Owned: {progress.inventory.extraFreezes}
                    </div>
                  </div>
                </div>
                <button
                  disabled={progress.coins < SHOP_PRICES.freeze}
                  onClick={() => buyItem('freeze')}
                  className={`min-h-[44px] px-3.5 rounded-xl font-extrabold text-sm flex items-center gap-1.5 shrink-0 tabular-nums transition-transform active:scale-95 ${
                    progress.coins >= SHOP_PRICES.freeze
                      ? 'bg-amber-400 text-slate-950 shadow-md'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Coins className="w-4 h-4" />
                  <span>{SHOP_PRICES.freeze}</span>
                </button>
              </div>

              {/* Long Aim Guide */}
              <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-slate-800/80 border border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                    <Crosshair className="w-6 h-6 text-sky-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-white text-base">Long Aim Guide</div>
                    <div className="text-xs text-slate-300">
                      5-bounce aim for 1 level · Owned: {progress.inventory.longAimPasses}
                    </div>
                  </div>
                </div>
                <button
                  disabled={progress.coins < SHOP_PRICES.longAim}
                  onClick={() => buyItem('longAim')}
                  className={`min-h-[44px] px-3.5 rounded-xl font-extrabold text-sm flex items-center gap-1.5 shrink-0 tabular-nums transition-transform active:scale-95 ${
                    progress.coins >= SHOP_PRICES.longAim
                      ? 'bg-amber-400 text-slate-950 shadow-md'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Coins className="w-4 h-4" />
                  <span>{SHOP_PRICES.longAim}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS */}
        {screen === 'SETTINGS' && (
          <div className="flex-1 flex flex-col bg-gradient-to-b from-[#0a2346] to-[#07162c] safe-top safe-bottom overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setScreen('MENU');
                }}
                aria-label="Back to menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-800/80 text-white active:scale-95 transition-transform"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <h2 className="text-lg font-extrabold text-white">Settings</h2>
              <div className="w-[44px]" />
            </div>

            <div className="flex-1 px-5 py-6 flex flex-col gap-4 max-w-sm mx-auto w-full">
              <button
                onClick={toggleSound}
                className="w-full min-h-[60px] flex items-center justify-between px-4 rounded-2xl bg-slate-800/80 border border-white/10 active:scale-[0.99] transition-transform"
              >
                <div className="flex items-center gap-3">
                  {progress.soundEnabled ? (
                    <Volume2 className="w-5 h-5 text-cyan-400" />
                  ) : (
                    <VolumeX className="w-5 h-5 text-slate-400" />
                  )}
                  <span className="font-bold text-base text-white">Sound Effects</span>
                </div>
                <span
                  className={`text-sm font-extrabold px-3 py-1 rounded-lg ${
                    progress.soundEnabled
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'bg-slate-700 text-slate-400'
                  }`}
                >
                  {progress.soundEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                onClick={toggleVibration}
                className="w-full min-h-[60px] flex items-center justify-between px-4 rounded-2xl bg-slate-800/80 border border-white/10 active:scale-[0.99] transition-transform"
              >
                <div className="flex items-center gap-3">
                  <Vibrate
                    className={`w-5 h-5 ${
                      progress.vibrationEnabled ? 'text-cyan-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="font-bold text-base text-white">Vibration</span>
                </div>
                <span
                  className={`text-sm font-extrabold px-3 py-1 rounded-lg ${
                    progress.vibrationEnabled
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'bg-slate-700 text-slate-400'
                  }`}
                >
                  {progress.vibrationEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                onClick={() => {
                  soundEngine.playClick();
                  setShowPrivacyModal(true);
                }}
                className="w-full min-h-[56px] flex items-center justify-between px-4 rounded-2xl bg-slate-800/80 border border-white/10 text-white active:scale-[0.99] transition-transform"
              >
                <div className="flex items-center gap-3">
                  <Shield className="w-5 h-5 text-emerald-400" />
                  <span className="font-bold text-base">Privacy</span>
                </div>
                <span className="text-xs font-semibold text-slate-300">View Policy</span>
              </button>

              <div className="pt-4 mt-auto">
                <button
                  onClick={() => {
                    soundEngine.playClick();
                    setShowResetConfirm(true);
                  }}
                  className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-rose-500/15 border border-rose-400/40 text-rose-300 font-bold text-base hover:bg-rose-500/25 active:scale-[0.98] transition-transform"
                >
                  <Trash2 className="w-5 h-5" />
                  <span>Reset All Progress</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAMEPLAY VIEW */}
        {(screen === 'PLAYING' ||
          screen === 'PAUSED' ||
          screen === 'LEVEL_COMPLETE' ||
          screen === 'GAME_OVER') && (
          <div className="flex-1 flex flex-col bg-[#061529] safe-top safe-bottom overflow-hidden">
            {/* Compact Top HUD */}
            <header className="flex items-center justify-between gap-2 px-3 py-1 bg-slate-950/80 border-b border-white/10 shrink-0">
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setScreen((prev) => (prev === 'PLAYING' ? 'PAUSED' : prev));
                }}
                aria-label="Pause game"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-800/90 text-white active:scale-95 transition-transform shrink-0"
              >
                <Pause className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center min-w-0">
                <div className="text-[11px] font-bold text-sky-300 truncate max-w-[140px]">
                  {hud?.isDaily
                    ? 'Daily Puzzle'
                    : hud?.isBoss
                      ? `Level ${hud.levelId} · Boss`
                      : `Level ${hud?.levelId ?? activeLevelId}`}
                </div>
                <div className="text-base font-black text-white tabular-nums leading-tight">
                  {(hud?.score ?? 0).toLocaleString()}
                </div>
              </div>

              {/* Rising Water / Freeze Bar */}
              <div className="flex flex-col items-end min-w-[100px] shrink-0">
                <div className="flex items-center gap-1 text-[11px] font-bold tabular-nums">
                  {hud && hud.freezeRemaining > 0 ? (
                    <>
                      <Snowflake className="w-3.5 h-3.5 text-cyan-300" />
                      <span className="text-cyan-200">{hud.freezeRemaining.toFixed(1)}s</span>
                    </>
                  ) : (
                    <>
                      <Droplets
                        className={`w-3.5 h-3.5 ${
                          hud?.isDanger ? 'text-rose-400' : 'text-sky-300'
                        }`}
                      />
                      <span className={hud?.isDanger ? 'text-rose-300' : 'text-sky-100'}>
                        Water {hud?.waterPercent ?? 0}%
                      </span>
                    </>
                  )}
                </div>
                <div className="w-24 h-2 mt-1 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud && hud.freezeRemaining > 0
                        ? 'bg-cyan-300'
                        : hud?.isDanger
                          ? 'bg-rose-500'
                          : 'bg-gradient-to-r from-sky-400 to-cyan-300'
                    }`}
                    style={{ width: `${hud?.waterPercent ?? 0}%` }}
                  />
                </div>
              </div>
            </header>

            {/* Storm Meter + Wind Indicator + Boss HP Strip */}
            <div className="flex items-center justify-between gap-2 px-3 py-1 bg-slate-900/80 border-b border-white/10 shrink-0">
              {/* Storm Meter / Button */}
              {hud && hud.stormRemaining > 0 ? (
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300 tabular-nums animate-pulse">
                  <Zap className="w-4 h-4 fill-amber-300" />
                  <span>STORM {hud.stormRemaining.toFixed(1)}s</span>
                </div>
              ) : hud && hud.stormCharge >= STORM_MAX ? (
                <button
                  onClick={() => engineRef.current?.activateStormMode()}
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-xs flex items-center gap-1 shadow-md shadow-amber-400/30 animate-pulse active:scale-95"
                >
                  <Zap className="w-3.5 h-3.5 fill-slate-950" />
                  <span>ACTIVATE STORM!</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <div className="w-20 h-2 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-pink-400 transition-all duration-150"
                      style={{ width: `${hud?.stormCharge ?? 0}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-bold text-amber-200 tabular-nums">
                    {hud?.stormCharge ?? 0}%
                  </span>
                </div>
              )}

              {/* Wind Indicator (when active) */}
              {hud && hud.windAccel !== 0 && (
                <div className="flex items-center gap-1 text-xs font-bold text-sky-200 tabular-nums">
                  <Wind className="w-3.5 h-3.5 text-cyan-300" />
                  {hud.windAccel > 0 ? (
                    <ArrowRight className="w-3.5 h-3.5 text-cyan-300 animate-pulse" />
                  ) : (
                    <ArrowLeft className="w-3.5 h-3.5 text-cyan-300 animate-pulse" />
                  )}
                  <span>{windStrengthLabel}</span>
                </div>
              )}

              {/* Coins earned this run */}
              <div className="flex items-center gap-1 text-xs font-extrabold text-amber-300 tabular-nums ml-auto">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span>+{hud?.coinsEarned ?? 0}</span>
              </div>
            </div>

            {hud?.isBoss && hud.bossMaxHp > 0 && (
              <div className="flex items-center gap-2 px-3 py-1 bg-rose-950/65 border-b border-rose-400/25 shrink-0">
                <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="flex-1 h-2 rounded-full bg-slate-900 overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 via-pink-500 to-rose-500 transition-all duration-150"
                    style={{
                      width: `${Math.max(0, Math.round((hud.bossHp / hud.bossMaxHp) * 100))}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] font-extrabold text-amber-200 tabular-nums shrink-0">
                  {hud.bossHp}/{hud.bossMaxHp}
                </span>
              </div>
            )}

            {/* Responsive Game Canvas Container */}
            <div className="relative flex-1 flex items-center justify-center min-h-0 p-1">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                className="touch-canvas h-full w-auto max-w-full aspect-[442/740] rounded-xl shadow-inner object-contain"
              />
            </div>

            {/* Compact Shop Power-Up Tray */}
            <div className="flex items-center justify-center gap-2.5 px-3 py-1.5 bg-slate-950/85 border-t border-white/10 shrink-0">
              <button
                disabled={progress.inventory.extraBombs <= 0}
                onClick={handleUseBomb}
                className={`min-h-[42px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-extrabold tabular-nums transition-transform active:scale-95 ${
                  progress.inventory.extraBombs > 0
                    ? 'bg-orange-500/20 border border-orange-400/45 text-orange-200'
                    : 'bg-slate-900 border border-white/5 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Bomb className="w-4 h-4" />
                <span>Bomb ({progress.inventory.extraBombs})</span>
              </button>

              <button
                disabled={progress.inventory.extraFreezes <= 0}
                onClick={handleUseFreeze}
                className={`min-h-[42px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-extrabold tabular-nums transition-transform active:scale-95 ${
                  progress.inventory.extraFreezes > 0
                    ? 'bg-cyan-500/20 border border-cyan-400/45 text-cyan-200'
                    : 'bg-slate-900 border border-white/5 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Snowflake className="w-4 h-4" />
                <span>Freeze ({progress.inventory.extraFreezes})</span>
              </button>

              <button
                disabled={progress.inventory.longAimPasses <= 0 || Boolean(hud?.longAimActive)}
                onClick={handleUseLongAim}
                className={`min-h-[42px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-extrabold tabular-nums transition-transform active:scale-95 ${
                  hud?.longAimActive
                    ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                    : progress.inventory.longAimPasses > 0
                      ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
                      : 'bg-slate-900 border border-white/5 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span>
                  {hud?.longAimActive
                    ? 'Aim+ ON'
                    : `Aim+ (${progress.inventory.longAimPasses})`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* FIRST-TIME TWIST TIP POPUP */}
        {activeTip && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-cyan-400/35 p-6 shadow-2xl text-center">
              <div className="text-xs font-bold text-cyan-300">New Tip</div>
              <h2 className="mt-1 text-2xl font-black text-white">{TWIST_TIPS[activeTip].title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                {TWIST_TIPS[activeTip].body}
              </p>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTip(null);
                }}
                className="mt-5 w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950 font-extrabold text-base active:scale-[0.98] transition-transform"
              >
                Got it!
              </button>
            </div>
          </div>
        )}

        {/* PAUSE OVERLAY */}
        {screen === 'PAUSED' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-white/15 p-6 shadow-2xl text-center">
              <h2 className="text-2xl font-black text-white">Game Paused</h2>
              <p className="mt-1 text-sm text-slate-300">
                {isDailyMode ? 'Daily Puzzle' : `Level ${activeLevelId}`}
              </p>

              <div className="mt-6 flex flex-col gap-3">
                <button
                  onClick={() => {
                    soundEngine.playClick();
                    setScreen('PLAYING');
                  }}
                  className="w-full min-h-[50px] flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950 font-extrabold text-base active:scale-[0.98] transition-transform"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  <span>Resume</span>
                </button>

                <button
                  onClick={() => startGameLevel(activeLevelId, isDailyMode)}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-slate-800 border border-white/10 text-white font-bold text-base active:scale-[0.98] transition-transform"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span>Restart</span>
                </button>

                <button
                  onClick={() => {
                    soundEngine.playClick();
                    setScreen('MENU');
                  }}
                  className="w-full min-h-[48px] rounded-2xl bg-slate-800/60 text-slate-200 font-bold text-base active:scale-[0.98] transition-transform"
                >
                  Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* LEVEL COMPLETE OVERLAY */}
        {screen === 'LEVEL_COMPLETE' && endSummary && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-white/15 p-6 shadow-2xl text-center">
              <h2 className="text-2xl font-black text-white">
                {endSummary.isDaily ? 'Daily Complete!' : 'Level Complete!'}
              </h2>
              <p className="mt-1 text-sm font-medium text-cyan-300">{endSummary.reason}</p>

              <div className="flex items-center justify-center gap-2.5 my-4">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-10 h-10 transition-transform ${
                      s <= endSummary.stars
                        ? 'fill-amber-400 text-amber-400 scale-110 drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]'
                        : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 py-3 border-y border-white/10 text-sm tabular-nums">
                <div>
                  <div className="text-slate-400 text-xs">Score</div>
                  <div className="text-base font-extrabold text-white">
                    {endSummary.score.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-xs">Best</div>
                  <div className="text-base font-extrabold text-amber-300">
                    {endSummary.bestScore.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-xs">Coins</div>
                  <div className="text-base font-extrabold text-emerald-300">
                    +{endSummary.coinsEarned}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-3">
                {!endSummary.isDaily && endSummary.levelId < TOTAL_LEVELS && (
                  <button
                    onClick={() => startGameLevel(endSummary.levelId + 1, false)}
                    className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-extrabold text-base active:scale-[0.98] transition-transform"
                  >
                    <Play className="w-5 h-5 fill-slate-950" />
                    <span>Next Level</span>
                  </button>
                )}

                <button
                  onClick={() => startGameLevel(endSummary.levelId, endSummary.isDaily)}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-slate-800 border border-white/10 text-white font-bold text-base active:scale-[0.98] transition-transform"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span>Replay</span>
                </button>

                <button
                  onClick={() => {
                    soundEngine.playClick();
                    setScreen('MENU');
                  }}
                  className="w-full min-h-[46px] rounded-2xl bg-slate-800/60 text-slate-200 font-bold text-base active:scale-[0.98] transition-transform"
                >
                  Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER OVERLAY */}
        {screen === 'GAME_OVER' && endSummary && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-rose-400/25 p-6 shadow-2xl text-center">
              <h2 className="text-2xl font-black text-rose-400">Game Over</h2>
              <p className="mt-1.5 text-sm text-slate-300">{endSummary.reason}</p>

              <div className="grid grid-cols-3 gap-2 py-3 my-4 border-y border-white/10 text-sm tabular-nums">
                <div>
                  <div className="text-slate-400 text-xs">Score</div>
                  <div className="text-base font-extrabold text-white">
                    {endSummary.score.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-xs">Best</div>
                  <div className="text-base font-extrabold text-amber-300">
                    {endSummary.bestScore.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-xs">Coins</div>
                  <div className="text-base font-extrabold text-emerald-300">
                    +{endSummary.coinsEarned}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <button
                  onClick={() => startGameLevel(activeLevelId, isDailyMode)}
                  className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950 font-extrabold text-base active:scale-[0.98] transition-transform"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span>Restart</span>
                </button>

                <button
                  onClick={() => {
                    soundEngine.playClick();
                    setScreen('MENU');
                  }}
                  className="w-full min-h-[48px] rounded-2xl bg-slate-800/70 text-slate-200 font-bold text-base active:scale-[0.98] transition-transform"
                >
                  Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PRIVACY MODAL */}
        {showPrivacyModal && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-white/15 p-6 shadow-2xl">
              <div className="flex items-center gap-2.5 text-emerald-400 font-extrabold text-lg">
                <Shield className="w-5 h-5" />
                <span>Privacy</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Bubble Storm does not collect, store or share any personal data. Your progress is saved only on your device.
              </p>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setShowPrivacyModal(false);
                }}
                className="mt-5 w-full min-h-[46px] rounded-2xl bg-slate-800 text-white font-bold text-base active:scale-[0.98] transition-transform"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* RESET CONFIRMATION MODAL */}
        {showResetConfirm && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-rose-400/30 p-6 shadow-2xl text-center">
              <h3 className="text-xl font-extrabold text-white">Reset All Progress?</h3>
              <p className="mt-2 text-sm text-slate-300">
                This will erase all unlocked levels, earned stars, coins, power-ups, and high scores on this device.
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  onClick={handleConfirmReset}
                  className="w-full min-h-[48px] rounded-2xl bg-rose-500 text-white font-extrabold text-base active:scale-[0.98] transition-transform"
                >
                  Yes, Reset Everything
                </button>
                <button
                  onClick={() => {
                    soundEngine.playClick();
                    setShowResetConfirm(false);
                  }}
                  className="w-full min-h-[46px] rounded-2xl bg-slate-800 text-slate-200 font-bold text-base active:scale-[0.98] transition-transform"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* iOS SAFARI INSTALL GUIDE MODAL */}
        {showIOSInstallModal && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-white/15 p-6 shadow-2xl">
              <h3 className="text-lg font-extrabold text-white">Install Bubble Storm</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                1. Tap the <strong className="text-white">Share</strong> button in your Safari toolbar.
                <br />
                2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
              </p>
              <button
                onClick={() => setShowIOSInstallModal(false)}
                className="mt-5 w-full min-h-[46px] rounded-2xl bg-slate-800 text-white font-bold text-base active:scale-[0.98] transition-transform"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* PORTRAIT LOCK GUARD ON MOBILE LANDSCAPE */}
        {isLandscapeMobile && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-6 text-center">
            <div>
              <h2 className="text-xl font-extrabold text-white">Rotate to Portrait</h2>
              <p className="mt-2 text-sm text-slate-300">
                Bubble Storm is designed for portrait mode. Please turn your device upright.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
