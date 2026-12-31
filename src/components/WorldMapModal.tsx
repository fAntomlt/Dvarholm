import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Compass,
  Eye,
  ScrollText,
  Shield,
  Skull,
  Swords,
  X,
} from 'lucide-react';
import { sfx } from '../audio/sfx';
import { DELVE_DEFS, HERO_DEFS, type DelveDef } from '../engine/catalog';
import {
  getBusyHeroIds,
  getHeroDisplayName,
  getHeroMaxHp,
  getHeroPower,
  getRealmDefensePower,
} from '../engine/simulation';
import type {
  ExpeditionJob,
  ExpeditionOffer,
  HeroInstance,
  RealmState,
  ResourceKey,
} from '../engine/types';

interface WorldMapModalProps {
  state: RealmState;
  now: number;
  initialView?: 'map' | 'delves' | 'war' | 'reports';
  onStartExpedition: (offer: ExpeditionOffer, heroIds: string[]) => void;
  onClaimExpedition: (job: ExpeditionJob) => void;
  onStartDelve: (delve: DelveDef, heroIds: string[]) => void;
  onCompleteDelve: (
    delve: DelveDef,
    heroIds: string[],
    victory: boolean,
    hpRemainingRatio: number,
  ) => void;
  onScoutRaid: (raidId: string) => void;
  onEngageRaid: (raidId: string, heroIds: string[]) => void;
  onDismissRaidReport: () => void;
  onClose: () => void;
}

const RES_ICON: Record<ResourceKey, string> = {
  wood: '/assets/icons/res_wood.png',
  stone: '/assets/icons/res_stone.png',
  food: '/assets/icons/res_food.png',
  gold: '/assets/icons/res_gold.png',
  iron: '/assets/icons/res_iron.png',
  firewood: '/assets/icons/res_firewood.png',
  herbs: '/assets/icons/res_herbs.png',
};

const BIOME_SCENE_BG: Record<string, string> = {
  forest: '/assets/wilds/forest_glade.jpg',
  crags: '/assets/world/biome_crags.jpg',
  road: '/assets/wilds/river_pier.jpg',
  ruins: '/assets/world/biome_ruins.jpg',
};

const DELVE_ICON: Record<string, string> = {
  pine_den: '/assets/icons/ui_wilds.png',
  sunken_mine: '/assets/icons/res_iron.png',
  frostfang_ruins: '/assets/icons/ui_delves.png',
};

const ROLE_SKILL_META: Record<string, { icon: string }> = {
  Vanguard: { icon: '/assets/icons/bp_shield.png' },
  Ranger: { icon: '/assets/icons/bp_warbow.png' },
  Berserker: { icon: '/assets/icons/bp_axe.png' },
  Herbalist: { icon: '/assets/icons/bp_staff.png' },
};

const PHASE_COLOR: Record<'marching' | 'working' | 'returning' | 'done', string> = {
  marching: '#6fd17d', // Green = going there
  working: '#e05a4d', // Red = doing it now
  returning: '#f5cb5c', // Yellow = coming back
  done: '#f5cb5c',
};

