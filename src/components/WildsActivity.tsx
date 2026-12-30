import { useEffect, useRef, useState } from 'react';
import { ArrowUpCircle, Crosshair, Fish, Sparkles, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import type { RealmState, ResourceKey, Season } from '../engine/types';

interface WildsActivityProps {
  state: RealmState;
  season: Season;
  onUpgradeRod: () => void;
  onBuyBait: (kind: 'worm' | 'lure', amount: number) => void;
  onConsumeBait: (kind: 'worm' | 'lure') => void;
  onUpgradeBow: () => void;
  onBuyArrows: (amount: number) => void;
  onConsumeArrow: () => void;
  onClaimCatch: (
    resource: ResourceKey,
    amount: number,
    bonusGold: number,
    trophyName?: string,
  ) => void;
  onClose: () => void;
}

type WildsMode = 'fishing' | 'hunting';
type FishRarity = 'common' | 'rare' | 'epic' | 'legendary';

interface FishSpec {
  name: string;
  rarity: FishRarity;
  body: string;
  glow: string;
  size: number;
  speed: number;
  food: number;
  gold: number;
}

interface LootPopup {
  id: number;
  x: number;
  y: number;
  food: number;
  gold: number;
  tag?: string;
  color: string;
}

const ROD_TIERS = [
  { name: 'Willow Pole', netPct: '+0%', rarePct: '+0%', yieldMult: 1.0, doublePct: 0, color: '#9c6c34' },
  { name: 'Ash Rod', netPct: '+27%', rarePct: '+12%', yieldMult: 1.15, doublePct: 0, color: '#c48f45' },
  { name: 'Silver-Spool', netPct: '+54%', rarePct: '+24%', yieldMult: 1.3, doublePct: 10, color: '#b5d2e8' },
  { name: 'Royal Mithril', netPct: '+81%', rarePct: '+36%', yieldMult: 1.45, doublePct: 20, color: '#ffcf5c' },
];

const BOW_TIERS = [
  { name: 'Shortbow', drawLabel: '1.0×', aimPct: '+0%', yieldMult: 1.0, critGold: 4, color: '#9c6c34' },
  { name: 'Recurve', drawLabel: '1.25×', aimPct: '+18%', yieldMult: 1.15, critGold: 7, color: '#c98a3b' },
  { name: 'Longbow', drawLabel: '1.5×', aimPct: '+36%', yieldMult: 1.3, critGold: 11, color: '#b8d4e8' },
  { name: 'Royal Warbow', drawLabel: '1.75×', aimPct: '+55%', yieldMult: 1.45, critGold: 16, color: '#ffcf5c' },
];

function rollSeasonalFish(season: Season, rodLevel: number, bait: 'worm' | 'lure'): FishSpec {
  const lureBoost = bait === 'lure' ? 0.24 : 0;
  const rodBoost = (rodLevel - 1) * 0.12; // Matches +12% / +24% / +36% Rare+ odds!
  const r = Math.random();

  if (r < 0.08 + lureBoost * 0.45 + rodBoost * 0.35) {
    const names: Record<Season, string> = {
      spring: 'Golden Sturgeon',
      summer: 'Sunfin Salmon',
      autumn: 'Amber Pike',
      winter: 'Frostbite Char',
    };
    return {
      name: names[season],
      rarity: 'legendary',
      body: '#ff5247',
      glow: '#ff7043',
      size: 1.32,
      speed: 146,
      food: 26,
      gold: 30,
    };
  }
  if (r < 0.25 + lureBoost * 0.7 + rodBoost * 0.7) {
    return {
      name: 'Royal Pike',
      rarity: 'epic',
      body: '#ffca3a',
      glow: '#ffe066',
      size: 1.18,
      speed: 120,
      food: 16,
      gold: 14,
    };
  }
  if (r < 0.54 + lureBoost + rodBoost) {
    return {
      name: 'Emerald Carp',
      rarity: 'rare',
      body: '#36f2a3',
      glow: '#4de8b4',
      size: 1.06,
      speed: 94,
      food: 11,
      gold: 5,
    };
  }
  return {
    name: 'Silver Trout',
    rarity: 'common',
    body: '#9ad4ff',
    glow: '#c9e8ff',
    size: 0.94,
    speed: 68,
    food: 7,
    gold: 0,
  };
}

interface FlyingArrow {
  x: number;
  y: number;
  tx: number;
  ty: number;
  progress: number;
  charge: number;
}

export function WildsActivity({
  state,
  season,
  onUpgradeRod,
  onBuyBait,
  onConsumeBait,
  onUpgradeBow,
  onBuyArrows,
  onConsumeArrow,
  onClaimCatch,
  onClose,
}: WildsActivityProps) {
  const [mode, setMode] = useState<WildsMode>('fishing');
  const [baitKind, setBaitKind] = useState<'worm' | 'lure'>('worm');
  const [buyQty, setBuyQty] = useState<number>(5);
  const [arrowQty, setArrowQty] = useState<number>(6);
  const [fishPhase, setFishPhase] = useState<'ready' | 'reeling'>('ready');
  const [lootPopups, setLootPopups] = useState<LootPopup[]>([]);

  const fg = state.fishingGear ?? { rodLevel: 1, worms: 0, lures: 0 };
  const hg = state.huntingGear ?? { bowLevel: 1, arrows: 0 };
  const rodTier = ROD_TIERS[Math.min(3, fg.rodLevel - 1)];
  const bowTier = BOW_TIERS[Math.min(3, hg.bowLevel - 1)];

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const holdingRef = useRef(false);
  const modeRef = useRef(mode);
  const fishPhaseRef = useRef(fishPhase);
  const currentFishRef = useRef<FishSpec>(rollSeasonalFish(season, fg.rodLevel, 'worm'));
  const onClaimCatchRef = useRef(onClaimCatch);
  const rodLevelRef = useRef(fg.rodLevel);
  const bowLevelRef = useRef(hg.bowLevel);
  const arrowsRef = useRef(hg.arrows);
  const onConsumeArrowRef = useRef(onConsumeArrow);
  const popupIdRef = useRef(1);
  const popupTimersRef = useRef<Set<number>>(new Set());
  const riverBgRef = useRef<HTMLImageElement | null>(null);
  const forestBgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const rImg = new Image();
    rImg.src = '/assets/wilds/river_pier.jpg';
    rImg.onload = () => {
      riverBgRef.current = rImg;
    };
    const fImg = new Image();
    fImg.src = '/assets/wilds/forest_glade.jpg';
    fImg.onload = () => {
      forestBgRef.current = fImg;
    };
  }, []);

  modeRef.current = mode;
  fishPhaseRef.current = fishPhase;
  onClaimCatchRef.current = onClaimCatch;
  rodLevelRef.current = fg.rodLevel;
  bowLevelRef.current = hg.bowLevel;
  arrowsRef.current = hg.arrows;
  onConsumeArrowRef.current = onConsumeArrow;

  useEffect(() => {
    const timers = popupTimersRef.current;
    return () => {
      for (const tid of timers) window.clearTimeout(tid);
      timers.clear();
    };
  }, []);

  const pushLootPopup = (x: number, y: number, food: number, gold: number, color: string, tag?: string) => {
    const id = popupIdRef.current++;
    setLootPopups((prev) => [...prev.slice(-4), { id, x, y, food, gold, color, tag }]);
    const tid = window.setTimeout(() => {
      popupTimersRef.current.delete(tid);
      setLootPopups((prev) => prev.filter((p) => p.id !== id));
    }, 1500);
    popupTimersRef.current.add(tid);
  };

  // Fishing physics
  const barYRef = useRef(150);
  const barVelRef = useRef(0);
  const fishYRef = useRef(140);
  const fishTargetYRef = useRef(115);
  const catchProgRef = useRef(32);

  // Reworked Bow-Draw Free-Aim Hunting physics
  const aimPosRef = useRef({ x: 300, y: 145 });
  const drawingBowRef = useRef(false);
  const drawChargeRef = useRef(0);
  const arrowRef = useRef<FlyingArrow | null>(null);
  const quarryRef = useRef({
    kind: 'stag' as 'stag' | 'boar' | 'fox',
    x: 160,
    y: 165,
    vx: 72,
    vy: 14,
  });

  const respawnQuarry = () => {
    const r = Math.random();
    const kind = r < 0.45 ? 'stag' : r < 0.8 ? 'boar' : 'fox';
    const spd = kind === 'fox' ? 115 : kind === 'boar' ? 88 : 68;
    const fromLeft = Math.random() > 0.5;
    quarryRef.current = {
      kind,
      x: fromLeft ? 75 : 465,
      y: 135 + Math.random() * 80,
      vx: fromLeft ? spd : -spd,
      vy: (Math.random() - 0.5) * 34,
    };
  };

  const castFishingLine = () => {
    if (fishPhaseRef.current !== 'ready') return;
    const have = baitKind === 'worm' ? fg.worms : fg.lures;
    if (have <= 0) return;
    onConsumeBait(baitKind);
    sfx.playBellows();
    currentFishRef.current = rollSeasonalFish(season, fg.rodLevel, baitKind);
    barYRef.current = 150;
    barVelRef.current = 0;
    fishYRef.current = 140;
    fishTargetYRef.current = 110;
    catchProgRef.current = 30;
    fishPhaseRef.current = 'reeling';
    setFishPhase('reeling');
  };

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && modeRef.current === 'fishing') {
        e.preventDefault();
        holdingRef.current = true;
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') holdingRef.current = false;
    };
    const onRelease = () => {
      holdingRef.current = false;
      drawingBowRef.current = false;
      drawChargeRef.current = 0;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('mouseup', onRelease);
    window.addEventListener('blur', onRelease);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('mouseup', onRelease);
      window.removeEventListener('blur', onRelease);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastT = performance.now();
    let elapsed = 0;

    const loop = (nowT: number) => {
      const dt = Math.min(0.05, (nowT - lastT) / 1000);
      lastT = nowT;
      elapsed += dt;

      const curRodTier = ROD_TIERS[Math.min(3, rodLevelRef.current - 1)];
      const curBowTier = BOW_TIERS[Math.min(3, bowLevelRef.current - 1)];

      // 1. Fishing Physics (Rod level widens net bar & boosts yield + double catch!)
      const netHalfH = 26 + (rodLevelRef.current - 1) * 7;
      if (modeRef.current === 'fishing' && fishPhaseRef.current === 'reeling') {
        const f = currentFishRef.current;
        const accel = holdingRef.current ? -430 : 340;
        barVelRef.current = Math.max(-240, Math.min(240, barVelRef.current + accel * dt));
        barYRef.current = Math.max(24 + netHalfH, Math.min(236 - netHalfH, barYRef.current + barVelRef.current * dt));
        if (barYRef.current <= 25 + netHalfH || barYRef.current >= 235 - netHalfH) {
          barVelRef.current *= -0.22;
        }

        if (Math.abs(fishYRef.current - fishTargetYRef.current) < 10) {
          fishTargetYRef.current = 42 + Math.random() * 176;
        }
        const fDir = Math.sign(fishTargetYRef.current - fishYRef.current);
        fishYRef.current += fDir * (f.speed + Math.sin(elapsed * 4) * 28) * dt;

        const overlapping = Math.abs(fishYRef.current - barYRef.current) <= netHalfH + 6;
        catchProgRef.current = Math.max(
          0,
          Math.min(100, catchProgRef.current + (overlapping ? 34 : -22) * dt),
        );

        if (catchProgRef.current >= 100) {
          fishPhaseRef.current = 'ready';
          setFishPhase('ready');
          sfx.playFanfare();
          const isDouble = curRodTier.doublePct > 0 && Math.random() * 100 < curRodTier.doublePct;
          const mult = curRodTier.yieldMult * (isDouble ? 2 : 1);
          const foodAmt = Math.round(f.food * mult);
          const goldAmt = Math.round(f.gold * mult);
          onClaimCatchRef.current(
            'food',
            foodAmt,
            goldAmt,
            f.rarity === 'legendary' || f.rarity === 'epic' ? f.name : undefined,
          );
          pushLootPopup(
            260,
            Math.max(48, fishYRef.current - 12),
            foodAmt,
            goldAmt,
            f.body,
            isDouble ? '2× CATCH!' : f.rarity !== 'common' ? f.rarity.toUpperCase() : undefined,
          );
        } else if (catchProgRef.current <= 0) {
          fishPhaseRef.current = 'ready';
          setFishPhase('ready');
          sfx.playAnvilStrike(0, false);
          pushLootPopup(260, 120, 0, 0, '#ff7369', 'ESCAPED');
        }
      }

      // 2. Hunting Free-Aim Bow-Draw Physics
      if (modeRef.current === 'hunting') {
        const q = quarryRef.current;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        if (q.x < 75 || q.x > 480) q.vx *= -1;
        if (q.y < 120 || q.y > 225) q.vy *= -1;

        if (drawingBowRef.current) {
          const drawRate = 0.85 + (bowLevelRef.current - 1) * 0.25;
          drawChargeRef.current = Math.min(1, drawChargeRef.current + dt * drawRate);
        }

        const arr = arrowRef.current;
        if (arr) {
          arr.progress += dt * (3.4 + arr.charge * 3.0);
          if (arr.progress >= 1) {
            const dist = Math.hypot(arr.tx - q.x, arr.ty - q.y);
            const hitRadius = 20 + bowLevelRef.current * 4 + arr.charge * 12;
            if (dist <= hitRadius) {
              sfx.playFanfare();
              const isBullseye = arr.charge >= 0.8 && dist <= 16;
              const baseFood = q.kind === 'fox' ? 8 : q.kind === 'boar' ? 13 : 17;
              const baseGold = q.kind === 'fox' ? 12 : q.kind === 'boar' ? 6 : 8;
              const foodAmt = Math.round(baseFood * curBowTier.yieldMult);
              const goldAmt = Math.round(baseGold * curBowTier.yieldMult) + (isBullseye ? curBowTier.critGold : 0);
              const trophy = q.kind === 'fox' ? 'Silver Fox Pelt' : q.kind === 'stag' ? 'Royal Stag Antler' : undefined;
              onClaimCatchRef.current('food', foodAmt, goldAmt, trophy);
              pushLootPopup(
                q.x,
                Math.max(46, q.y - 24),
                foodAmt,
                goldAmt,
                isBullseye ? '#ffcf5c' : '#8fe87e',
                isBullseye ? 'BULLSEYE!' : undefined,
              );
              respawnQuarry();
            } else {
              sfx.playAnvilStrike(0, false);
              pushLootPopup(arr.tx, Math.max(46, arr.ty - 14), 0, 0, '#ff8a80', 'MISS');
            }
            arrowRef.current = null;
          }
        }
      }

      // 3. Render Canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          if (modeRef.current === 'fishing') {
            if (riverBgRef.current) {
              ctx.drawImage(riverBgRef.current, 0, 0, w, h);
              ctx.fillStyle = season === 'winter' ? 'rgba(180, 215, 240, 0.2)' : 'rgba(8, 22, 32, 0.16)';
              ctx.fillRect(0, 0, w, h);
            } else {
              const sky = ctx.createLinearGradient(0, 0, 0, h);
              sky.addColorStop(0, season === 'winter' ? '#496a82' : '#265370');
              sky.addColorStop(1, '#0c1f2e');
              ctx.fillStyle = sky;
              ctx.fillRect(0, 0, w, h);
            }

            ctx.strokeStyle = 'rgba(215, 242, 255, 0.16)';
            ctx.lineWidth = 2;
            for (let r = 0; r < 5; r++) {
              const ry = 50 + r * 44;
              ctx.beginPath();
              ctx.moveTo(110, ry + Math.sin(elapsed * 2.2 + r) * 4);
              ctx.quadraticCurveTo(w / 2, ry - Math.sin(elapsed * 2.2 + r) * 6, w - 20, ry);
              ctx.stroke();
            }

            // Wooden Pier + Illustrated Fisher NPC
            ctx.fillStyle = '#5e3b1f';
            ctx.fillRect(0, 175, 138, 16);
            ctx.fillRect(24, 191, 10, 70);
            ctx.fillRect(108, 191, 10, 70);

            const bob = Math.sin(elapsed * (fishPhaseRef.current === 'reeling' ? 8 : 2.2)) * 2.5;
            ctx.fillStyle = '#36593d';
            ctx.beginPath();
            ctx.roundRect(54, 128 + bob, 28, 46, 6);
            ctx.fill();
            ctx.fillStyle = '#e8ba92';
            ctx.beginPath();
            ctx.arc(68, 114 + bob, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#c9a35b';
            ctx.beginPath();
            ctx.ellipse(68, 104 + bob, 18, 5, 0, 0, Math.PI * 2);
            ctx.fill();

            // Tier-colored Fishing Rod + Bending Line
            const rodTipX = 165;
            const rodTipY = 76 + (fishPhaseRef.current === 'reeling' ? Math.sin(elapsed * 12) * 8 : 0);
            ctx.strokeStyle = curRodTier.color;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(80, 144 + bob);
            ctx.quadraticCurveTo(122, 95, rodTipX, rodTipY);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(240, 248, 255, 0.78)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(rodTipX, rodTipY);
            ctx.lineTo(256, fishYRef.current);
            ctx.stroke();

            // Catch Track
            ctx.fillStyle = 'rgba(10, 18, 28, 0.82)';
            ctx.strokeStyle = '#c49a52';
            ctx.lineWidth = 2;
            ctx.fillRect(232, 24, 52, 212);
            ctx.strokeRect(232, 24, 52, 212);

            // Warm Amber Net Frame (NEVER tints the fish green!)
            ctx.fillStyle = 'rgba(245, 207, 118, 0.24)';
            ctx.strokeStyle = '#f5cf76';
            ctx.lineWidth = 2;
            ctx.fillRect(236, barYRef.current - netHalfH, 44, netHalfH * 2);
            ctx.strokeRect(236, barYRef.current - netHalfH, 44, netHalfH * 2);

            // Rarity-Glowing Distinct Fish!
            const f = currentFishRef.current;
            const sz = f.size;
            ctx.save();
            ctx.translate(258, fishYRef.current);
            ctx.shadowColor = f.glow;
            ctx.shadowBlur = f.rarity === 'common' ? 8 : 20;
            ctx.fillStyle = f.body;
            ctx.beginPath();
            ctx.ellipse(0, 0, 15 * sz, 8 * sz, 0, 0, Math.PI * 2);
            ctx.fill();
            // Tail fin
            ctx.beginPath();
            ctx.moveTo(-13 * sz, 0);
            ctx.lineTo(-21 * sz, -7 * sz);
            ctx.lineTo(-21 * sz, 7 * sz);
            ctx.closePath();
            ctx.fill();
            // Crown/dorsal fin for Epic & Legendary
            if (f.rarity === 'epic' || f.rarity === 'legendary') {
              ctx.fillStyle = '#fff5b8';
              ctx.beginPath();
              ctx.moveTo(-4 * sz, -7 * sz);
              ctx.lineTo(2 * sz, -14 * sz);
              ctx.lineTo(6 * sz, -6 * sz);
              ctx.closePath();
              ctx.fill();
            }
            // Eye
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#111921';
            ctx.beginPath();
            ctx.arc(8 * sz, -2 * sz, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Catch Progress Bar
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(298, 24, 16, 212);
            const progH = (catchProgRef.current / 100) * 212;
            ctx.fillStyle = f.body;
            ctx.fillRect(298, 236 - progH, 16, progH);
          } else {
            if (forestBgRef.current) {
              ctx.drawImage(forestBgRef.current, 0, 0, w, h);
              ctx.fillStyle = season === 'winter' ? 'rgba(185, 215, 240, 0.22)' : 'rgba(10, 20, 10, 0.14)';
              ctx.fillRect(0, 0, w, h);
            } else {
              const bg = ctx.createLinearGradient(0, 0, 0, h);
              bg.addColorStop(0, season === 'winter' ? '#496175' : '#2d4d27');
              bg.addColorStop(1, season === 'winter' ? '#2c3d4c' : '#182b14');
              ctx.fillStyle = bg;
              ctx.fillRect(0, 0, w, h);
            }

            // Illustrated Medieval Hunter NPC kneeling bottom-left
            ctx.fillStyle = '#324f2d';
            ctx.beginPath();
            ctx.roundRect(22, 198, 30, 56, 8);
            ctx.fill();
            ctx.fillStyle = '#e8ba92';
            ctx.beginPath();
            ctx.arc(38, 186, 11, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#243b20';
            ctx.beginPath();
            ctx.arc(38, 184, 12, Math.PI, 0);
            ctx.fill();

            // Tier-Colored Animated Bow
            ctx.strokeStyle = curBowTier.color;
            ctx.lineWidth = 3.2;
            ctx.beginPath();
            ctx.arc(54, 206, 18 + drawChargeRef.current * 4, -Math.PI * 0.45, Math.PI * 0.45);
            ctx.stroke();

            // Animated Bounding Quarry
            const q = quarryRef.current;
            const bound = Math.abs(Math.sin(elapsed * 9)) * 6;
            const dir = q.vx >= 0 ? 1 : -1;
            ctx.save();
            ctx.translate(q.x, q.y - bound);
            ctx.scale(dir, 1);
            ctx.fillStyle = q.kind === 'fox' ? '#dce6f0' : q.kind === 'stag' ? '#a66b38' : '#5e4334';
            ctx.beginPath();
            ctx.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(20, -10, 8, 0, Math.PI * 2);
            ctx.fill();
            if (q.kind === 'stag') {
              ctx.strokeStyle = '#e6d3b3';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(22, -16);
              ctx.lineTo(28, -28);
              ctx.moveTo(24, -22);
              ctx.lineTo(18, -28);
              ctx.stroke();
            }
            ctx.restore();

            // Flying Arrow
            const arr = arrowRef.current;
            if (arr) {
              const curX = arr.x + (arr.tx - arr.x) * arr.progress;
              const curY = arr.y + (arr.ty - arr.y) * arr.progress - Math.sin(arr.progress * Math.PI) * 34;
              ctx.strokeStyle = '#ffe580';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(curX - 12, curY + 4);
              ctx.lineTo(curX, curY);
              ctx.stroke();
            }

            // Free-Aim Reticle
            const ap = aimPosRef.current;
            const rSize = Math.max(10, 28 - drawChargeRef.current * 16);
            ctx.strokeStyle = drawChargeRef.current > 0.78 ? '#ffcf5c' : '#9ef28d';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(ap.x, ap.y, rSize, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(ap.x - rSize - 5, ap.y);
            ctx.lineTo(ap.x + rSize + 5, ap.y);
            ctx.moveTo(ap.x, ap.y - rSize - 5);
            ctx.lineTo(ap.x, ap.y + rSize + 5);
            ctx.stroke();
          }
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [season]);

  const rodMult = Math.pow(2.2, fg.rodLevel - 1);
  const rodUpgradeCostGold = Math.round(110 * rodMult);
  const rodUpgradeCostWood = Math.round(75 * rodMult);
  const rodUpgradeCostIron = Math.round(12 * rodMult);
  const bowMult = Math.pow(2.2, hg.bowLevel - 1);
  const bowUpgradeCostGold = Math.round(125 * bowMult);
  const bowUpgradeCostWood = Math.round(85 * bowMult);
  const bowUpgradeCostIron = Math.round(18 * bowMult);

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(920px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Hand-Painted Animated Fisher / Hunter Portrait */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src={mode === 'fishing' ? '/assets/portraits/fisher.jpg' : '/assets/portraits/hunter.jpg'}
              alt={mode === 'fishing' ? 'River Fisher' : 'Woodland Hunter'}
              className={`ck-portrait-img ${fishPhase === 'reeling' ? 'excited' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">
              {mode === 'fishing' ? 'River Fisher' : 'Woodland Hunter'}
            </div>
            <div className="ck-portrait-role">
              {mode === 'fishing' ? `Rod Lv.${fg.rodLevel}` : `Bow Lv.${hg.bowLevel}`}
            </div>
          </div>
        </div>

        {/* RIGHT STAGE: Interactive Pier / Hunt Workspace */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_wilds.png" alt="Wilds" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>The Wilds</span>
            <div className="ck-inline-tabs">
              <button
                className={`ck-mini-tab ${mode === 'fishing' ? 'active' : ''}`}
                onClick={() => setMode('fishing')}
              >
                <Fish size={12} /> Pier
              </button>
              <button
                className={`ck-mini-tab ${mode === 'hunting' ? 'active' : ''}`}
                onClick={() => {
                  setMode('hunting');
                  respawnQuarry();
                }}
              >
                <Crosshair size={12} /> Hunt
              </button>
            </div>
            <button className="close-btn" style={{ color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          {/* Visual Tool Progression & Perks Strip */}
          {mode === 'fishing' ? (
            <div className="tool-perk-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg viewBox="0 0 44 44" width="38" height="38" className="tool-icon-box">
                  <path d="M8,36 Q18,16 36,8" fill="none" stroke={rodTier.color} strokeWidth="3.5" strokeLinecap="round" />
                  <line x1="36" y1="8" x2="36" y2="30" stroke="#e6f4ff" strokeWidth="1.4" />
                  <circle cx="36" cy="32" r="3" fill="#ffbe42" />
                </svg>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#ffe5a3' }}>
                    {rodTier.name} <span style={{ opacity: 0.7 }}>Lv.{fg.rodLevel}</span>
                  </div>
                  <div className="perk-badge-row">
                    <span className="perk-badge">Net {rodTier.netPct}</span>
                    <span className="perk-badge">Rare {rodTier.rarePct}</span>
                    <span className="perk-badge">
                      <img src="/assets/icons/res_food.png" alt="" />×{rodTier.yieldMult}
                    </span>
                    {rodTier.doublePct > 0 && (
                      <span className="perk-badge gold">
                        <Sparkles size={10} /> 2× {rodTier.doublePct}%
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {fg.rodLevel < 4 && (
                <button
                  className="parchment-btn gold ck-upgrade-btn"
                  disabled={
                    state.resources.gold < rodUpgradeCostGold ||
                    state.resources.wood < rodUpgradeCostWood ||
                    state.resources.iron < rodUpgradeCostIron
                  }
                  onClick={() => {
                    sfx.playFanfare();
                    onUpgradeRod();
                  }}
                >
                  <ArrowUpCircle size={13} /> Lv.{fg.rodLevel + 1}
                  <span className="ck-mini-cost">
                    <span className={state.resources.gold < rodUpgradeCostGold ? 'missing-val' : ''}>
                      <img src="/assets/icons/res_gold.png" alt="" />{rodUpgradeCostGold}
                    </span>
                    <span className={state.resources.wood < rodUpgradeCostWood ? 'missing-val' : ''} style={{ marginLeft: 3 }}>
                      <img src="/assets/icons/res_wood.png" alt="" />{rodUpgradeCostWood}
                    </span>
                    {rodUpgradeCostIron > 0 && (
                      <span className={state.resources.iron < rodUpgradeCostIron ? 'missing-val' : ''} style={{ marginLeft: 3 }}>
                        <img src="/assets/icons/res_iron.png" alt="" />{rodUpgradeCostIron}
                      </span>
                    )}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="tool-perk-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg viewBox="0 0 44 44" width="38" height="38" className="tool-icon-box">
                  <path d="M14,6 Q34,22 14,38" fill="none" stroke={bowTier.color} strokeWidth="3.5" strokeLinecap="round" />
                  <line x1="14" y1="6" x2="14" y2="38" stroke="#e6d3b3" strokeWidth="1.2" />
                  <line x1="10" y1="22" x2="36" y2="22" stroke="#ffe580" strokeWidth="2.2" />
                </svg>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#ffe5a3' }}>
                    {bowTier.name} <span style={{ opacity: 0.7 }}>Lv.{hg.bowLevel}</span>
                  </div>
                  <div className="perk-badge-row">
                    <span className="perk-badge">Draw {bowTier.drawLabel}</span>
                    <span className="perk-badge">Aim {bowTier.aimPct}</span>
                    <span className="perk-badge">
                      <img src="/assets/icons/res_food.png" alt="" />×{bowTier.yieldMult}
                    </span>
                    <span className="perk-badge gold">
                      Crit +<img src="/assets/icons/res_gold.png" alt="" />{bowTier.critGold}
                    </span>
                  </div>
                </div>
              </div>
              {hg.bowLevel < 4 && (
                <button
                  className="parchment-btn gold ck-upgrade-btn"
                  disabled={
                    state.resources.gold < bowUpgradeCostGold ||
                    state.resources.wood < bowUpgradeCostWood ||
                    state.resources.iron < bowUpgradeCostIron
                  }
                  onClick={() => {
                    sfx.playFanfare();
                    onUpgradeBow();
                  }}
                >
                  <ArrowUpCircle size={13} /> Lv.{hg.bowLevel + 1}
                  <span className="ck-mini-cost">
                    <span className={state.resources.gold < bowUpgradeCostGold ? 'missing-val' : ''}>
                      <img src="/assets/icons/res_gold.png" alt="" />{bowUpgradeCostGold}
                    </span>
                    <span className={state.resources.wood < bowUpgradeCostWood ? 'missing-val' : ''} style={{ marginLeft: 3 }}>
                      <img src="/assets/icons/res_wood.png" alt="" />{bowUpgradeCostWood}
                    </span>
                    <span className={state.resources.iron < bowUpgradeCostIron ? 'missing-val' : ''} style={{ marginLeft: 3 }}>
                      <img src="/assets/icons/res_iron.png" alt="" />{bowUpgradeCostIron}
                    </span>
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Clear Bait / Quiver Selector + Typed Quantity Buy Box */}
          {mode === 'fishing' ? (
            <div className="wilds-supply-strip">
              <div className="wilds-bait-group">
                <button
                  className={`wilds-bait-tile ${baitKind === 'worm' ? 'active' : ''}`}
                  onClick={() => setBaitKind('worm')}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18">
                    <path d="M4,16 Q9,6 13,13 Q17,19 20,8" fill="none" stroke="#e08982" strokeWidth="3.2" strokeLinecap="round" />
                  </svg>
                  <div>
                    <div className="wilds-bait-name">Worms</div>
                    <div className="wilds-bait-stock">Owned: {fg.worms}</div>
                  </div>
                </button>
                <button
                  className={`wilds-bait-tile ${baitKind === 'lure' ? 'active' : ''}`}
                  onClick={() => setBaitKind('lure')}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18">
                    <ellipse cx="11" cy="12" rx="7" ry="4" fill="#ffbe42" />
                    <path d="M17,12 L22,8 L22,16 Z" fill="#ff5e47" />
                  </svg>
                  <div>
                    <div className="wilds-bait-name">Golden Lures</div>
                    <div className="wilds-bait-stock">Owned: {fg.lures}</div>
                  </div>
                </button>
              </div>

              <div className="wilds-buy-box">
                <span className="wilds-buy-label">
                  Buy {baitKind === 'worm' ? 'Worms' : 'Lures'}:
                </span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={buyQty}
                  onChange={(e) => setBuyQty(Math.max(1, Math.min(99, Math.floor(Number(e.target.value) || 1))))}
                  className="wilds-qty-input"
                  aria-label="Quantity to buy"
                />
                <button
                  className="parchment-btn gold ck-bait-btn"
                  disabled={state.resources.gold < (baitKind === 'worm' ? 6 : 32) * buyQty}
                  onClick={() => {
                    sfx.playCoin();
                    onBuyBait(baitKind, buyQty);
                  }}
                >
                  Buy
                  <span
                    className={`ck-mini-cost ${
                      state.resources.gold < (baitKind === 'worm' ? 6 : 32) * buyQty ? 'missing-val' : ''
                    }`}
                  >
                    <img src="/assets/icons/res_gold.png" alt="" />
                    {(baitKind === 'worm' ? 6 : 32) * buyQty}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="wilds-supply-strip">
              <div className="wilds-bait-tile active" style={{ cursor: 'default' }}>
                <svg viewBox="0 0 24 24" width="18" height="18">
                  <line x1="4" y1="20" x2="19" y2="5" stroke="#d9b37c" strokeWidth="2.5" />
                  <polygon points="20,4 14,5 19,10" fill="#d4dee6" />
                </svg>
                <div>
                  <div className="wilds-bait-name">Hunting Arrows</div>
                  <div className="wilds-bait-stock">Quiver: {hg.arrows}</div>
                </div>
              </div>

              <div className="wilds-buy-box">
                <span className="wilds-buy-label">Buy Arrows:</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={arrowQty}
                  onChange={(e) => setArrowQty(Math.max(1, Math.min(99, Math.floor(Number(e.target.value) || 1))))}
                  className="wilds-qty-input"
                  aria-label="Arrows to buy"
                />
                <button
                  className="parchment-btn gold ck-bait-btn"
                  disabled={state.resources.gold < 8 * arrowQty || state.resources.wood < 2 * arrowQty}
                  onClick={() => {
                    sfx.playCoin();
                    onBuyArrows(arrowQty);
                  }}
                >
                  Buy
                  <span className="ck-mini-cost">
                    <span className={state.resources.gold < 8 * arrowQty ? 'missing-val' : ''}>
                      <img src="/assets/icons/res_gold.png" alt="" />{8 * arrowQty}
                    </span>
                    <span className={state.resources.wood < 2 * arrowQty ? 'missing-val' : ''} style={{ marginLeft: 3 }}>
                      <img src="/assets/icons/res_wood.png" alt="" />{2 * arrowQty}
                    </span>
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Canvas + Floating Loot Popups Overlay */}
          <div style={{ position: 'relative', width: 540, maxWidth: '100%' }}>
            <canvas
              ref={canvasRef}
              width={540}
              height={260}
              className="forge-canvas"
              onMouseMove={(e) => {
                if (mode !== 'hunting' || !canvasRef.current) return;
                const rect = canvasRef.current.getBoundingClientRect();
                aimPosRef.current = {
                  x: ((e.clientX - rect.left) / rect.width) * canvasRef.current.width,
                  y: ((e.clientY - rect.top) / rect.height) * canvasRef.current.height,
                };
              }}
              onMouseDown={() => {
                if (mode === 'fishing') {
                  holdingRef.current = true;
                } else if (arrowsRef.current > 0 && !arrowRef.current) {
                  drawingBowRef.current = true;
                  drawChargeRef.current = 0.15;
                }
              }}
              onMouseUp={() => {
                if (mode === 'fishing') {
                  holdingRef.current = false;
                } else if (drawingBowRef.current) {
                  drawingBowRef.current = false;
                  if (arrowsRef.current > 0) {
                    onConsumeArrowRef.current();
                    sfx.playBellows();
                    arrowRef.current = {
                      x: 56,
                      y: 204,
                      tx: aimPosRef.current.x,
                      ty: aimPosRef.current.y,
                      progress: 0,
                      charge: drawChargeRef.current,
                    };
                  }
                  drawChargeRef.current = 0;
                }
              }}
            />

            {/* Animated Floating Loot Notifications! */}
            {lootPopups.map((p) => (
              <div
                key={p.id}
                className="wilds-loot-pop"
                style={{ left: `${(p.x / 540) * 100}%`, top: `${(p.y / 260) * 100}%`, color: p.color }}
              >
                {p.tag && <span className="wilds-loot-tag">{p.tag}</span>}
                {p.food > 0 && (
                  <span className="wilds-loot-val">
                    <img src="/assets/icons/res_food.png" alt="" />+{p.food}
                  </span>
                )}
                {p.gold > 0 && (
                  <span className="wilds-loot-val">
                    <img src="/assets/icons/res_gold.png" alt="" />+{p.gold}
                  </span>
                )}
              </div>
            ))}
          </div>

          {mode === 'fishing' ? (
            fishPhase === 'ready' ? (
              <button
                className="parchment-btn gold"
                style={{ padding: '8px 28px', display: 'flex', alignItems: 'center', gap: 6 }}
                disabled={baitKind === 'worm' ? fg.worms <= 0 : fg.lures <= 0}
                onClick={castFishingLine}
              >
                <Fish size={15} /> Cast ({baitKind === 'worm' ? '1 Worm' : '1 Lure'})
              </button>
            ) : (
              <div className="wilds-hint">Hold Click or Space to keep the amber net over the fish!</div>
            )
          ) : (
            <div className="wilds-hint">Aim with mouse · Hold Click to draw bow · Release to fire!</div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
