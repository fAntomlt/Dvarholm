import { useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Hammer, Leaf, Shield, Sparkles, Swords, Users, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { BUILDINGS, FORGE_BLUEPRINTS, type ForgeBlueprint } from '../engine/catalog';
import { canAfford } from '../engine/simulation';
import type { ForgeQuality, HeroRole, QuenchType, RealmState, ResourceKey } from '../engine/types';

interface MastersForgeProps {
  state: RealmState;
  onCompleteForge: (
    blueprint: ForgeBlueprint,
    score: number,
    quench: QuenchType,
    targetBuildingId?: string,
  ) => void;
  onClose: () => void;
}

type ForgeStage = 'idle' | 'heat' | 'hammer' | 'quench' | 'result';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Hotspot {
  x: number;
  y: number;
  radius: number;
  ringProgress: number;
}

interface HammerSwing {
  x: number;
  y: number;
  progress: number; // 0 -> 1
}

const RESOURCE_ICON: Record<ResourceKey, string> = {
  wood: '/assets/icons/res_wood.png',
  stone: '/assets/icons/res_stone.png',
  food: '/assets/icons/res_food.png',
  gold: '/assets/icons/res_gold.png',
  iron: '/assets/icons/res_iron.png',
  firewood: '/assets/icons/res_firewood.png',
  herbs: '/assets/icons/res_herbs.png',
};

const QUALITY_COLORS: Record<ForgeQuality, string> = {
  rough: '#9c9284',
  solid: '#c9a66b',
  fine: '#6fd17d',
  masterwork: '#f5cb5c',
  mythic: '#ff7b47',
};

const CLASS_STYLE: Record<HeroRole, { accent: string; iconColor: string; label: string }> = {
  Vanguard: { accent: 'rgba(118, 168, 212, 0.55)', iconColor: '#8ebce0', label: 'Vanguard' },
  Ranger: { accent: 'rgba(122, 184, 134, 0.55)', iconColor: '#8cc997', label: 'Ranger' },
  Berserker: { accent: 'rgba(204, 114, 96, 0.55)', iconColor: '#d98c7a', label: 'Berserker' },
  Herbalist: { accent: 'rgba(166, 134, 198, 0.55)', iconColor: '#bfa1de', label: 'Herbalist' },
};

function ClassRoleIcon({ role }: { role: HeroRole }) {
  if (role === 'Vanguard') return <Shield size={11} color={CLASS_STYLE.Vanguard.iconColor} />;
  if (role === 'Ranger') return <Crosshair size={11} color={CLASS_STYLE.Ranger.iconColor} />;
  if (role === 'Berserker') return <Swords size={11} color={CLASS_STYLE.Berserker.iconColor} />;
  return <Leaf size={11} color={CLASS_STYLE.Herbalist.iconColor} />;
}

interface BlueprintGroup {
  key: string;
  label: string;
  accent: string;
  role?: HeroRole | 'universal';
  ids: string[];
}

const FORGE_GROUPS: BlueprintGroup[] = [
  {
    key: 'universal',
    label: 'Estate & Universal',
    accent: 'rgba(204, 168, 102, 0.52)',
    role: 'universal',
    ids: ['reinforced_beams', 'master_plowshare'],
  },
  {
    key: 'vanguard',
    label: 'Vanguard',
    accent: CLASS_STYLE.Vanguard.accent,
    role: 'Vanguard',
    ids: ['iron_shortsword', 'heater_shield'],
  },
  {
    key: 'berserker',
    label: 'Berserker',
    accent: CLASS_STYLE.Berserker.accent,
    role: 'Berserker',
    ids: ['bearded_axe', 'war_horn_charm'],
  },
  {
    key: 'ranger',
    label: 'Ranger',
    accent: CLASS_STYLE.Ranger.accent,
    role: 'Ranger',
    ids: ['ashwood_longbow', 'buckler_bracer'],
  },
  {
    key: 'herbalist',
    label: 'Herbalist',
    accent: CLASS_STYLE.Herbalist.accent,
    role: 'Herbalist',
    ids: ['elder_staff', 'runic_ward'],
  },
];

function getBlueprintClassMeta(item: ForgeBlueprint): {
  accent: string;
  tooltip: string;
} {
  if (item.category === 'beam') {
    return {
      accent: 'rgba(204, 162, 92, 0.52)',
      tooltip: 'Estate Construction Beam',
    };
  }
  if (!item.allowedRoles || item.allowedRoles.length === 0) {
    return {
      accent: 'rgba(204, 168, 102, 0.52)',
      tooltip: 'All Hero Classes',
    };
  }
  const primary = CLASS_STYLE[item.allowedRoles[0]];
  return {
    accent: primary.accent,
    tooltip: item.allowedRoles.join(' / '),
  };
}

function scoreToQuality(score: number): ForgeQuality {
  if (score >= 94) return 'mythic';
  if (score >= 82) return 'masterwork';
  if (score >= 65) return 'fine';
  if (score >= 45) return 'solid';
  return 'rough';
}

/** Crisp visual medieval blueprint icon so every craftable item looks distinct (Law 10 & 11) */
function BlueprintIcon({ id }: { id: string }) {
  const iconMap: Record<string, string> = {
    reinforced_beams: '/assets/icons/bp_beams.png',
    iron_shortsword: '/assets/icons/bp_shortsword.png',
    bearded_axe: '/assets/icons/bp_axe.png',
    ashwood_longbow: '/assets/icons/icon_bow.png',
    elder_staff: '/assets/icons/res_herbs.png',
    heater_shield: '/assets/icons/bp_shield.png',
    buckler_bracer: '/assets/icons/bp_shield.png',
    runic_ward: '/assets/icons/rec_salve.png',
    master_plowshare: '/assets/icons/bp_plowshare.png',
    war_horn_charm: '/assets/icons/ui_delves.png',
  };
  return (
    <img
      src={iconMap[id] ?? '/assets/icons/ui_forge.png'}
      alt={id}
      className="bp-svg-icon"
      style={{ objectFit: 'contain' }}
    />
  );
}

/** Draws the exact glowing silhouette of the chosen blueprint on the anvil! */
function drawForgedShape(
  ctx: CanvasRenderingContext2D,
  bpId: string,
  fillStyle: string,
  glowColor: string,
  temp: number,
) {
  ctx.save();
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 14 + temp * 0.16;
  ctx.fillStyle = fillStyle;
  ctx.strokeStyle = 'rgba(255, 245, 200, 0.45)';
  ctx.lineWidth = 1.8;

  ctx.beginPath();
  if (bpId === 'iron_shortsword') {
    // Sword blade + crossguard + tang
    ctx.moveTo(125, 138);
    ctx.lineTo(175, 138);
    ctx.lineTo(175, 120);
    ctx.lineTo(190, 120);
    ctx.lineTo(190, 131);
    ctx.lineTo(395, 131);
    ctx.lineTo(428, 143);
    ctx.lineTo(395, 155);
    ctx.lineTo(190, 155);
    ctx.lineTo(190, 166);
    ctx.lineTo(175, 166);
    ctx.lineTo(175, 148);
    ctx.lineTo(125, 148);
    ctx.closePath();
  } else if (bpId === 'bearded_axe') {
    // Curved Nordic bearded axe head
    ctx.moveTo(185, 118);
    ctx.lineTo(300, 112);
    ctx.quadraticCurveTo(368, 125, 360, 174);
    ctx.quadraticCurveTo(305, 184, 278, 154);
    ctx.lineTo(185, 150);
    ctx.closePath();
  } else if (bpId === 'heater_shield') {
    // Medieval heater shield plate lying on anvil
    ctx.moveTo(185, 108);
    ctx.lineTo(355, 108);
    ctx.lineTo(355, 142);
    ctx.quadraticCurveTo(350, 166, 270, 176);
    ctx.quadraticCurveTo(190, 166, 185, 142);
    ctx.closePath();
  } else if (bpId === 'master_plowshare') {
    // Swept curved plowshare blade
    ctx.moveTo(135, 156);
    ctx.quadraticCurveTo(255, 156, 395, 112);
    ctx.lineTo(412, 134);
    ctx.quadraticCurveTo(290, 174, 145, 168);
    ctx.closePath();
  } else {
    // Reinforced Ironwork & Construction Beams (iron-banded truss)
    ctx.roundRect(128, 124, 284, 38, 6);
  }
  ctx.fill();
  ctx.stroke();

  // Extra visual rivets / bands on Beams & Shield
  if (bpId === 'reinforced_beams') {
    ctx.fillStyle = 'rgba(40, 28, 22, 0.55)';
    ctx.fillRect(175, 122, 18, 42);
    ctx.fillRect(261, 122, 18, 42);
    ctx.fillRect(347, 122, 18, 42);
  } else if (bpId === 'heater_shield') {
    ctx.beginPath();
    ctx.arc(270, 136, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 232, 150, 0.35)';
    ctx.fill();
  }
  ctx.restore();
}

export function MastersForge({
  state,
  onCompleteForge,
  onClose,
}: MastersForgeProps) {
  const [selectedBpId, setSelectedBpId] = useState<string>(FORGE_BLUEPRINTS[0].id);
  const [stage, setStage] = useState<ForgeStage>('idle');
  const [heat, setHeat] = useState(20);
  const [heatHold, setHeatHold] = useState(0);
  const [heatScore, setHeatScore] = useState(0);
  const [strikesDone, setStrikesDone] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lastCallout, setLastCallout] = useState<string | null>(null);
  const [quenchMeter, setQuenchMeter] = useState(50);
  const [forgeTab, setForgeTab] = useState<'anvil' | 'armory'>('anvil');
  const [resultInfo, setResultInfo] = useState<{
    bpName: string;
    quality: ForgeQuality;
    score: number;
    quench: QuenchType;
    isBeam: boolean;
    shavedBuild: boolean;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const forgeImgsRef = useRef<Record<string, HTMLImageElement>>({});

  useEffect(() => {
    const manifest: Record<string, string> = {
      anvil: '/assets/forge/anvil.png',
      hammer: '/assets/forge/hammer.png',
      bellows: '/assets/forge/bellows.png',
      barrel: '/assets/forge/quench_barrel.png',
      reinforced_beams: '/assets/icons/bp_beams.png',
      iron_shortsword: '/assets/icons/bp_shortsword.png',
      bearded_axe: '/assets/icons/bp_axe.png',
      ashwood_longbow: '/assets/icons/icon_bow.png',
      elder_staff: '/assets/icons/res_herbs.png',
      heater_shield: '/assets/icons/bp_shield.png',
      buckler_bracer: '/assets/icons/bp_shield.png',
      runic_ward: '/assets/icons/rec_salve.png',
      master_plowshare: '/assets/icons/bp_plowshare.png',
      war_horn_charm: '/assets/icons/ui_delves.png',
    };
    for (const [key, src] of Object.entries(manifest)) {
      const img = new Image();
      img.src = src;
      img.onload = () => {
        forgeImgsRef.current[key] = img;
      };
    }
  }, []);
  const sparksRef = useRef<Spark[]>([]);
  const hotspotRef = useRef<Hotspot | null>(null);
  const hammerSwingRef = useRef<HammerSwing | null>(null);
  const shakeRef = useRef(0);
  const heatRef = useRef(heat);
  const heatHoldRef = useRef(0);
  const strikeScoresRef = useRef<number[]>([]);
  const stageRef = useRef(stage);
  const bpIdRef = useRef(selectedBpId);
  const quenchDirRef = useRef(1);
  const quenchMeterRef = useRef(50);

  bpIdRef.current = selectedBpId;

  const bp = FORGE_BLUEPRINTS.find((b) => b.id === selectedBpId) ?? FORGE_BLUEPRINTS[0];
  const activeBuild =
    state.buildings.find((b) => Boolean(b.construction)) ??
    (state.husbandry ?? []).find((u) => Boolean(u.construction)) ??
    null;
  const affordable = canAfford(state.resources, bp.cost);
  const forgeLevel = Math.floor((state.forgeXp ?? 0) / 100) + 1;

  function spawnSparks(x: number, y: number, count: number, color: string) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 210;
      sparksRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.42,
        color,
        size: 2 + Math.random() * 2.6,
      });
    }
  }

  function spawnNextHotspot() {
    hotspotRef.current = {
      x: 185 + Math.random() * 175,
      y: 138 + (Math.random() - 0.5) * 26,
      radius: 22,
      ringProgress: 0,
    };
  }

  const startForging = () => {
    if (!affordable) return;
    sfx.playBellows();
    stageRef.current = 'heat';
    heatRef.current = 28;
    heatHoldRef.current = 0;
    strikeScoresRef.current = [];
    quenchMeterRef.current = 50;
    hotspotRef.current = null;
    hammerSwingRef.current = null;
    setStage('heat');
    setHeat(28);
    setHeatHold(0);
    setHeatScore(0);
    setStrikesDone(0);
    setCombo(0);
    setLastCallout('Pump Bellows — hold inside the green sweet spot!');
    setResultInfo(null);
  };

  const pumpBellows = () => {
    if (stageRef.current !== 'heat') return;
    sfx.playBellows();
    heatRef.current = Math.min(100, heatRef.current + 15);
    setHeat(heatRef.current);
    spawnSparks(270, 165, 12, '#ffae42');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && stageRef.current === 'heat') {
        e.preventDefault();
        pumpBellows();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastT = performance.now();

    const loop = (nowT: number) => {
      const dt = Math.min(0.05, (nowT - lastT) / 1000);
      lastT = nowT;

      if (stageRef.current === 'heat') {
        const nextHeat = Math.max(8, heatRef.current - 17 * dt);
        heatRef.current = nextHeat;
        setHeat(nextHeat);

        if (nextHeat >= 64 && nextHeat <= 86) {
          const nextHold = Math.min(100, heatHoldRef.current + dt * 42);
          heatHoldRef.current = nextHold;
          setHeatHold(nextHold);
          if (nextHold >= 100) {
            stageRef.current = 'hammer';
            setHeatScore(35);
            setStage('hammer');
            setLastCallout('Strike the glowing rings on the hot steel!');
            spawnNextHotspot();
          }
        } else if (nextHeat > 92) {
          setLastCallout('Too hot! Let it cool slightly...');
        }
      }

      if (stageRef.current === 'hammer' && hotspotRef.current) {
        hotspotRef.current.ringProgress += dt * 0.72;
        if (hotspotRef.current.ringProgress >= 1.08) {
          sfx.playAnvilStrike(0, false);
          setCombo(0);
          setLastCallout('Missed!');
          const nextScores = [...strikeScoresRef.current, 25];
          strikeScoresRef.current = nextScores;
          setStrikesDone(nextScores.length);

          if (nextScores.length >= bp.strikesRequired) {
            hotspotRef.current = null;
            stageRef.current = 'quench';
            setStage('quench');
            setLastCallout('Plunge into Water or Oil at peak gold!');
          } else {
            spawnNextHotspot();
          }
        }
      }

      if (stageRef.current === 'quench') {
        let nextQ = quenchMeterRef.current + quenchDirRef.current * dt * 115;
        if (nextQ >= 100) {
          nextQ = 100;
          quenchDirRef.current = -1;
        } else if (nextQ <= 0) {
          nextQ = 0;
          quenchDirRef.current = 1;
        }
        quenchMeterRef.current = nextQ;
        setQuenchMeter(nextQ);
      }

      if (hammerSwingRef.current) {
        hammerSwingRef.current.progress += dt * 5.2;
        if (hammerSwingRef.current.progress >= 1) hammerSwingRef.current = null;
      }
      shakeRef.current = Math.max(0, shakeRef.current - dt * 28);

      // Render Rich Medieval Blacksmith Workshop Canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.save();
          if (shakeRef.current > 0) {
            ctx.translate(
              (Math.random() - 0.5) * shakeRef.current,
              (Math.random() - 0.5) * shakeRef.current,
            );
          }
          ctx.clearRect(-10, -10, w + 20, h + 20);

          // Atmospheric Medieval Blacksmith Forge Interior Backdrop (stone brick walls, arched furnace hearth, flickering flames, rafters)
          const tNow = performance.now() / 1000;
          const bgGrad = ctx.createRadialGradient(w / 2, h * 0.36, 20, w / 2, h * 0.5, w * 0.72);
          const glowAlpha =
            stageRef.current === 'heat' ? 0.36 + (heatRef.current / 100) * 0.44 : 0.30;
          bgGrad.addColorStop(0, `rgba(245, 126, 36, ${glowAlpha})`);
          bgGrad.addColorStop(0.45, '#331d12');
          bgGrad.addColorStop(1, '#120a06');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, w, h);

          // Soot-darkened stone brick wall courses
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.lineWidth = 1;
          for (let row = 0; row < 8; row++) {
            const ry = row * 34;
            ctx.beginPath();
            ctx.moveTo(0, ry);
            ctx.lineTo(w, ry);
            ctx.stroke();
            const off = (row % 2) * 28;
            for (let col = off; col < w; col += 56) {
              ctx.beginPath();
              ctx.moveTo(col, ry);
              ctx.lineTo(col, ry + 34);
              ctx.stroke();
            }
          }

          // Arched Stone Furnace Hearth in center-back
          ctx.save();
          ctx.fillStyle = '#1b110c';
          ctx.strokeStyle = '#574335';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.arc(w / 2, 124, 96, Math.PI, 0);
          ctx.lineTo(w / 2 + 96, 178);
          ctx.lineTo(w / 2 - 96, 178);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Roaring orange-gold coal bed & flickering furnace flames
          const flameIntensity = stageRef.current === 'heat' ? 0.65 + (heatRef.current / 100) * 0.35 : 0.55;
          const fireGrad = ctx.createRadialGradient(w / 2, 146, 12, w / 2, 134, 92);
          fireGrad.addColorStop(0, `rgba(255, 232, 130, ${flameIntensity})`);
          fireGrad.addColorStop(0.45, `rgba(245, 118, 28, ${flameIntensity * 0.85})`);
          fireGrad.addColorStop(1, 'rgba(140, 28, 8, 0)');
          ctx.fillStyle = fireGrad;
          ctx.beginPath();
          ctx.arc(w / 2, 126, 90, Math.PI, 0);
          ctx.lineTo(w / 2 + 90, 174);
          ctx.lineTo(w / 2 - 90, 174);
          ctx.closePath();
          ctx.fill();

          for (let fl = 0; fl < 5; fl++) {
            const fx = w / 2 - 52 + fl * 26;
            const fh = (24 + Math.sin(tNow * 9 + fl * 1.7) * 9) * (0.7 + flameIntensity * 0.5);
            ctx.fillStyle = fl % 2 === 0 ? 'rgba(255, 205, 86, 0.72)' : 'rgba(255, 124, 36, 0.68)';
            ctx.beginPath();
            ctx.moveTo(fx - 12, 152);
            ctx.quadraticCurveTo(fx - 2, 152 - fh, fx + Math.sin(tNow * 7 + fl) * 4, 152 - fh - 10);
            ctx.quadraticCurveTo(fx + 8, 152 - fh * 0.5, fx + 12, 152);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();

          // Dark timber floor plinth beneath anvil & workshop props
          ctx.fillStyle = 'rgba(14, 9, 6, 0.72)';
          ctx.fillRect(0, 232, w, h - 232);
          ctx.strokeStyle = 'rgba(181, 135, 62, 0.28)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, 232);
          ctx.lineTo(w, 232);
          ctx.stroke();

          // Animated Hand-Painted Forge Bellows (left) & Quench Barrel (right)
          const fImgs = forgeImgsRef.current;
          if (fImgs.bellows) {
            const pump = stageRef.current === 'heat' ? 1 - (heatRef.current / 100) * 0.14 : 1;
            ctx.save();
            ctx.translate(64, 152);
            ctx.scale(1, pump);
            ctx.drawImage(fImgs.bellows, -46, -34, 92, 68);
            ctx.restore();
          }
          if (fImgs.barrel) {
            ctx.save();
            ctx.globalAlpha = stageRef.current === 'quench' ? 1 : 0.72;
            ctx.drawImage(fImgs.barrel, w - 100, 134, 82, 96);
            ctx.restore();
          }

          // Hand-Painted Iron Anvil on Oak Stump
          if (fImgs.anvil) {
            ctx.drawImage(fImgs.anvil, w / 2 - 148, 150, 296, 122);
          } else {
            const anvilGrad = ctx.createLinearGradient(0, 162, 0, 265);
            anvilGrad.addColorStop(0, '#555259');
            anvilGrad.addColorStop(0.4, '#323036');
            anvilGrad.addColorStop(1, '#1c1a1e');
            ctx.fillStyle = anvilGrad;
            ctx.strokeStyle = '#736f78';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(92, 166);
            ctx.lineTo(448, 166);
            ctx.lineTo(482, 184);
            ctx.lineTo(412, 204);
            ctx.lineTo(398, 250);
            ctx.lineTo(428, 264);
            ctx.lineTo(122, 264);
            ctx.lineTo(152, 250);
            ctx.lineTo(138, 204);
            ctx.lineTo(72, 184);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          // Hand-Painted Blueprint Item Sprite on the Anvil with Dynamic Incandescent Heat Glow!
          const temp =
            stageRef.current === 'idle'
              ? 24
              : stageRef.current === 'result'
                ? 36
                : heatRef.current;
          const r = Math.min(255, Math.round(85 + temp * 2.0));
          const g = Math.min(242, Math.round(Math.max(0, temp - 32) * 3.1));
          const b = Math.min(185, Math.round(Math.max(0, temp - 70) * 5.0));
          const itemImg = forgeImgsRef.current[bpIdRef.current];
          if (itemImg) {
            ctx.save();
            // Warm incandescent aura behind & around the crafted item as it heats up
            ctx.shadowColor = `rgba(${r}, ${Math.max(95, g)}, 28, ${Math.min(1, 0.3 + temp / 95)})`;
            ctx.shadowBlur = 14 + temp * 0.28;
            ctx.translate(w / 2, 140);
            ctx.drawImage(itemImg, -56, -56, 112, 112);
            if (temp > 35) {
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = Math.min(0.55, (temp - 30) / 120);
              const heatAura = ctx.createRadialGradient(0, 0, 6, 0, 0, 62);
              heatAura.addColorStop(0, `rgb(${r}, ${g}, ${b})`);
              heatAura.addColorStop(1, 'rgba(255, 100, 20, 0)');
              ctx.fillStyle = heatAura;
              ctx.beginPath();
              ctx.arc(0, 0, 62, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          } else {
            drawForgedShape(
              ctx,
              bpIdRef.current,
              `rgb(${r}, ${g}, ${b})`,
              `rgba(${r}, ${Math.max(90, g)}, 24, ${temp / 100})`,
              temp,
            );
          }

          // Active Anvil Hotspot Target
          const hs = hotspotRef.current;
          if (stageRef.current === 'hammer' && hs) {
            const outerR = hs.radius * (2.5 - hs.ringProgress * 1.6);
            const inPerfect = hs.ringProgress >= 0.7 && hs.ringProgress <= 0.92;

            ctx.beginPath();
            ctx.arc(hs.x, hs.y, hs.radius, 0, Math.PI * 2);
            ctx.fillStyle = inPerfect ? 'rgba(255, 236, 125, 0.55)' : 'rgba(255, 130, 48, 0.35)';
            ctx.fill();
            ctx.strokeStyle = '#ffe580';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(hs.x, hs.y, Math.max(8, outerR), 0, Math.PI * 2);
            ctx.strokeStyle = inPerfect ? '#9ef28d' : '#fff0c2';
            ctx.lineWidth = 3.2;
            ctx.stroke();
          }

          // Animated Swinging Hand-Painted Blacksmith Hammer!
          const sw = hammerSwingRef.current;
          if (sw) {
            ctx.save();
            ctx.translate(sw.x + 48, sw.y - 10);
            const angle = -1.1 + Math.sin(sw.progress * Math.PI) * 1.25;
            ctx.rotate(angle);
            if (forgeImgsRef.current.hammer) {
              ctx.drawImage(forgeImgsRef.current.hammer, -76, -42, 86, 86);
            } else {
              ctx.fillStyle = '#754926';
              ctx.fillRect(-58, -4, 62, 8);
              ctx.fillStyle = '#6b727a';
              ctx.strokeStyle = '#c5cdd6';
              ctx.lineWidth = 1.5;
              ctx.fillRect(-72, -16, 22, 32);
              ctx.strokeRect(-72, -16, 22, 32);
            }
            ctx.restore();
          }

          // Sparks & Steam
          for (let i = sparksRef.current.length - 1; i >= 0; i--) {
            const sp = sparksRef.current[i];
            sp.life += dt;
            sp.vy += 320 * dt;
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            const alpha = Math.max(0, 1 - sp.life / sp.maxLife);
            ctx.fillStyle = sp.color;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            if (sp.life >= sp.maxLife) sparksRef.current.splice(i, 1);
          }

          ctx.restore();
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bp.strikesRequired]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (stage !== 'hammer' || !hotspotRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * canvasRef.current.width;
    const cy = ((e.clientY - rect.top) / rect.height) * canvasRef.current.height;
    const hs = hotspotRef.current;
    const dist = Math.hypot(cx - hs.x, cy - hs.y);

    if (dist <= hs.radius * 2.15) {
      const timingErr = Math.abs(hs.ringProgress - 0.81);
      const isPerfect = timingErr <= 0.14;
      const isGood = timingErr <= 0.28;
      const pts = isPerfect ? 100 : isGood ? 76 : 45;
      const nextCombo = isPerfect || isGood ? combo + 1 : 0;

      hammerSwingRef.current = { x: hs.x, y: hs.y, progress: 0 };
      shakeRef.current = isPerfect ? 8 : 4;
      sfx.playAnvilStrike(nextCombo, isPerfect);
      spawnSparks(hs.x, hs.y, isPerfect ? 28 : 15, isPerfect ? '#ffe266' : '#ff8c38');
      setCombo(nextCombo);
      setLastCallout(isPerfect ? `PERFECT! x${nextCombo}` : isGood ? 'Good Strike!' : 'Glancing');

      const nextScores = [...strikeScoresRef.current, pts];
      strikeScoresRef.current = nextScores;
      setStrikesDone(nextScores.length);

      if (nextScores.length >= bp.strikesRequired) {
        hotspotRef.current = null;
        stageRef.current = 'quench';
        setStage('quench');
        setLastCallout('Plunge into Water (+Power) or Oil (+Gold) at center gold!');
      } else {
        spawnNextHotspot();
      }
    }
  };

  const handleQuench = (quench: QuenchType) => {
    if (stageRef.current !== 'quench') return;
    stageRef.current = 'result';
    sfx.playQuench();
    spawnSparks(270, 145, 38, quench === 'water' ? '#d8f1ff' : '#ffd89e');

    const scores = strikeScoresRef.current;
    const avgStrike =
      scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 60;
    const quenchAccuracy = Math.max(0, 1 - Math.abs(quenchMeterRef.current - 50) / 50);
    const totalScore = Math.round(heatScore + (avgStrike / 100) * 50 + quenchAccuracy * 15);
    const quality = scoreToQuality(totalScore);

    if (quality === 'masterwork' || quality === 'mythic') {
      window.setTimeout(() => sfx.playFanfare(), 250);
    }

    onCompleteForge(bp, totalScore, quench, activeBuild?.id);
    setResultInfo({
      bpName: bp.name,
      quality,
      score: totalScore,
      quench,
      isBeam: bp.category === 'beam',
      shavedBuild: Boolean(activeBuild),
    });
    setStage('result');
  };

  const activeBuildLabel =
    activeBuild && 'type' in activeBuild ? BUILDINGS[activeBuild.type].name : 'Active Build';

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(900px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Hand-Painted Animated Master Blacksmith Portrait */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src="/assets/portraits/blacksmith.jpg"
              alt="Master Blacksmith"
              className={`ck-portrait-img ${stage === 'hammer' || stage === 'heat' ? 'excited' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">Master Blacksmith</div>
            <div className="ck-portrait-role">
              Smithing Lv.{forgeLevel} ·{' '}
              {stage === 'idle'
                ? 'Ready'
                : stage === 'heat'
                  ? 'Heating'
                  : stage === 'hammer'
                    ? 'Hammering'
                    : stage === 'quench'
                      ? 'Quenching'
                      : 'Tempered'}
            </div>
          </div>
        </div>

        {/* RIGHT STAGE: Clean Tabbed Anvil Workshop & Armory */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_forge.png" alt="Forge" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>Master&apos;s Forge</span>
            <div className="ck-inline-tabs">
              <button
                className={`ck-mini-tab ${forgeTab === 'anvil' ? 'active' : ''}`}
                onClick={() => setForgeTab('anvil')}
              >
                <Hammer size={12} /> Anvil
              </button>
              <button
                className={`ck-mini-tab ${forgeTab === 'armory' ? 'active' : ''}`}
                disabled={stage !== 'idle' && stage !== 'result'}
                onClick={() => setForgeTab('armory')}
              >
                <Sparkles size={12} /> Armory ({(state.inventory ?? []).length})
              </button>
            </div>
            <button className="close-btn" style={{ color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          {forgeTab === 'anvil' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Cleanly Grouped Blueprint Rows (5 Class Groups × 2 Equal Cards, Subtle Medieval Accents) */}
              <div className="forge-bp-groups">
                {FORGE_GROUPS.map((grp) => {
                  const items = grp.ids
                    .map((id) => FORGE_BLUEPRINTS.find((b) => b.id === id))
                    .filter((b): b is ForgeBlueprint => Boolean(b));
                  return (
                    <div key={grp.key} className="forge-bp-group">
                      <div className="forge-bp-group-head">
                        {grp.role === 'universal' ? (
                          <Hammer size={10} color="#cbb082" />
                        ) : grp.role ? (
                          <ClassRoleIcon role={grp.role} />
                        ) : null}
                        <span>{grp.label}</span>
                      </div>
                      <div className="forge-bp-strip">
                        {items.map((item) => {
                          const cm = getBlueprintClassMeta(item);
                          const isSelected = selectedBpId === item.id;
                          const titleClass =
                            item.name.length > 22
                              ? 'forge-bp-title tight'
                              : item.name.length > 16
                                ? 'forge-bp-title compact'
                                : 'forge-bp-title';
                          return (
                            <button
                              key={item.id}
                              className={`forge-bp-pill ${isSelected ? 'active' : ''}`}
                              style={{ borderLeftColor: cm.accent }}
                              disabled={stage !== 'idle' && stage !== 'result'}
                              onClick={() => setSelectedBpId(item.id)}
                              title={`${item.name} (${cm.tooltip}) — ${item.description}`}
                            >
                              <BlueprintIcon id={item.id} />
                              <div className="forge-bp-meta">
                                <div className="forge-bp-toprow">
                                  <span className={titleClass}>{item.name}</span>
                                  <span className="forge-class-badge" title={cm.tooltip}>
                                    {item.category === 'beam' ? (
                                      <Hammer size={10} color="#cbb082" />
                                    ) : !item.allowedRoles || item.allowedRoles.length === 0 ? (
                                      <Users size={10} color="#cbb082" />
                                    ) : (
                                      item.allowedRoles.map((r) => (
                                        <ClassRoleIcon key={r} role={r} />
                                      ))
                                    )}
                                  </span>
                                </div>
                                <span className="ck-mini-cost">
                                  {Object.entries(item.cost).map(([k, v]) => {
                                    const key = k as ResourceKey;
                                    const ok = state.resources[key] >= (v ?? 0);
                                    return (
                                      <span
                                        key={k}
                                        className={ok ? '' : 'missing-val'}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 2,
                                          marginRight: 5,
                                        }}
                                      >
                                        <img src={RESOURCE_ICON[key]} alt={k} />
                                        {v}
                                      </span>
                                    );
                                  })}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Anvil Canvas (centered cleanly!) */}
              <canvas
                ref={canvasRef}
                width={540}
                height={272}
                className="forge-canvas"
                style={{ width: '100%', maxWidth: 540, margin: '0 auto', display: 'block' }}
                onClick={handleCanvasClick}
              />

              {lastCallout && <div className="forge-callout">{lastCallout}</div>}

              {stage === 'idle' && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    marginTop: 2,
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 12, color: '#e6d3b3', maxWidth: 500 }}>
                    <strong style={{ color: '#ffe5a3' }}>{bp.name}</strong>
                    {bp.allowedRoles && bp.allowedRoles.length > 0 && (
                      <span style={{ color: '#7cd4ff', marginLeft: 6, fontSize: 11, fontWeight: 700 }}>
                        [{bp.allowedRoles.join(' / ')}]
                      </span>
                    )}
                    {': '}
                    {bp.description}
                  </div>
                  {bp.category === 'beam' && (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: activeBuild ? '#9ff28d' : '#f5cb5c',
                        fontWeight: 600,
                      }}
                    >
                      {activeBuild
                        ? `Active target: Shaves construction time off ${activeBuildLabel} (Stockpiled: ${state.storedBeams ?? 0})`
                        : `No active build — beams will be stockpiled in your yard (Stockpiled: ${state.storedBeams ?? 0})`}
                    </div>
                  )}
                  <button
                    className="parchment-btn gold"
                    style={{ padding: '8px 28px', fontSize: 13 }}
                    disabled={!affordable}
                    onClick={startForging}
                  >
                    <Flame size={15} /> Forge {bp.name}
                  </button>
                </div>
              )}

              {stage === 'heat' && (
                <div className="forge-controls-box" style={{ maxWidth: '100%' }}>
                  <div className="meter-label">
                    <span>Furnace Heat</span>
                    <span>{Math.round(heatHold)}%</span>
                  </div>
                  <div className="heat-bar">
                    <div className="heat-sweet-zone" />
                    <div className="heat-needle" style={{ left: `${heat}%` }} />
                  </div>
                  <button
                    className="parchment-btn gold"
                    style={{ width: '100%', marginTop: 8 }}
                    onClick={pumpBellows}
                  >
                    <Flame size={15} /> Pump Bellows (Click / Space)
                  </button>
                </div>
              )}

              {stage === 'hammer' && (
                <div className="forge-controls-box" style={{ maxWidth: '100%' }}>
                  <div className="meter-label" style={{ marginBottom: 0 }}>
                    <span>
                      <Hammer size={13} style={{ verticalAlign: -2 }} /> Strikes: {strikesDone} /{' '}
                      {bp.strikesRequired}
                    </span>
                    <span style={{ color: '#ffe078' }}>Combo ×{combo}</span>
                  </div>
                </div>
              )}

              {stage === 'quench' && (
                <div className="forge-controls-box" style={{ maxWidth: '100%' }}>
                  <div className="heat-bar">
                    <div className="quench-sweet-zone" />
                    <div className="heat-needle" style={{ left: `${quenchMeter}%` }} />
                  </div>
                  {bp.category === 'beam' ? (
                    <button
                      className="parchment-btn gold"
                      style={{ width: '100%', marginTop: 8 }}
                      onClick={() => handleQuench('water')}
                    >
                      {activeBuild
                        ? `Cool & Deliver Beams to ${activeBuildLabel}`
                        : 'Cool & Stockpile Beams in Yard'}
                    </button>
                  ) : (
                    <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                      <button
                        className="parchment-btn"
                        style={{ flex: 1, background: '#1e4a6e', borderColor: '#6eb5eb' }}
                        onClick={() => handleQuench('water')}
                      >
                        Water Barrel (+Power)
                      </button>
                      <button
                        className="parchment-btn gold"
                        style={{ flex: 1 }}
                        onClick={() => handleQuench('oil')}
                      >
                        Oil Vat (+Gold)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {stage === 'result' && resultInfo && (
                <div className="forge-result-card" style={{ maxWidth: '100%' }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 16,
                      fontWeight: 800,
                      color: QUALITY_COLORS[resultInfo.quality],
                      textTransform: 'uppercase',
                    }}
                  >
                    <Sparkles size={15} style={{ verticalAlign: -2, marginRight: 5 }} />
                    {resultInfo.quality} {resultInfo.bpName}!
                  </div>
                  <div style={{ fontSize: 12, color: '#e6d3b3', margin: '4px 0 8px' }}>
                    Score {resultInfo.score}/100 ·{' '}
                    {resultInfo.isBeam
                      ? resultInfo.shavedBuild
                        ? 'Build timer shaved!'
                        : `Stockpiled in Yard (${state.storedBeams ?? 0} Beams)`
                      : 'Stored in Armory (Equip in Warband or Trade at Caravan)'}
                  </div>
                  <button
                    className="parchment-btn gold"
                    disabled={!affordable}
                    onClick={startForging}
                  >
                    Forge Another
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="armory-list" style={{ maxHeight: 360 }}>
              <div style={{ fontSize: 11, color: '#d5c19e', padding: '4px 6px', borderBottom: '1px solid rgba(181,135,62,0.25)', marginBottom: 4 }}>
                Stockpiled Construction Beams: <strong style={{ color: '#f5cb5c' }}>{state.storedBeams ?? 0}</strong> · Trade forged gear with the Visiting Caravan.
              </div>
              {(state.inventory ?? []).length === 0 ? (
                <div style={{ fontSize: 12, color: '#a8967a', textAlign: 'center', padding: 24 }}>
                  No forged gear yet — forge weapons or armor at the Anvil!
                </div>
              ) : (
                (state.inventory ?? []).map((item) => (
                  <div
                    key={item.id}
                    className="armory-item"
                    style={{ borderLeft: `3px solid ${QUALITY_COLORS[item.quality]}` }}
                  >
                    <BlueprintIcon id={item.blueprintId} />
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: QUALITY_COLORS[item.quality],
                          textTransform: 'capitalize',
                        }}
                      >
                        {item.quality} {item.name}
                      </div>
                      <div style={{ fontSize: 11, color: '#bfb097' }}>
                        Power {item.power}
                        {item.allowedRoles && item.allowedRoles.length > 0
                          ? ` · ${item.allowedRoles.join('/')}`
                          : ' · All Classes'}
                      </div>
                    </div>
                    <span style={{ fontSize: 10, color: '#a8967a', textAlign: 'right' }}>
                      Caravan Value<br />
                      <strong style={{ color: '#f5cb5c' }}>~{item.sellGold}g</strong>
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