interface CombatFloat {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface ActiveDelveBattle {
  delve: DelveDef;
  squad: HeroInstance[];
  squadHp: number;
  squadMaxHp: number;
  squadShield: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyStunSec: number;
  ultCharges: Record<string, number>;
  ended: 'victory' | 'defeat' | null;
}

function fmtTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function getExpeditionPhase(
  job: ExpeditionJob,
  now: number,
): { phase: 'marching' | 'working' | 'returning' | 'done'; pct: number; xPct: number; yPct: number } {
  const total = Math.max(1, job.endsAt - job.startedAt);
  const pct = Math.max(0, Math.min(1, (now - job.startedAt) / total));
  if (pct >= 1) return { phase: 'done', pct: 1, xPct: 50, yPct: 50 };
  if (pct < 0.3) {
    const t = pct / 0.3;
    return {
      phase: 'marching',
      pct,
      xPct: 50 + (job.xPct - 50) * t,
      yPct: 50 + (job.yPct - 50) * t,
    };
  }
  if (pct < 0.7) {
    return { phase: 'working', pct, xPct: job.xPct, yPct: job.yPct };
  }
  const t = (pct - 0.7) / 0.3;
  return {
    phase: 'returning',
    pct,
    xPct: job.xPct + (50 - job.xPct) * t,
    yPct: job.yPct + (50 - job.yPct) * t,
  };
}

/** Frontier Modal: Map Expeditions (Phase-Colored Routes & Scenes), Rare Frontier Delves, Battle Reports & On-Demand Active War */
export function WorldMapModal({
  state,
  now,
  initialView,
  onStartExpedition,
  onClaimExpedition,
  onStartDelve,
  onCompleteDelve,
  onScoutRaid,
  onEngageRaid,
  onDismissRaidReport,
  onClose,
}: WorldMapModalProps) {
  const offers = state.availableExpeditions ?? [];
  const activeJobs = state.expeditions ?? [];
  const activeRaid = (state.pendingRaids ?? []).find((r) => !r.resolved) ?? null;
  const raidHistory = state.raidHistory ?? [];
  const availableDelveIds = state.availableDelveIds ?? ['pine_den', 'sunken_mine'];
  const availableDelves = DELVE_DEFS.filter((d) => availableDelveIds.includes(d.id));

  const [rightTab, setRightTab] = useState<'map' | 'delves' | 'war' | 'reports'>(
    initialView === 'war' && activeRaid ? 'war' : initialView && initialView !== 'war' ? initialView : 'map',
  );

  // Seamlessly jump to Battle Reports the instant an active 45s War finishes while watching it!
  useEffect(() => {
    if (rightTab === 'war' && !activeRaid) {
      setRightTab('reports');
    }
  }, [rightTab, activeRaid]);
  const [selectedOfferId, setSelectedOfferId] = useState<string>(offers[0]?.id ?? '');
  const [focusedJobId, setFocusedJobId] = useState<string | null>(null);
  const [selectedHeroIds, setSelectedHeroIds] = useState<string[]>([]);
  const [warDefenderIds, setWarDefenderIds] = useState<string[]>(() =>
    (state.heroes ?? []).map((h) => h.id),
  );

  // Rare Frontier Delves state
  const [selectedDelveId, setSelectedDelveId] = useState<string>(availableDelves[0]?.id ?? '');
  const [delveSquadIds, setDelveSquadIds] = useState<string[]>(() =>
    (state.heroes ?? []).slice(0, 2).map((h) => h.id),
  );
  const [delveBattle, setDelveBattle] = useState<ActiveDelveBattle | null>(null);

  const delveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const warCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const combatImgsRef = useRef<Record<string, HTMLImageElement>>({});

  useEffect(() => {
    const manifest: Record<string, string> = {
      delve_arena: '/assets/world/delve_arena.jpg',
      war_battlefield: '/assets/world/war_battlefield.jpg',
      Vanguard: '/assets/combat/fighter_vanguard.png',
      Ranger: '/assets/combat/fighter_ranger.png',
      Berserker: '/assets/combat/fighter_berserker.png',
      Herbalist: '/assets/combat/fighter_herbalist.png',
      enemy_raider: '/assets/combat/enemy_raider.png',
      pine_den: '/assets/combat/boss_pine.png',
      sunken_mine: '/assets/combat/boss_mine.png',
      frostfang_ruins: '/assets/combat/boss_frostfang.png',
      arrow: '/assets/icons/icon_arrow.png',
    };
    for (const [k, src] of Object.entries(manifest)) {
      const img = new Image();
      img.src = src;
      img.onload = () => {
        combatImgsRef.current[k] = img;
      };
    }
  }, []);
  const delveBattleRef = useRef<ActiveDelveBattle | null>(null);
  const floatsRef = useRef<CombatFloat[]>([]);
  const flashRef = useRef<{ hero: number; enemy: number; ultText: string; ultTimer: number }>({
    hero: 0,
    enemy: 0,
    ultText: '',
    ultTimer: 0,
  });
  const floatSeq = useRef(1);
  const resolvedDelveRef = useRef(false);

  const busyIds = getBusyHeroIds(state);
  const allHeroes = state.heroes ?? [];
  const readyHeroes = allHeroes.filter(
    (h) => !busyIds.has(h.id) && (h.cooldownUntil ?? 0) <= now && (h.hp ?? getHeroMaxHp(h)) > 0,
  );
  const homeHeroes = allHeroes.filter((h) => !busyIds.has(h.id) && (h.hp ?? getHeroMaxHp(h)) > 0);

  const validExpHeroIds = selectedHeroIds.filter((id) => readyHeroes.some((h) => h.id === id));
  const selectedPower = readyHeroes
    .filter((h) => validExpHeroIds.includes(h.id))
    .reduce((sum, h) => sum + getHeroPower(h), 0);

  const validDelveSquadIds = delveSquadIds.filter((id) => readyHeroes.some((h) => h.id === id));
  const activeDelveSquad = readyHeroes.filter((h) => validDelveSquadIds.includes(h.id));
  const delveSquadPower = activeDelveSquad.reduce((s, h) => s + getHeroPower(h), 0);
  const selectedDelve =
    availableDelves.find((d) => d.id === selectedDelveId) ?? availableDelves[0] ?? null;

  const validWarDefIds = warDefenderIds.filter((id) => homeHeroes.some((h) => h.id === id));
  const activeWarDefIds =
    activeRaid?.phase === 'fighting'
      ? activeRaid.defenderHeroIds !== undefined
        ? activeRaid.defenderHeroIds
        : homeHeroes.map((h) => h.id)
      : validWarDefIds;
  const defense = getRealmDefensePower(state, activeWarDefIds);
  const watchtowerCount = state.buildings.filter(
    (b) => b.type === 'watchtower' && !b.construction,
  ).length;

  const selectedOffer = offers.find((o) => o.id === selectedOfferId) ?? offers[0] ?? null;
  const focusedJob = activeJobs.find((j) => j.id === focusedJobId) ?? null;

  const toggleExpHero = (heroId: string) => {
    setSelectedHeroIds((prev) => {
      const clean = prev.filter((id) => readyHeroes.some((h) => h.id === id));
      if (clean.includes(heroId)) return clean.filter((id) => id !== heroId);
      if (clean.length >= 2) return [clean[1], heroId];
      return [...clean, heroId];
    });
  };

  const toggleDelveHero = (heroId: string) => {
    setDelveSquadIds((prev) => {
      const clean = prev.filter((id) => readyHeroes.some((h) => h.id === id));
      if (clean.includes(heroId)) return clean.filter((id) => id !== heroId);
      if (clean.length >= 4) return clean;
      return [...clean, heroId];
    });
  };

  const toggleWarDefender = (heroId: string) => {
    setWarDefenderIds((prev) =>
      prev.includes(heroId) ? prev.filter((id) => id !== heroId) : [...prev, heroId],
    );
  };

  const canScout = state.resources.gold >= 15 && state.resources.food >= 5;

  // Launch Rare Frontier Delve Battle
  const startDelveBattle = () => {
    if (!selectedDelve || activeDelveSquad.length === 0 || state.resources.food < selectedDelve.foodCost) {
      return;
    }
    resolvedDelveRef.current = false;
    const ids = activeDelveSquad.map((h) => h.id);
    onStartDelve(selectedDelve, ids);

    const squadMaxHp = activeDelveSquad.reduce((sum, h) => sum + getHeroMaxHp(h), 0);
    const squadHp = activeDelveSquad.reduce(
      (sum, h) => sum + Math.min(getHeroMaxHp(h), h.hp ?? getHeroMaxHp(h)),
      0,
    );
    const ultCharges: Record<string, number> = {};
    for (const h of activeDelveSquad) ultCharges[h.id] = 55;

    const initial: ActiveDelveBattle = {
      delve: selectedDelve,
      squad: activeDelveSquad,
      squadHp,
      squadMaxHp,
      squadShield: 0,
      enemyHp: selectedDelve.enemyHp,
      enemyMaxHp: selectedDelve.enemyHp,
      enemyStunSec: 0,
      ultCharges,
      ended: null,
    };
    delveBattleRef.current = initial;
    floatsRef.current = [];
    setDelveBattle(initial);
    sfx.playFanfare();
  };

  const triggerDelveUltimate = (heroId: string) => {
    const b = delveBattleRef.current;
    if (!b || b.ended) return;
    const hero = b.squad.find((h) => h.id === heroId);
    if (!hero || (b.ultCharges[heroId] ?? 0) < 100) return;
    const def = HERO_DEFS[hero.defId];
    if (!def) return;

    const pow = getHeroPower(hero);
    const nextUlt = { ...b.ultCharges, [heroId]: 0 };
    let nextEnemyHp = b.enemyHp;
    let nextSquadHp = b.squadHp;
    let nextShield = b.squadShield;
    let nextStun = b.enemyStunSec;

    if (def.role === 'Vanguard') {
      const dmg = Math.round(pow * 1.45);
      const shieldGain = Math.round(pow * 1.7);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      nextShield += shieldGain;
      floatsRef.current.push(
        { id: floatSeq.current++, x: 370, y: 78, text: `-${dmg} AEGIS!`, color: '#f5cb5c', life: 1.2 },
        { id: floatSeq.current++, x: 135, y: 74, text: `+${shieldGain} Shield`, color: '#7cd4ff', life: 1.2 },
      );
    } else if (def.role === 'Ranger') {
      const dmg = Math.round(pow * 2.25);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 370,
        y: 74,
        text: `-${dmg} VOLLEY!`,
        color: '#ff9654',
        life: 1.2,
      });
    } else if (def.role === 'Berserker') {
      const dmg = Math.round(pow * 1.9);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      nextStun = Math.max(nextStun, 3.2);
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 370,
        y: 74,
        text: `-${dmg} STUN!`,
        color: '#ff6a4d',
        life: 1.2,
      });
    } else {
      const heal = Math.round(b.squadMaxHp * 0.28 + pow * 0.9);
      const dmg = Math.round(pow * 0.9);
      nextSquadHp = Math.min(b.squadMaxHp, nextSquadHp + heal);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 135,
        y: 74,
        text: `+${heal} MEND!`,
        color: '#78e389',
        life: 1.2,
      });
    }

    flashRef.current.enemy = 0.3;
    flashRef.current.ultText = `${getHeroDisplayName(hero)}: ${def.ultimateName}!`;
    flashRef.current.ultTimer = 1.25;
    sfx.playAnvilStrike(1, true);

    const ended: ActiveDelveBattle['ended'] = nextEnemyHp <= 0 ? 'victory' : null;
    const updated: ActiveDelveBattle = {
      ...b,
      squadHp: nextSquadHp,
      squadShield: nextShield,
      enemyHp: nextEnemyHp,
      enemyStunSec: nextStun,
      ultCharges: nextUlt,
      ended,
    };
    delveBattleRef.current = updated;
    setDelveBattle(updated);

    if (ended && !resolvedDelveRef.current) {
      resolvedDelveRef.current = true;
      sfx.playFanfare();
      onCompleteDelve(
        b.delve,
        b.squad.map((h) => h.id),
        true,
        nextSquadHp / Math.max(1, b.squadMaxHp),
      );
    }
  };

  // Animated Frontier Delve Battle Loop
  useEffect(() => {
    if (!delveBattle) return;
    let rafId = 0;
    let lastTs = performance.now();
    let attackAcc = 0;
    let enemyAcc = 0;

    const squadAtk = delveBattle.squad.reduce((sum, h) => {
      const def = HERO_DEFS[h.defId];
      const gearBonus =
        (h.equipment.weapon?.power ?? 0) * 0.55 + (h.equipment.tool?.power ?? 0) * 0.3;
      return sum + (def?.baseAtk ?? 14) + (h.level - 1) * 3.5 + gearBonus;
    }, 0);

    const step = (ts: number) => {
      const dt = Math.min(0.08, (ts - lastTs) / 1000);
      lastTs = ts;
      const b = delveBattleRef.current;
      if (!b) return;

      if (!b.ended) {
        attackAcc += dt;
        enemyAcc += dt;
        let changed = false;
        let nextEnemyHp = b.enemyHp;
        let nextSquadHp = b.squadHp;
        let nextShield = b.squadShield;
        let nextStun = Math.max(0, b.enemyStunSec - dt);
        const nextUlt = { ...b.ultCharges };

        if (attackAcc >= 1.35) {
          attackAcc -= 1.35;
          const dmg = Math.max(8, Math.round(squadAtk * (0.85 + Math.random() * 0.25)));
          nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
          flashRef.current.enemy = 0.18;
          floatsRef.current.push({
            id: floatSeq.current++,
            x: 355 + (Math.random() - 0.5) * 42,
            y: 94 + (Math.random() - 0.5) * 18,
            text: `-${dmg}`,
            color: '#f7e1a8',
            life: 0.9,
          });
          for (const h of b.squad) {
            nextUlt[h.id] = Math.min(100, (nextUlt[h.id] ?? 0) + 24);
          }
          changed = true;
        }

        if (enemyAcc >= 1.65) {
          enemyAcc -= 1.65;
          if (nextStun <= 0 && nextEnemyHp > 0) {
            const rawDmg = Math.max(6, Math.round(b.delve.enemyAtk * (0.85 + Math.random() * 0.3)));
            const absorbed = Math.min(nextShield, rawDmg);
            nextShield -= absorbed;
            const hpDmg = rawDmg - absorbed;
            nextSquadHp = Math.max(0, nextSquadHp - hpDmg);
            flashRef.current.hero = 0.18;
            floatsRef.current.push({
              id: floatSeq.current++,
              x: 135 + (Math.random() - 0.5) * 36,
              y: 94 + (Math.random() - 0.5) * 18,
              text: hpDmg > 0 ? `-${hpDmg}` : 'BLOCKED',
              color: hpDmg > 0 ? '#ff7a70' : '#7cd4ff',
              life: 0.9,
            });
            changed = true;
          }
        }

        if (changed) {
          const ended: ActiveDelveBattle['ended'] =
            nextEnemyHp <= 0 ? 'victory' : nextSquadHp <= 0 ? 'defeat' : null;
          const updated: ActiveDelveBattle = {
            ...b,
            squadHp: nextSquadHp,
            squadShield: nextShield,
            enemyHp: nextEnemyHp,
            enemyStunSec: nextStun,
            ultCharges: nextUlt,
            ended,
          };
          delveBattleRef.current = updated;
          setDelveBattle(updated);

          if (ended && !resolvedDelveRef.current) {
            resolvedDelveRef.current = true;
            if (ended === 'victory') sfx.playFanfare();
            else sfx.playAnvilStrike(0, false);
            onCompleteDelve(
              b.delve,
              b.squad.map((h) => h.id),
              ended === 'victory',
              nextSquadHp / Math.max(1, b.squadMaxHp),
            );
          }
        }
      }

      flashRef.current.hero = Math.max(0, flashRef.current.hero - dt);
      flashRef.current.enemy = Math.max(0, flashRef.current.enemy - dt);
      flashRef.current.ultTimer = Math.max(0, flashRef.current.ultTimer - dt);
      for (const f of floatsRef.current) {
        f.y -= 26 * dt;
        f.life -= dt;
      }
      floatsRef.current = floatsRef.current.filter((f) => f.life > 0);

      const cvs = delveCanvasRef.current;
      if (cvs) {
        const ctx = cvs.getContext('2d');
        if (ctx) {
          const w = cvs.width;
          const h = cvs.height;
          ctx.clearRect(0, 0, w, h);

          const imgs = combatImgsRef.current;
          if (imgs.delve_arena) {
            ctx.drawImage(imgs.delve_arena, 0, 0, w, h);
            ctx.fillStyle = 'rgba(12, 8, 5, 0.22)';
            ctx.fillRect(0, 0, w, h);
          } else {
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, '#1c1510');
            grad.addColorStop(0.65, '#2b1e15');
            grad.addColorStop(1, '#140e0a');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);
          }

          const t = ts / 1000;
          b.squad.forEach((hero, idx) => {
            const def = HERO_DEFS[hero.defId];
            const hx = 74 + idx * 46;
            const hy = h - 38 + (idx % 2) * 8;
            const lunge = Math.max(0, Math.sin(t * 5.2 + idx)) * 7;
            const hImg = def ? imgs[def.role] : undefined;
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.42)';
            ctx.beginPath();
            ctx.ellipse(hx + lunge, hy + 10, 20, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            if (flashRef.current.hero > 0) ctx.filter = 'brightness(1.7) sepia(1) hue-rotate(-30deg)';
            if (hImg) {
              ctx.drawImage(hImg, hx - 30 + lunge, hy - 64, 62, 74);
            } else {
              ctx.fillStyle = '#5c8fc9';
              ctx.fillRect(hx - 12 + lunge, hy - 36, 24, 38);
            }
            ctx.restore();
            ctx.font = '700 9.5px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f5e6cc';
            ctx.fillText(getHeroDisplayName(hero).split(' ')[0], hx + lunge, hy + 21);
          });

          if (b.enemyHp > 0) {
            const ex = 380;
            const ey = h - 36;
            const bob = Math.sin(t * 4.0) * 3.5;
            const bImg = imgs[b.delve.id] ?? imgs.enemy_raider;
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.48)';
            ctx.beginPath();
            ctx.ellipse(ex, ey + 10, 34, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            if (flashRef.current.enemy > 0) ctx.filter = 'brightness(2.0)';
            else if (b.enemyStunSec > 0) ctx.filter = 'sepia(0.8) saturate(1.8)';
            if (bImg) {
              ctx.drawImage(bImg, ex - 56, ey - 98 + bob, 112, 112);
            } else {
              ctx.fillStyle = '#8f2c24';
              ctx.fillRect(ex - 22, ey - 52 + bob, 44, 52);
            }
            ctx.restore();
          }

          ctx.font = '700 13px Cinzel, serif';
          ctx.textAlign = 'center';
          for (const f of floatsRef.current) {
            ctx.globalAlpha = Math.min(1, f.life * 1.4);
            ctx.fillStyle = f.color;
            ctx.fillText(f.text, f.x, f.y);
          }
          ctx.globalAlpha = 1;

          if (flashRef.current.ultTimer > 0) {
            ctx.fillStyle = 'rgba(20, 12, 6, 0.78)';
            ctx.fillRect(w / 2 - 145, 10, 290, 24);
            ctx.strokeStyle = '#f5cb5c';
            ctx.strokeRect(w / 2 - 145, 10, 290, 24);
            ctx.fillStyle = '#f5cb5c';
            ctx.font = '700 12px Cinzel, serif';
            ctx.fillText(flashRef.current.ultText, w / 2, 26);
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [delveBattle !== null]);

  // Animated Live War Battlefield Canvas (placeholder until bespoke war art is generated!)
  useEffect(() => {
    if (rightTab !== 'war' || !activeRaid) return;
    let rafId = 0;
    const isFighting = activeRaid.phase === 'fighting';

    const drawWar = (ts: number) => {
      const cvs = warCanvasRef.current;
      if (cvs) {
        const ctx = cvs.getContext('2d');
        if (ctx) {
          const w = cvs.width;
          const h = cvs.height;
          const t = ts / 1000;
          ctx.clearRect(0, 0, w, h);

          const imgs = combatImgsRef.current;
          if (imgs.war_battlefield) {
            ctx.drawImage(imgs.war_battlefield, 0, 0, w, h);
            ctx.fillStyle = isFighting ? 'rgba(42, 12, 8, 0.22)' : 'rgba(14, 10, 8, 0.28)';
            ctx.fillRect(0, 0, w, h);
          } else {
            const sky = ctx.createLinearGradient(0, 0, 0, h);
            sky.addColorStop(0, isFighting ? '#2e100d' : '#1f1612');
            sky.addColorStop(0.6, isFighting ? '#4d1f16' : '#302016');
            sky.addColorStop(1, '#160e09');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, h);
          }

          // Animated Flying Volley Arrows from Watchtower during live battle!
          if (isFighting) {
            for (let i = 0; i < 4; i++) {
              const prog = (t * 0.9 + i * 0.25) % 1;
              const ax = 68 + prog * (w - 150);
              const ay = h - 92 - Math.sin(prog * Math.PI) * 44;
              if (imgs.arrow) {
                ctx.save();
                ctx.translate(ax, ay);
                ctx.rotate(-0.35 + prog * 0.7);
                ctx.drawImage(imgs.arrow, -11, -11, 22, 22);
                ctx.restore();
              } else {
                ctx.strokeStyle = '#ffe27a';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(ax - 10, ay + 2);
                ctx.lineTo(ax, ay);
                ctx.stroke();
              }
            }

            // Clashing sparks in center battlefield
            for (let s = 0; s < 10; s++) {
              const ang = t * 5 + s * 1.9;
              const sx = w / 2 + Math.cos(ang) * (18 + (s % 4) * 10);
              const sy = h - 54 + Math.sin(ang * 1.7) * 14;
              ctx.fillStyle = s % 2 === 0 ? '#ffcf5c' : '#ff6a4d';
              ctx.beginPath();
              ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Animated Hand-Painted Defenders — renders OUR ACTUAL assigned squad heroes!
          const actualDefenders = homeHeroes.filter((h) => activeWarDefIds.includes(h.id)).slice(0, 4);
          actualDefenders.forEach((hero, i) => {
            const def = HERO_DEFS[hero.defId];
            const dx = (isFighting ? 148 : 96) + i * 38 + (isFighting ? Math.sin(t * 7 + i) * 6 : 0);
            const dy = h - 32 + (i % 2) * 8;
            const hImg = def ? imgs[def.role] : imgs.Vanguard;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.beginPath();
            ctx.ellipse(dx, dy + 8, 16, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            if (hImg) {
              ctx.drawImage(hImg, dx - 26, dy - 56, 52, 64);
            } else {
              ctx.fillStyle = '#4f82bd';
              ctx.fillRect(dx - 6, dy - 20, 12, 20);
            }
            ctx.font = '700 9px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f5e6cc';
            ctx.fillText(getHeroDisplayName(hero).split(' ')[0], dx, dy + 19);
          });
          for (let j = 0; j < 4; j++) {
            const ex = (isFighting ? w - 156 : w - 92) - j * 34 - (isFighting ? Math.sin(t * 7 + j) * 6 : 0);
            const ey = h - 32 + (j % 2) * 8;
            const rImg = imgs.enemy_raider;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.beginPath();
            ctx.ellipse(ex, ey + 8, 16, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            if (rImg) {
              ctx.drawImage(rImg, ex - 26, ey - 56, 52, 64);
            } else {
              ctx.fillStyle = '#9e3028';
              ctx.fillRect(ex - 6, ey - 20, 12, 20);
            }
          }
        }
      }
      rafId = requestAnimationFrame(drawWar);
    };

    rafId = requestAnimationFrame(drawWar);
    return () => cancelAnimationFrame(rafId);
  }, [rightTab, activeRaid?.id, activeRaid?.phase, activeWarDefIds.length]);

  const warAssignedHeroes = homeHeroes.filter((h) => activeWarDefIds.includes(h.id));

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(920px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Defense Crest, Active War Alert (only when war exists!), & Active Expeditions */}
        <div className="ck-stage-portrait" style={{ justifyContent: 'flex-start', padding: 12, gap: 9 }}>
          <div className="world-def-box">
            <div className="world-def-total">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Shield size={16} color="#f5cb5c" /> Defense
              </span>
              <strong style={{ color: '#f5cb5c', fontSize: 18 }}>{defense.total}</strong>
            </div>
            <div className="world-def-icons">
              <span title="Great Keep">
                <img src="/assets/icons/ui_estate.png" alt="Keep" /> +{defense.keepPower}
              </span>
              <span title="Watchtowers">
                <img src="/assets/sprites/watchtower.png" alt="Towers" /> {watchtowerCount} (+{defense.towerPower})
              </span>
              <span title="Assigned Defenders">
                <img src="/assets/icons/ui_delves.png" alt="Heroes" /> +{defense.heroPower}
              </span>
            </div>
          </div>

          {/* Active Bandit War Card (ONLY appears when an actual war is happening — zero Borders Quiet clutter!) */}
          {activeRaid && (
            <button
              className={`world-raid-card ${activeRaid.phase === 'fighting' ? 'fighting' : ''}`}
              style={{ textAlign: 'left', cursor: 'pointer' }}
              onClick={() => {
                if (delveBattle && !delveBattle.ended) return;
                setRightTab('war');
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#ff8a80', fontWeight: 700, fontSize: 13 }}>
                <Swords size={15} /> {activeRaid.attackerName}
              </div>
              <div style={{ fontSize: 11, color: '#f5e6cc', marginTop: 4 }}>
                {activeRaid.phase === 'fighting'
                  ? `ACTIVE BATTLE · ${fmtTime((activeRaid.battleEndsAt ?? now) - now)}`
                  : `Approaching · ${fmtTime(activeRaid.arrivesAt - now)}`}
              </div>
              <div style={{ fontSize: 11, color: '#f5cb5c', marginTop: 2 }}>
                Enemy Power: <strong>{activeRaid.scouted ? activeRaid.strength : '??? (Scout)'}</strong>
              </div>
            </button>
          )}

          {state.lastRaidReport && (
            <div className="world-report-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 11, color: state.lastRaidReport.victory ? '#8fe87e' : '#ff8a80' }}>
                  {state.lastRaidReport.victory ? 'War Won!' : 'Defeated!'}
                </strong>
                <button className="close-btn" style={{ color: '#d8c39e' }} onClick={onDismissRaidReport}>
                  ×
                </button>
              </div>
              <div style={{ fontSize: 10, color: '#c9b694', marginTop: 2 }}>
                {state.lastRaidReport.attackerName} ({state.lastRaidReport.defensePower} vs {state.lastRaidReport.raidStrength})
              </div>
            </div>
          )}

          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="forge-section-label">Active Expeditions ({activeJobs.length})</div>
            {activeJobs.length === 0 ? (
              <div style={{ fontSize: 11, color: '#9c896d' }}>Click a pin on the map to dispatch.</div>
            ) : (
              activeJobs.map((job) => {
                const info = getExpeditionPhase(job, now);
                const col = PHASE_COLOR[info.phase];
                const phaseLabel =
                  info.phase === 'done'
                    ? 'Returned!'
                    : info.phase === 'marching'
                      ? 'Marching'
                      : info.phase === 'working'
                        ? 'Exploring'
                        : 'Returning';
                return (
                  <div
                    key={job.id}
                    className={`world-exp-item ${focusedJobId === job.id ? 'active' : ''}`}
                    style={{ cursor: 'pointer', borderLeft: `3px solid ${col}` }}
                    onClick={() => {
                      if (delveBattle && !delveBattle.ended) return;
                      setRightTab('map');
                      setFocusedJobId(job.id);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <img src="/assets/sprites/caravan_wagon.png" alt="" style={{ width: 22, height: 18, objectFit: 'contain' }} />
                      <strong style={{ fontSize: 11, flex: 1 }}>{job.name}</strong>
                      <span style={{ fontSize: 10, color: col }}>
                        {info.phase === 'done' ? 'Claim' : fmtTime(job.endsAt - now)}
                      </span>
                    </div>
                    <div style={{ fontSize: 10, color: col, marginTop: 2 }}>{phaseLabel}</div>
                    <div className="queue-bar" style={{ height: 4, marginTop: 3 }}>
                      <div
                        className="queue-bar-fill"
                        style={{ width: `${Math.round(info.pct * 100)}%`, background: col }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT STAGE: 3 Clean Tabs (Map | Frontier Delves | Reports) + On-Demand War View */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_world.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>Frontier</span>
            <div className="ck-inline-tabs">
              <button
                className={`ck-mini-tab ${rightTab === 'map' ? 'active' : ''}`}
                disabled={!!delveBattle && !delveBattle.ended}
                onClick={() => setRightTab('map')}
              >
                <Compass size={12} /> Map
              </button>
              <button
                className={`ck-mini-tab ${rightTab === 'delves' ? 'active' : ''}`}
                onClick={() => setRightTab('delves')}
              >
                <Swords size={12} /> Delves ({availableDelves.length})
              </button>
              <button
                className={`ck-mini-tab ${rightTab === 'reports' ? 'active' : ''}`}
                disabled={!!delveBattle && !delveBattle.ended}
                onClick={() => setRightTab('reports')}
              >
                <ScrollText size={12} /> Reports ({raidHistory.length})
              </button>
            </div>
            <button className="close-btn" style={{ marginLeft: 6, color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          {rightTab === 'map' && (
            focusedJob ? (
              /* CLOSE-UP 3-PHASE EXPEDITION SCENE (Distinct March, Site Work, and Return Placeholder Art!) */
              (() => {
                const info = getExpeditionPhase(focusedJob, now);
                const col = PHASE_COLOR[info.phase];
                const party = allHeroes.filter((h) => focusedJob.heroIds.includes(h.id));
                const sceneClass =
                  info.phase === 'marching'
                    ? 'exp-scene-march'
                    : info.phase === 'working'
                      ? 'exp-scene-work'
                      : 'exp-scene-return';
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <button
                        className="parchment-btn"
                        style={{ padding: '4px 10px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        onClick={() => setFocusedJobId(null)}
                      >
                        <ArrowLeft size={12} /> Frontier Map
                      </button>
                      <strong style={{ color: '#f5cb5c', fontSize: 14 }}>{focusedJob.name}</strong>
                      <span style={{ fontSize: 12, color: col }}>
                        {info.phase === 'done' ? 'Returned!' : fmtTime(focusedJob.endsAt - now)}
                      </span>
                    </div>

                    <div
                      className={`exp-closeup-scene ${sceneClass}`}
                      style={{
                        backgroundImage: `linear-gradient(180deg, rgba(16,10,5,0.22), rgba(16,10,5,0.58)), url('${
                          info.phase === 'marching'
                            ? '/assets/world/expedition_march.jpg'
                            : info.phase === 'working'
                              ? BIOME_SCENE_BG[focusedJob.biome] ?? '/assets/wilds/forest_glade.jpg'
                              : '/assets/world/expedition_return.jpg'
                        }')`,
                      }}
                    >
                      <div className="exp-scene-phase-badge" style={{ borderColor: col, color: col }}>
                        {info.phase === 'marching' && 'Marching Outbound Trail'}
                        {info.phase === 'working' && 'Exploring & Gathering on Site'}
                        {info.phase === 'returning' && 'Dusk Road Homeward'}
                        {info.phase === 'done' && 'Arrived at Dvarholm Gates!'}
                      </div>

                      {/* Illuminated Travel Path Line for Marching & Returning Stages */}
                      {(info.phase === 'marching' || info.phase === 'returning' || info.phase === 'done') && (() => {
                        const caravanLeftPct =
                          info.phase === 'marching'
                            ? 14 + (info.pct / 0.3) * 72
                            : info.phase === 'returning'
                              ? 86 - ((info.pct - 0.7) / 0.3) * 72
                              : 14;
                        const fillPct =
                          info.phase === 'marching'
                            ? Math.min(100, (info.pct / 0.3) * 100)
                            : info.phase === 'returning'
                              ? Math.min(100, ((info.pct - 0.7) / 0.3) * 100)
                              : 100;
                        return (
                          <div className="exp-trail-track">
                            <span className="exp-trail-node left">
                              <span className="exp-trail-dot" style={{ borderColor: col }} />
                              <span>{info.phase === 'marching' ? 'Dvarholm' : focusedJob.name.split(' ')[0]}</span>
                            </span>
                            <div className="exp-trail-line">
                              <div
                                className="exp-trail-fill"
                                style={{
                                  width: `${fillPct}%`,
                                  background: col,
                                  marginLeft: info.phase === 'returning' ? 'auto' : undefined,
                                }}
                              />
                            </div>
                            <span className="exp-trail-node right">
                              <span className="exp-trail-dot" style={{ borderColor: col }} />
                              <span>{info.phase === 'marching' ? focusedJob.name.split(' ')[0] : 'Dvarholm'}</span>
                            </span>
                            <div
                              className="exp-scene-caravan on-trail"
                              style={{ left: `${caravanLeftPct}%` }}
                            >
                              <img
                                src="/assets/sprites/caravan_wagon.png"
                                alt="Caravan"
                                style={{
                                  width: 64,
                                  height: 50,
                                  objectFit: 'contain',
                                  transform: info.phase === 'returning' ? 'scaleX(-1)' : 'none',
                                }}
                              />
                              <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                                {party.map((h) => (
                                  <img
                                    key={h.id}
                                    src={HERO_DEFS[h.defId]?.portrait}
                                    alt={getHeroDisplayName(h)}
                                    className="exp-scene-hero-mini"
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {info.phase === 'working' && (
                        <div className="exp-scene-caravan" style={{ left: '50%' }}>
                          <img
                            src="/assets/sprites/caravan_wagon.png"
                            alt="Caravan"
                            style={{ width: 64, height: 50, objectFit: 'contain' }}
                          />
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                            {party.map((h) => (
                              <img
                                key={h.id}
                                src={HERO_DEFS[h.defId]?.portrait}
                                alt={getHeroDisplayName(h)}
                                className="exp-scene-hero-mini"
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="exp-phase-strip">
                      <span style={{ borderColor: info.phase === 'marching' ? '#6fd17d' : undefined, color: info.phase === 'marching' ? '#6fd17d' : undefined }}>
                        1. March
                      </span>
                      <span style={{ borderColor: info.phase === 'working' ? '#e05a4d' : undefined, color: info.phase === 'working' ? '#e05a4d' : undefined }}>
                        2. Site Work
                      </span>
                      <span style={{ borderColor: info.phase === 'returning' || info.phase === 'done' ? '#f5cb5c' : undefined, color: info.phase === 'returning' || info.phase === 'done' ? '#f5cb5c' : undefined }}>
                        3. Return
                      </span>
                    </div>

                    <div className="world-region-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        {Object.entries(focusedJob.rewards).map(([k, v]) => (
                          <span key={k} className="ck-mini-cost" style={{ color: '#9de892' }}>
                            <img src={RES_ICON[k as ResourceKey]} alt={k} /> +{v}
                          </span>
                        ))}
                        <span style={{ fontSize: 11, color: '#f5cb5c' }}>+{focusedJob.xpReward} XP</span>
                      </div>
                      {info.phase === 'done' && (
                        <button
                          className="parchment-btn gold"
                          style={{ padding: '6px 14px', fontSize: 12 }}
                          onClick={() => {
                            sfx.playFanfare();
                            onClaimExpedition(focusedJob);
                            setFocusedJobId(null);
                          }}
                        >
                          Claim Spoils
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
              /* INTERACTIVE FRONTIER MAP WITH PHASE-COLORED LINES & PERSISTENT DESTINATION NAMES */
              <>
                <div className="frontier-map-board">
                  <svg className="frontier-map-roads" viewBox="0 0 100 100" preserveAspectRatio="none">
                    {offers.map((o) => (
                      <line
                        key={o.id}
                        x1="50"
                        y1="50"
                        x2={o.xPct}
                        y2={o.yPct}
                        stroke="rgba(244, 207, 110, 0.35)"
                        strokeWidth="0.7"
                        strokeDasharray="2 2"
                      />
                    ))}
                    {activeJobs.map((j) => {
                      const col = PHASE_COLOR[getExpeditionPhase(j, now).phase];
                      return (
                        <line
                          key={j.id}
                          x1="50"
                          y1="50"
                          x2={j.xPct}
                          y2={j.yPct}
                          stroke={col}
                          strokeWidth="1.35"
                        />
                      );
                    })}
                  </svg>

                  <div className="frontier-keep-pin" style={{ left: '50%', top: '50%' }}>
                    <img src="/assets/icons/ui_estate.png" alt="Dvarholm" />
                    <span>Dvarholm</span>
                  </div>

                  {/* Available Randomized Expedition Pins */}
                  {offers.map((o) => (
                    <button
                      key={o.id}
                      className={`frontier-node-pin ${selectedOffer?.id === o.id ? 'active' : ''}`}
                      style={{ left: `${o.xPct}%`, top: `${o.yPct}%` }}
                      onClick={() => setSelectedOfferId(o.id)}
                    >
                      <Compass size={12} />
                      <span>{o.name}</span>
                    </button>
                  ))}

                  {/* Active Expedition Destination Pins (NEVER disappear when dispatched!) */}
                  {activeJobs.map((j) => {
                    const info = getExpeditionPhase(j, now);
                    const col = PHASE_COLOR[info.phase];
                    return (
                      <button
                        key={`dest-${j.id}`}
                        className="frontier-node-pin"
                        style={{
                          left: `${j.xPct}%`,
                          top: `${j.yPct}%`,
                          borderColor: col,
                          color: col,
                        }}
                        onClick={() => setFocusedJobId(j.id)}
                      >
                        <Compass size={12} />
                        <span>{j.name}</span>
                      </button>
                    );
                  })}

                  {/* Moving Caravan Tokens Colored by Phase (Green=March, Red=Work, Yellow=Return) */}
                  {activeJobs.map((j) => {
                    const info = getExpeditionPhase(j, now);
                    const col = PHASE_COLOR[info.phase];
                    return (
                      <button
                        key={`car-${j.id}`}
                        className="frontier-caravan-pin"
                        style={{ left: `${info.xPct}%`, top: `${info.yPct}%`, borderColor: col }}
                        title={`${j.name} — Click for Close-Up`}
                        onClick={() => setFocusedJobId(j.id)}
                      >
                        <img src="/assets/sprites/caravan_wagon.png" alt="Caravan" />
                      </button>
                    );
                  })}
                </div>

                {selectedOffer ? (
                  <div className="world-region-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: 14, color: '#f5cf76' }}>{selectedOffer.name}</strong>
                      <span style={{ fontSize: 11, color: '#d5c19e', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Clock size={12} /> {Math.round(selectedOffer.durationSeconds / 60)}m · PWR{' '}
                        <strong className={selectedPower < selectedOffer.minPower && validExpHeroIds.length > 0 ? 'missing-val' : ''}>
                          {selectedOffer.minPower}
                        </strong>
                      </span>
                    </div>

                    <div className="delve-card-meta" style={{ marginBottom: 8 }}>
                      <span className={`ck-mini-cost ${state.resources.food < selectedOffer.foodCost ? 'missing-val' : ''}`}>
                        <img src="/assets/icons/res_food.png" alt="" /> -{selectedOffer.foodCost}
                      </span>
                      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#9de892' }}>
                        {Object.entries(selectedOffer.rewards).map(([k, v]) => (
                          <span key={k} className="ck-mini-cost" style={{ color: '#9de892' }}>
                            <img src={RES_ICON[k as ResourceKey]} alt={k} /> +{v}
                          </span>
                        ))}
                        <span>+{selectedOffer.xpReward} XP</span>
                      </span>
                    </div>

                    <div className="world-hero-pick-row">
                      {allHeroes.map((h) => {
                        const def = HERO_DEFS[h.defId];
                        const away = busyIds.has(h.id);
                        const cd = Math.max(0, (h.cooldownUntil ?? 0) - now);
                        const disabled = away || cd > 0;
                        const picked = validExpHeroIds.includes(h.id);
                        return (
                          <button
                            key={h.id}
                            className={`world-hero-chip ${picked ? 'picked' : ''}`}
                            disabled={disabled}
                            style={{ opacity: disabled ? 0.45 : 1 }}
                            onClick={() => toggleExpHero(h.id)}
                          >
                            <img src={def?.portrait} alt={getHeroDisplayName(h)} />
                            <span>
                              {getHeroDisplayName(h)}{' '}
                              {away ? '(Away)' : cd > 0 ? `(${fmtTime(cd)})` : `· ${getHeroPower(h)}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      className="parchment-btn gold"
                      style={{ width: '100%', marginTop: 9, padding: '8px 14px', display: 'flex', justifyContent: 'center', gap: 8 }}
                      disabled={
                        validExpHeroIds.length === 0 ||
                        state.resources.food < selectedOffer.foodCost ||
                        selectedPower < selectedOffer.minPower
                      }
                      onClick={() => {
                        sfx.playFanfare();
                        onStartExpedition(selectedOffer, validExpHeroIds);
                        setSelectedHeroIds([]);
                      }}
                    >
                      <Compass size={14} /> Dispatch ({selectedPower}/{selectedOffer.minPower} PWR)
                      <span className={`ck-mini-cost ${state.resources.food < selectedOffer.foodCost ? 'missing-val' : ''}`}>
                        <img src="/assets/icons/res_food.png" alt="" /> {selectedOffer.foodCost}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="world-region-card" style={{ fontSize: 12, color: '#bfa989', textAlign: 'center' }}>
                    All contracts dispatched — fresh frontier expeditions arrive after cooldown.
                  </div>
                )}
              </>
            )
          )}

          {rightTab === 'delves' && (
            /* RARE DISAPPEARING FRONTIER DELVES / BOSS RAIDS (Inside Frontier Modal!) */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {!delveBattle ? (
                availableDelves.length === 0 ? (
                  <div className="world-region-card" style={{ textAlign: 'center', padding: 24, color: '#bfa989' }}>
                    <Swords size={26} color="#f5cb5c" style={{ marginBottom: 6 }} />
                    <div style={{ fontWeight: 700, color: '#e6d3b3' }}>Frontier Lairs Cleared</div>
                    <div style={{ fontSize: 11, marginTop: 4 }}>
                      Next rare Boss Raid rumors in ~{fmtTime((state.nextDelveSpawnAt ?? now) - now)}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="delve-squad-picker">
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#ebd7b3', marginBottom: 5 }}>
                        <span>Pick Raid Squad ({activeDelveSquad.length}/4)</span>
                        <span>
                          Squad Power: <strong style={{ color: '#f5cb5c' }}>{delveSquadPower}</strong>
                        </span>
                      </div>
                      <div className="world-hero-pick-row">
                        {allHeroes.map((h) => {
                          const def = HERO_DEFS[h.defId];
                          const away = busyIds.has(h.id);
                          const cdMs = Math.max(0, (h.cooldownUntil ?? 0) - now);
                          const mhp = getHeroMaxHp(h);
                          const curHp = Math.min(mhp, h.hp ?? mhp);
                          const disabled = away || cdMs > 0 || curHp <= 0;
                          const picked = validDelveSquadIds.includes(h.id);
                          return (
                            <button
                              key={h.id}
                              className={`world-hero-chip ${picked ? 'picked' : ''}`}
                              disabled={disabled}
                              style={{ opacity: disabled ? 0.45 : 1 }}
                              onClick={() => toggleDelveHero(h.id)}
                            >
                              <img src={def?.portrait} alt={getHeroDisplayName(h)} />
                              <span>
                                {getHeroDisplayName(h)}{' '}
                                {away ? '(Away)' : cdMs > 0 ? `(${fmtTime(cdMs)})` : `· ${getHeroPower(h)}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="delve-card-list">
                      {availableDelves.map((d) => {
                        const lowFood = state.resources.food < d.foodCost;
                        const strongEnough = delveSquadPower >= d.recommendedPower;
                        return (
                          <button
                            key={d.id}
                            className={`delve-card visual ${selectedDelve?.id === d.id ? 'active' : ''}`}
                            onClick={() => setSelectedDelveId(d.id)}
                          >
                            <img
                              src={DELVE_ICON[d.id] ?? '/assets/icons/ui_delves.png'}
                              alt={d.name}
                              className="delve-card-emblem"
                            />
                            <div style={{ flex: 1 }}>
                              <div className="delve-card-top">
                                <strong>{d.name}</strong>
                                <span style={{ fontSize: 11, color: strongEnough ? '#8fe87e' : '#f4cf6e' }}>
                                  PWR {d.recommendedPower}
                                </span>
                              </div>
                              <div className="delve-card-meta">
                                <span className={`ck-mini-cost ${lowFood ? 'missing-val' : ''}`}>
                                  <img src="/assets/icons/res_food.png" alt="" /> -{d.foodCost}
                                </span>
                                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#9de892' }}>
                                  {Object.entries(d.rewards).map(([k, v]) => (
                                    <span key={k} className="ck-mini-cost" style={{ color: '#9de892' }}>
                                      <img src={RES_ICON[k as ResourceKey]} alt={k} /> +{v}
                                    </span>
                                  ))}
                                  <span>+{d.xpReward} XP</span>
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {selectedDelve && (
                      <button
                        className="parchment-btn gold"
                        style={{ padding: '9px 16px', display: 'flex', justifyContent: 'center', gap: 8 }}
                        disabled={
                          activeDelveSquad.length === 0 || state.resources.food < selectedDelve.foodCost
                        }
                        onClick={startDelveBattle}
                      >
                        <Swords size={15} />{' '}
                        {activeDelveSquad.length === 0
                          ? 'Select Ready Heroes Above'
                          : `Raid ${selectedDelve.name}`}
                        {activeDelveSquad.length > 0 && (
                          <span className={`ck-mini-cost ${state.resources.food < selectedDelve.foodCost ? 'missing-val' : ''}`}>
                            <img src="/assets/icons/res_food.png" alt="" /> {selectedDelve.foodCost}
                          </span>
                        )}
                      </button>
                    )}
                  </>
                )
              ) : (
                <div className="delve-arena">
                  <div className="delve-hp-row">
                    <div style={{ flex: 1 }}>
                      <div className="meter-label" style={{ fontSize: 11, color: '#8fe87e' }}>
                        <span>Squad {delveBattle.squadShield > 0 ? `(+${delveBattle.squadShield} Shd)` : ''}</span>
                        <span>{Math.ceil(delveBattle.squadHp)}/{delveBattle.squadMaxHp}</span>
                      </div>
                      <div className="queue-bar" style={{ height: 8 }}>
                        <div
                          className="queue-bar-fill"
                          style={{
                            width: `${(delveBattle.squadHp / Math.max(1, delveBattle.squadMaxHp)) * 100}%`,
                            background: '#6fd17d',
                          }}
                        />
                      </div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div className="meter-label" style={{ fontSize: 11, color: '#ff8a80' }}>
                        <span>{delveBattle.delve.enemyName}</span>
                        <span>{Math.ceil(delveBattle.enemyHp)}/{delveBattle.enemyMaxHp}</span>
                      </div>
                      <div className="queue-bar" style={{ height: 8 }}>
                        <div
                          className="queue-bar-fill"
                          style={{
                            width: `${(delveBattle.enemyHp / Math.max(1, delveBattle.enemyMaxHp)) * 100}%`,
                            background: '#e05a4d',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <canvas ref={delveCanvasRef} width={480} height={160} className="delve-canvas" />

                  <div className="delve-ult-row">
                    {delveBattle.squad.map((h) => {
                      const def = HERO_DEFS[h.defId];
                      const sm = ROLE_SKILL_META[def?.role ?? 'Vanguard'] ?? ROLE_SKILL_META.Vanguard;
                      const pct = Math.min(100, Math.round(delveBattle.ultCharges[h.id] ?? 0));
                      const ready = pct >= 100 && !delveBattle.ended;
                      return (
                        <button
                          key={h.id}
                          className={`delve-ult-btn ${ready ? 'ready' : ''}`}
                          disabled={!ready}
                          onClick={() => triggerDelveUltimate(h.id)}
                        >
                          <img src={sm.icon} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
                          <span>{def?.ultimateName ?? 'Skill'}</span>
                          <span className="delve-ult-pct">{ready ? 'CAST!' : `${pct}%`}</span>
                        </button>
                      );
                    })}
                  </div>

                  {delveBattle.ended && (
                    <div className="delve-result-bar">
                      <strong style={{ color: delveBattle.ended === 'victory' ? '#8fe87e' : '#ff8a80' }}>
                        {delveBattle.ended === 'victory'
                          ? `Victory! Loot & +${delveBattle.delve.xpReward} XP claimed.`
                          : 'Squad Retreated — Heal wounded Heroes!'}
                      </strong>
                      <button
                        className="parchment-btn gold"
                        style={{ padding: '5px 12px', fontSize: 11 }}
                        onClick={() => {
                          delveBattleRef.current = null;
                          setDelveBattle(null);
                        }}
                      >
                        Return
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {rightTab === 'war' && activeRaid && (
            /* ON-DEMAND ANIMATED ACTIVE WAR SCREEN (Always-visible DEF + Live Siege Canvas!) */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="war-battle-frame">
                <canvas ref={warCanvasRef} width={520} height={175} className="war-battle-canvas" />

                <div className="exp-scene-phase-badge" style={{ borderColor: '#e05a4d', color: '#ffd6d1' }}>
                  {activeRaid.phase === 'fighting'
                    ? `SIEGE BATTLE · ${fmtTime((activeRaid.battleEndsAt ?? now) - now)}`
                    : `${activeRaid.attackerName} APPROACHING · ${fmtTime(activeRaid.arrivesAt - now)}`}
                </div>

                {/* Fixed Always-Visible DEF vs STR Header Strip (NEVER clipped even with 4 heroes!) */}
                <div className="war-hud-overlay">
                  <div className="war-hud-side">
                    <span className="war-power-pill def">DEF {defense.total}</span>
                    <div className="war-avatar-row">
                      {warAssignedHeroes.slice(0, 4).map((h) => (
                        <img
                          key={h.id}
                          src={HERO_DEFS[h.defId]?.portrait}
                          alt={getHeroDisplayName(h)}
                          className={`war-fighter-avatar ${activeRaid.phase === 'fighting' ? 'clashing' : ''}`}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="war-hud-side right">
                    <span className="war-power-pill str">
                      STR {activeRaid.scouted ? activeRaid.strength : '???'}
                    </span>
                    <img
                      src="/assets/portraits/smuggler.jpg"
                      alt="Raiders"
                      className={`war-fighter-avatar enemy ${activeRaid.phase === 'fighting' ? 'clashing' : ''}`}
                    />
                  </div>
                </div>
              </div>

              {activeRaid.phase !== 'fighting' ? (
                <div className="world-region-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {!activeRaid.scouted && (
                    <button
                      className="parchment-btn"
                      style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: '7px 12px' }}
                      disabled={!canScout}
                      onClick={() => {
                        sfx.playCoin();
                        onScoutRaid(activeRaid.id);
                      }}
                    >
                      <Eye size={14} /> Scout Enemy Strength
                      <span className="ck-mini-cost">
                        <span className={state.resources.gold < 15 ? 'missing-val' : ''}>
                          <img src="/assets/icons/res_gold.png" alt="" />15
                        </span>
                        <span className={state.resources.food < 5 ? 'missing-val' : ''} style={{ marginLeft: 4 }}>
                          <img src="/assets/icons/res_food.png" alt="" />5
                        </span>
                      </span>
                    </button>
                  )}

                  <div style={{ fontSize: 11, color: '#ebd7b3' }}>
                    Assign Defenders (Keep + Towers always defend; wounded heroes risk death):
                  </div>
                  <div className="world-hero-pick-row">
                    {homeHeroes.map((h) => {
                      const mhp = getHeroMaxHp(h);
                      const cur = Math.min(mhp, h.hp ?? mhp);
                      const picked = validWarDefIds.includes(h.id);
                      return (
                        <button
                          key={h.id}
                          className={`world-hero-chip ${picked ? 'picked' : ''}`}
                          onClick={() => toggleWarDefender(h.id)}
                        >
                          <img src={HERO_DEFS[h.defId]?.portrait} alt={getHeroDisplayName(h)} />
                          <span>
                            {getHeroDisplayName(h)} ·{' '}
                            <strong style={{ color: '#f5cb5c' }}>{getHeroPower(h)} PWR</strong> ·{' '}
                            <strong style={{ color: cur < mhp * 0.45 ? '#ff7e75' : '#8fe87e' }}>
                              {Math.round((cur / Math.max(1, mhp)) * 100)}% HP
                            </strong>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    className="parchment-btn gold"
                    style={{ padding: '8px 14px', display: 'flex', justifyContent: 'center', gap: 6 }}
                    onClick={() => {
                      sfx.playFanfare();
                      onEngageRaid(activeRaid.id, validWarDefIds);
                    }}
                  >
                    <Swords size={15} /> Engage Enemy Warband (45s Live Battle)
                  </button>
                </div>
              ) : (
                <div className="world-region-card" style={{ textAlign: 'center', fontSize: 12, color: '#f5e6cc' }}>
                  Garrison &amp; Watchtowers clashing with <strong>{activeRaid.attackerName}</strong> — ends in{' '}
                  <strong>{fmtTime((activeRaid.battleEndsAt ?? now) - now)}</strong>.
                </div>
              )}
            </div>
          )}

          {rightTab === 'reports' && (
            <div className="war-reports-list">
              {raidHistory.length === 0 ? (
                <div className="world-region-card" style={{ textAlign: 'center', color: '#bfa989', padding: 20 }}>
                  No battles recorded yet.
                </div>
              ) : (
                raidHistory.map((rep) => (
                  <div
                    key={`${rep.id}-${rep.resolvedAt}`}
                    className={`war-report-row ${rep.victory ? 'win' : 'loss'}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: rep.victory ? '#8fe87e' : '#ff8a80', fontSize: 13 }}>
                        {rep.victory ? 'VICTORY' : 'DEFEAT'} · {rep.attackerName}
                      </strong>
                      <span style={{ fontSize: 11, color: '#d5c19e' }}>
                        DEF {rep.defensePower} vs STR {rep.raidStrength}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 5, fontSize: 11 }}>
                      {rep.lootGained &&
                        Object.entries(rep.lootGained).map(([k, v]) => (
                          <span key={k} className="ck-mini-cost" style={{ color: '#9de892' }}>
                            <img src={RES_ICON[k as ResourceKey]} alt={k} /> +{v}
                          </span>
                        ))}
                      {rep.lootLost &&
                        Object.entries(rep.lootLost).map(([k, v]) => (
                          <span key={k} className="ck-mini-cost missing-val">
                            <img src={RES_ICON[k as ResourceKey]} alt={k} /> -{v}
                          </span>
                        ))}
                      {rep.fallenHeroes && rep.fallenHeroes.length > 0 && (
                        <span style={{ color: '#ff7e75', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Skull size={12} /> Fallen: {rep.fallenHeroes.join(', ')}
                        </span>
                      )}
                    </div>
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
