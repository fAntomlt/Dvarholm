import { useEffect, useRef, useState } from 'react';
import { Award, Shield, Sparkles, Swords, UserPlus, Wrench, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { DELVE_DEFS, HERO_DEFS, type DelveDef } from '../engine/catalog';
import {
  canAfford,
  getBusyHeroIds,
  getHeroPower,
  getHeroXpToNextLevel,
} from '../engine/simulation';
import type { ForgeQuality, GearSlot, RealmState, ResourceKey } from '../engine/types';

interface DelvesModalProps {
  state: RealmState;
  now: number;
  onRecruitHero: (heroDefId: string) => void;
  onEquipItem: (heroId: string, itemId: string) => void;
  onUnequipItem: (heroId: string, slot: GearSlot) => void;
  onStartDelve: (delve: DelveDef) => void;
  onCompleteDelve: (delve: DelveDef, victory: boolean) => void;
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

const QUALITY_COLORS: Record<ForgeQuality, string> = {
  rough: '#9c9284',
  solid: '#c9a66b',
  fine: '#6fd17d',
  masterwork: '#f5cb5c',
  mythic: '#ff7b47',
};

interface CombatFloat {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface ActiveBattle {
  delve: DelveDef;
  squadHp: number;
  squadMaxHp: number;
  squadShield: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyStunSec: number;
  ultCharges: Record<string, number>; // heroId -> 0..100
  ended: 'victory' | 'defeat' | null;
}

/** Crusader-Kings Split-Stage Hero Roster, Armory Gear & Active Frontier Delves */
export function DelvesModal({
  state,
  now,
  onRecruitHero,
  onEquipItem,
  onUnequipItem,
  onStartDelve,
  onCompleteDelve,
  onClose,
}: DelvesModalProps) {
  const [tab, setTab] = useState<'heroes' | 'delves'>('heroes');
  const [selectedDefId, setSelectedDefId] = useState<string>('sir_aldous');
  const [selectedDelveId, setSelectedDelveId] = useState<string>(DELVE_DEFS[0].id);
  const [battle, setBattle] = useState<ActiveBattle | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleRef = useRef<ActiveBattle | null>(null);
  const floatsRef = useRef<CombatFloat[]>([]);
  const flashRef = useRef<{ hero: number; enemy: number; ultText: string; ultTimer: number }>({
    hero: 0,
    enemy: 0,
    ultText: '',
    ultTimer: 0,
  });
  const floatSeq = useRef(1);
  const resolvedRef = useRef(false);

  const busyIds = getBusyHeroIds(state);
  const heroes = state.heroes ?? [];
  const homeHeroes = heroes.filter((h) => !busyIds.has(h.id));
  const homePower = homeHeroes.reduce((s, h) => s + getHeroPower(h), 0);

  const selectedDef = HERO_DEFS[selectedDefId] ?? HERO_DEFS.sir_aldous;
  const recruitedHero = heroes.find((h) => h.defId === selectedDef.id) ?? null;
  const isSelectedBusy = recruitedHero ? busyIds.has(recruitedHero.id) : false;

  const selectedDelve = DELVE_DEFS.find((d) => d.id === selectedDelveId) ?? DELVE_DEFS[0];
  const delveCooldownMs = Math.max(0, (state.nextDelveAt ?? 0) - now);
  const delveCdLabel = `${Math.floor(Math.ceil(delveCooldownMs / 1000) / 60)}:${String(Math.ceil(delveCooldownMs / 1000) % 60).padStart(2, '0')}`;

  const startDelveBattle = () => {
    if (homeHeroes.length === 0 || state.resources.food < selectedDelve.foodCost || delveCooldownMs > 0) return;
    resolvedRef.current = false;
    onStartDelve(selectedDelve);
    const squadMaxHp = homeHeroes.reduce((sum, h) => {
      const def = HERO_DEFS[h.defId];
      const shieldBonus = (h.equipment.shield?.power ?? 0) * 3;
      return sum + (def?.baseHp ?? 100) + (h.level - 1) * 18 + shieldBonus;
    }, 0);
    const ultCharges: Record<string, number> = {};
    for (const h of homeHeroes) ultCharges[h.id] = 35;
    const initial: ActiveBattle = {
      delve: selectedDelve,
      squadHp: squadMaxHp,
      squadMaxHp,
      squadShield: 0,
      enemyHp: selectedDelve.enemyHp,
      enemyMaxHp: selectedDelve.enemyHp,
      enemyStunSec: 0,
      ultCharges,
      ended: null,
    };
    battleRef.current = initial;
    floatsRef.current = [];
    setBattle(initial);
    sfx.playFanfare();
  };

  const triggerUltimate = (heroId: string) => {
    const b = battleRef.current;
    if (!b || b.ended) return;
    const hero = homeHeroes.find((h) => h.id === heroId);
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
      const dmg = Math.round(pow * 1.1);
      const shieldGain = Math.round(pow * 1.4);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      nextShield += shieldGain;
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 370,
        y: 80,
        text: `-${dmg} AEGIS!`,
        color: '#f5cb5c',
        life: 1.1,
      });
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 135,
        y: 78,
        text: `+${shieldGain} Shield`,
        color: '#7cd4ff',
        life: 1.1,
      });
    } else if (def.role === 'Ranger') {
      const dmg = Math.round(pow * 1.85);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 370,
        y: 75,
        text: `-${dmg} VOLLEY!`,
        color: '#ff9654',
        life: 1.1,
      });
    } else if (def.role === 'Berserker') {
      const dmg = Math.round(pow * 1.6);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      nextStun = Math.max(nextStun, 2.4);
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 370,
        y: 75,
        text: `-${dmg} STUN!`,
        color: '#ff6a4d',
        life: 1.1,
      });
    } else {
      const heal = Math.round(b.squadMaxHp * 0.28 + pow * 0.8);
      const dmg = Math.round(pow * 0.8);
      nextSquadHp = Math.min(b.squadMaxHp, nextSquadHp + heal);
      nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
      floatsRef.current.push({
        id: floatSeq.current++,
        x: 135,
        y: 75,
        text: `+${heal} MEND!`,
        color: '#78e389',
        life: 1.1,
      });
    }

    flashRef.current.enemy = 0.28;
    flashRef.current.ultText = `${def.name}: ${def.ultimateName}!`;
    flashRef.current.ultTimer = 1.1;
    sfx.playAnvilStrike(1, true);

    const ended: ActiveBattle['ended'] = nextEnemyHp <= 0 ? 'victory' : null;
    const updated: ActiveBattle = {
      ...b,
      squadHp: nextSquadHp,
      squadShield: nextShield,
      enemyHp: nextEnemyHp,
      enemyStunSec: nextStun,
      ultCharges: nextUlt,
      ended,
    };
    battleRef.current = updated;
    setBattle(updated);

    if (ended && !resolvedRef.current) {
      resolvedRef.current = true;
      sfx.playFanfare();
      onCompleteDelve(b.delve, true);
    }
  };

  // Smooth rAF tactical combat loop + animated arena canvas
  useEffect(() => {
    if (!battle) return;
    let rafId = 0;
    let lastTs = performance.now();
    let attackAcc = 0;
    let enemyAcc = 0;

    const squadAtk = homeHeroes.reduce((sum, h) => {
      const def = HERO_DEFS[h.defId];
      const gearBonus =
        (h.equipment.weapon?.power ?? 0) * 0.65 + (h.equipment.tool?.power ?? 0) * 0.35;
      return sum + (def?.baseAtk ?? 14) + (h.level - 1) * 4 + gearBonus;
    }, 0);

    const step = (ts: number) => {
      const dt = Math.min(0.08, (ts - lastTs) / 1000);
      lastTs = ts;
      const b = battleRef.current;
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

        // Hero squad strike every 0.85s
        if (attackAcc >= 0.85) {
          attackAcc -= 0.85;
          const dmg = Math.max(6, Math.round(squadAtk * (0.9 + Math.random() * 0.22)));
          nextEnemyHp = Math.max(0, nextEnemyHp - dmg);
          flashRef.current.enemy = 0.16;
          floatsRef.current.push({
            id: floatSeq.current++,
            x: 355 + (Math.random() - 0.5) * 42,
            y: 96 + (Math.random() - 0.5) * 18,
            text: `-${dmg}`,
            color: '#f7e1a8',
            life: 0.85,
          });
          for (const h of homeHeroes) {
            nextUlt[h.id] = Math.min(100, (nextUlt[h.id] ?? 0) + 22);
          }
          changed = true;
        }

        // Enemy strike every 1.25s (unless stunned!)
        if (enemyAcc >= 1.25) {
          enemyAcc -= 1.25;
          if (nextStun <= 0 && nextEnemyHp > 0) {
            const rawDmg = Math.max(4, Math.round(b.delve.enemyAtk * (0.85 + Math.random() * 0.3)));
            const absorbed = Math.min(nextShield, rawDmg);
            nextShield -= absorbed;
            const hpDmg = rawDmg - absorbed;
            nextSquadHp = Math.max(0, nextSquadHp - hpDmg);
            flashRef.current.hero = 0.16;
            floatsRef.current.push({
              id: floatSeq.current++,
              x: 135 + (Math.random() - 0.5) * 36,
              y: 96 + (Math.random() - 0.5) * 18,
              text: hpDmg > 0 ? `-${hpDmg}` : 'BLOCKED',
              color: hpDmg > 0 ? '#ff7a70' : '#7cd4ff',
              life: 0.85,
            });
            changed = true;
          }
        }

        if (changed) {
          const ended: ActiveBattle['ended'] =
            nextEnemyHp <= 0 ? 'victory' : nextSquadHp <= 0 ? 'defeat' : null;
          const updated: ActiveBattle = {
            ...b,
            squadHp: nextSquadHp,
            squadShield: nextShield,
            enemyHp: nextEnemyHp,
            enemyStunSec: nextStun,
            ultCharges: nextUlt,
            ended,
          };
          battleRef.current = updated;
          setBattle(updated);

          if (ended && !resolvedRef.current) {
            resolvedRef.current = true;
            if (ended === 'victory') sfx.playFanfare();
            else sfx.playAnvilStrike(0, false);
            onCompleteDelve(b.delve, ended === 'victory');
          }
        }
      }

      // Update floating damage text & flash timers
      flashRef.current.hero = Math.max(0, flashRef.current.hero - dt);
      flashRef.current.enemy = Math.max(0, flashRef.current.enemy - dt);
      flashRef.current.ultTimer = Math.max(0, flashRef.current.ultTimer - dt);
      for (const f of floatsRef.current) {
        f.y -= 28 * dt;
        f.life -= dt;
      }
      floatsRef.current = floatsRef.current.filter((f) => f.life > 0);

      // Render Battle Canvas
      const cvs = canvasRef.current;
      if (cvs) {
        const ctx = cvs.getContext('2d');
        if (ctx) {
          const w = cvs.width;
          const h = cvs.height;
          ctx.clearRect(0, 0, w, h);

          // Atmospheric frontier cavern / pine clearing backdrop
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, '#1c1510');
          grad.addColorStop(0.65, '#2b1e15');
          grad.addColorStop(1, '#140e0a');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          // Ground stone horizon
          ctx.fillStyle = 'rgba(214,169,92,0.08)';
          ctx.fillRect(0, h - 46, w, 46);
          ctx.strokeStyle = 'rgba(214,169,92,0.28)';
          ctx.beginPath();
          ctx.moveTo(0, h - 46);
          ctx.lineTo(w, h - 46);
          ctx.stroke();

          // Hero Squad tokens (left)
          const t = ts / 1000;
          homeHeroes.forEach((hero, idx) => {
            const def = HERO_DEFS[hero.defId];
            const hx = 88 + idx * 38;
            const hy = h - 56 + (idx % 2) * 8;
            const lunge = Math.max(0, Math.sin(t * 7 + idx)) * 6;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.beginPath();
            ctx.ellipse(hx + lunge, hy + 18, 16, 6, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle =
              flashRef.current.hero > 0
                ? '#ff877d'
                : def?.role === 'Vanguard'
                  ? '#5c8fc9'
                  : def?.role === 'Ranger'
                    ? '#52a362'
                    : def?.role === 'Berserker'
                      ? '#c95c38'
                      : '#7d62c4';
            ctx.beginPath();
            ctx.roundRect(hx - 12 + lunge, hy - 22, 24, 34, 6);
            ctx.fill();
            ctx.strokeStyle = '#f4cf6e';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            // Helmet / Head
            ctx.fillStyle = '#e8c39e';
            ctx.beginPath();
            ctx.arc(hx + lunge, hy - 28, 9, 0, Math.PI * 2);
            ctx.fill();
          });

          // Enemy Warband / Boss token (right)
          const cur = battleRef.current;
          if (cur && cur.enemyHp > 0) {
            const ex = 375;
            const ey = h - 60;
            const bob = Math.sin(t * 4.5) * 3;
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.ellipse(ex, ey + 24, 28, 9, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = flashRef.current.enemy > 0 ? '#ffffff' : '#8f2c24';
            ctx.beginPath();
            ctx.roundRect(ex - 22, ey - 36 + bob, 44, 52, 8);
            ctx.fill();
            ctx.strokeStyle = cur.enemyStunSec > 0 ? '#f5cb5c' : '#d96658';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#361a18';
            ctx.beginPath();
            ctx.arc(ex, ey - 44 + bob, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ff5947';
            ctx.fillRect(ex - 6, ey - 46 + bob, 4, 3);
            ctx.fillRect(ex + 2, ey - 46 + bob, 4, 3);
          }

          // Floating damage & heal callouts
          ctx.font = '700 13px Cinzel, serif';
          ctx.textAlign = 'center';
          for (const f of floatsRef.current) {
            ctx.globalAlpha = Math.min(1, f.life * 1.4);
            ctx.fillStyle = f.color;
            ctx.fillText(f.text, f.x, f.y);
          }
          ctx.globalAlpha = 1;

          // Ultimate banner flash
          if (flashRef.current.ultTimer > 0) {
            ctx.fillStyle = 'rgba(20, 12, 6, 0.72)';
            ctx.fillRect(w / 2 - 140, 10, 280, 24);
            ctx.strokeStyle = '#f5cb5c';
            ctx.strokeRect(w / 2 - 140, 10, 280, 24);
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
  }, [battle !== null]);

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(860px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Selected Hero Portrait & Squad Roster Strip */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src={selectedDef.portrait}
              alt={selectedDef.name}
              className={`ck-portrait-img ${battle && !battle.ended ? 'excited' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">
              {selectedDef.name} {recruitedHero ? `· Lv.${recruitedHero.level}` : ''}
            </div>
            <div className="ck-portrait-role">
              {selectedDef.role} ·{' '}
              {recruitedHero ? `Power ${getHeroPower(recruitedHero)}` : 'Unrecruited'}
            </div>
          </div>

          {recruitedHero && (
            <div style={{ width: '100%', padding: '0 10px 6px' }}>
              <div className="meter-label" style={{ fontSize: 10, color: '#d8c39e' }}>
                <span>XP</span>
                <span>
                  {recruitedHero.xp} / {getHeroXpToNextLevel(recruitedHero.level)}
                </span>
              </div>
              <div className="queue-bar" style={{ height: 5 }}>
                <div
                  className="queue-bar-fill"
                  style={{
                    width: `${Math.min(100, (recruitedHero.xp / Math.max(1, getHeroXpToNextLevel(recruitedHero.level))) * 100)}%`,
                    background: '#f5cb5c',
                  }}
                />
              </div>
            </div>
          )}

          {/* Compact 4-Hero Roster Switcher */}
          <div className="hero-roster-strip">
            {Object.values(HERO_DEFS).map((hd) => {
              const owned = heroes.find((h) => h.defId === hd.id);
              const away = owned ? busyIds.has(owned.id) : false;
              return (
                <button
                  key={hd.id}
                  className={`hero-mini-btn ${selectedDefId === hd.id ? 'active' : ''} ${!owned ? 'locked' : ''}`}
                  onClick={() => setSelectedDefId(hd.id)}
                  title={`${hd.name} (${hd.role})`}
                >
                  <img src={hd.portrait} alt={hd.name} />
                  <span>{owned ? (away ? 'Away' : `Lv.${owned.level}`) : 'Hire'}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT STAGE: Heroes & Armory OR Active Frontier Delves */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_delves.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>
              Warband &amp; Delves
            </span>
            <div className="ck-inline-tabs">
              <button
                className={`ck-mini-tab ${tab === 'heroes' ? 'active' : ''}`}
                disabled={!!battle && !battle.ended}
                onClick={() => setTab('heroes')}
              >
                <Shield size={13} /> Heroes &amp; Gear
              </button>
              <button
                className={`ck-mini-tab ${tab === 'delves' ? 'active' : ''}`}
                onClick={() => setTab('delves')}
              >
                <Swords size={13} /> Frontier Delves
              </button>
            </div>
            <button
              className="close-btn"
              style={{ marginLeft: 6, color: '#e6d3b3' }}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>

          {tab === 'heroes' ? (
            !recruitedHero ? (
              <div className="hero-recruit-box">
                <div className="ck-story-quote">
                  <strong>{selectedDef.name}</strong> ({selectedDef.title}) —{' '}
                  {selectedDef.ultimateName}: {selectedDef.ultimateDesc}
                </div>
                <div className="hero-stat-row">
                  <span>Base Power: <strong>{selectedDef.basePower}</strong></span>
                  <span>HP: <strong>{selectedDef.baseHp}</strong></span>
                  <span>ATK: <strong>{selectedDef.baseAtk}</strong></span>
                </div>
                <button
                  className="parchment-btn gold"
                  style={{ width: '100%', padding: '9px 14px', display: 'flex', justifyContent: 'center', gap: 8 }}
                  disabled={!canAfford(state.resources, selectedDef.recruitCost)}
                  onClick={() => {
                    sfx.playFanfare();
                    onRecruitHero(selectedDef.id);
                  }}
                >
                  <UserPlus size={15} /> Recruit {selectedDef.name}
                  <span className="ck-mini-cost">
                    {Object.entries(selectedDef.recruitCost).map(([k, v]) => {
                      if (!v) return null;
                      const rk = k as ResourceKey;
                      const miss = state.resources[rk] < v;
                      return (
                        <span key={k} className={miss ? 'missing-val' : ''} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <img src={RES_ICON[rk]} alt={k} />
                          {v}
                        </span>
                      );
                    })}
                  </span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="hero-ult-card">
                  <Sparkles size={14} color="#f5cb5c" />
                  <span>
                    <strong>{selectedDef.ultimateName}:</strong> {selectedDef.ultimateDesc}
                  </span>
                  {recruitedHero.titles.length > 0 && (
                    <span className="hero-title-tag">
                      <Award size={11} /> {recruitedHero.titles[recruitedHero.titles.length - 1]}
                    </span>
                  )}
                </div>

                {isSelectedBusy && (
                  <div style={{ fontSize: 11, color: '#f5cb5c', padding: '5px 8px', background: 'rgba(245,203,92,0.1)' }}>
                    Currently away on a World Expedition — gear swaps unlock on return.
                  </div>
                )}

                {/* 3 Gear Slots */}
                <div className="hero-gear-grid">
                  {(
                    [
                      ['weapon', 'Weapon', Swords],
                      ['shield', 'Shield', Shield],
                      ['tool', 'Tool / Charm', Wrench],
                    ] as [GearSlot, string, typeof Swords][]
                  ).map(([slot, label, Icon]) => {
                    const eq = recruitedHero.equipment[slot];
                    return (
                      <div
                        key={slot}
                        className="hero-gear-slot"
                        style={{ borderColor: eq ? QUALITY_COLORS[eq.quality] : undefined }}
                      >
                        <div className="hero-gear-slot-head">
                          <Icon size={12} /> {label}
                        </div>
                        {eq ? (
                          <>
                            <div style={{ fontSize: 12, fontWeight: 700, color: QUALITY_COLORS[eq.quality] }}>
                              {eq.name}
                            </div>
                            <div style={{ fontSize: 11, color: '#d5c19e' }}>
                              +{eq.power} Power · {eq.quality}
                            </div>
                            <button
                              className="parchment-btn"
                              style={{ fontSize: 10, padding: '2px 6px', marginTop: 4 }}
                              disabled={isSelectedBusy}
                              onClick={() => onUnequipItem(recruitedHero.id, slot)}
                            >
                              Unequip
                            </button>
                          </>
                        ) : (
                          <div style={{ fontSize: 11, color: '#8f7d63' }}>Empty Slot</div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Forged Armory Rack */}
                <div className="forge-section-label">
                  Forged Armory Rack ({(state.inventory ?? []).length})
                </div>
                {(state.inventory ?? []).length === 0 ? (
                  <div style={{ fontSize: 12, color: '#a8967a' }}>
                    Forge weapons, shields, or tools in the Master&apos;s Forge to equip your Heroes!
                  </div>
                ) : (
                  <div className="armory-list" style={{ maxHeight: 150 }}>
                    {(state.inventory ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="armory-item"
                        style={{ borderLeft: `3px solid ${QUALITY_COLORS[item.quality]}` }}
                      >
                        <div>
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
                            +{item.power} Power · Slot: {item.category}
                          </div>
                        </div>
                        <button
                          className="parchment-btn gold"
                          style={{ padding: '4px 10px', fontSize: 11 }}
                          disabled={isSelectedBusy}
                          onClick={() => {
                            sfx.playCoin();
                            onEquipItem(recruitedHero.id, item.id);
                          }}
                        >
                          Equip
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          ) : (
            /* TAB 2: ACTIVE FRONTIER DELVES */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!battle ? (
                <>
                  <div className="delve-summary-bar">
                    <span>
                      Home Squad: <strong>{homeHeroes.length} Hero{homeHeroes.length === 1 ? '' : 'es'}</strong>
                    </span>
                    <span>
                      Squad Power: <strong style={{ color: '#f5cb5c' }}>{homePower}</strong>
                    </span>
                  </div>

                  <div className="delve-card-list">
                    {DELVE_DEFS.map((d) => {
                      const lowFood = state.resources.food < d.foodCost;
                      const strongEnough = homePower >= d.recommendedPower;
                      return (
                        <button
                          key={d.id}
                          className={`delve-card ${selectedDelveId === d.id ? 'active' : ''}`}
                          onClick={() => setSelectedDelveId(d.id)}
                        >
                          <div className="delve-card-top">
                            <strong>{d.name}</strong>
                            <span style={{ fontSize: 11, color: strongEnough ? '#8fe87e' : '#f4cf6e' }}>
                              Rec. Power {d.recommendedPower}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: '#bfa989', marginBottom: 4 }}>{d.subtitle}</div>
                          <div className="delve-card-meta">
                            <span className={`ck-mini-cost ${lowFood ? 'missing-val' : ''}`}>
                              <img src="/assets/icons/res_food.png" alt="Food" /> -{d.foodCost}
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
                        </button>
                      );
                    })}
                  </div>

                  <button
                    className="parchment-btn gold"
                    style={{ padding: '10px 16px', display: 'flex', justifyContent: 'center', gap: 8 }}
                    disabled={
                      homeHeroes.length === 0 ||
                      state.resources.food < selectedDelve.foodCost ||
                      delveCooldownMs > 0
                    }
                    onClick={startDelveBattle}
                  >
                    <Swords size={15} />{' '}
                    {delveCooldownMs > 0
                      ? `Squad Resting (${delveCdLabel})`
                      : `Launch ${selectedDelve.name}`}
                    {delveCooldownMs <= 0 && (
                      <span
                        className={`ck-mini-cost ${state.resources.food < selectedDelve.foodCost ? 'missing-val' : ''}`}
                      >
                        <img src="/assets/icons/res_food.png" alt="" /> {selectedDelve.foodCost}
                      </span>
                    )}
                  </button>
                </>
              ) : (
                /* LIVE TACTICAL ARENA */
                <div className="delve-arena">
                  <div className="delve-hp-row">
                    <div style={{ flex: 1 }}>
                      <div className="meter-label" style={{ fontSize: 11, color: '#8fe87e' }}>
                        <span>Dvarholm Squad {battle.squadShield > 0 ? `(+${battle.squadShield} Shd)` : ''}</span>
                        <span>{Math.ceil(battle.squadHp)}/{battle.squadMaxHp}</span>
                      </div>
                      <div className="queue-bar" style={{ height: 8 }}>
                        <div
                          className="queue-bar-fill"
                          style={{
                            width: `${(battle.squadHp / Math.max(1, battle.squadMaxHp)) * 100}%`,
                            background: '#6fd17d',
                          }}
                        />
                      </div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div className="meter-label" style={{ fontSize: 11, color: '#ff8a80' }}>
                        <span>{battle.delve.enemyName}</span>
                        <span>{Math.ceil(battle.enemyHp)}/{battle.enemyMaxHp}</span>
                      </div>
                      <div className="queue-bar" style={{ height: 8 }}>
                        <div
                          className="queue-bar-fill"
                          style={{
                            width: `${(battle.enemyHp / Math.max(1, battle.enemyMaxHp)) * 100}%`,
                            background: '#e05a4d',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <canvas
                    ref={canvasRef}
                    width={480}
                    height={165}
                    className="delve-canvas"
                  />

                  {/* Manual Hero Ultimate Buttons */}
                  <div className="delve-ult-row">
                    {homeHeroes.map((h) => {
                      const def = HERO_DEFS[h.defId];
                      const pct = Math.min(100, Math.round(battle.ultCharges[h.id] ?? 0));
                      const ready = pct >= 100 && !battle.ended;
                      return (
                        <button
                          key={h.id}
                          className={`delve-ult-btn ${ready ? 'ready' : ''}`}
                          disabled={!ready}
                          onClick={() => triggerUltimate(h.id)}
                        >
                          <Sparkles size={13} />
                          <span>{def?.ultimateName ?? 'Ultimate'}</span>
                          <span className="delve-ult-pct">{ready ? 'CAST!' : `${pct}%`}</span>
                        </button>
                      );
                    })}
                  </div>

                  {battle.ended && (
                    <div className="delve-result-bar">
                      <strong style={{ color: battle.ended === 'victory' ? '#8fe87e' : '#ff8a80' }}>
                        {battle.ended === 'victory'
                          ? `Victory! Loot & +${battle.delve.xpReward} Hero XP claimed.`
                          : 'Squad Retreated — Forge stronger gear or recruit another Hero!'}
                      </strong>
                      <button
                        className="parchment-btn gold"
                        style={{ padding: '5px 12px', fontSize: 11 }}
                        onClick={() => {
                          battleRef.current = null;
                          setBattle(null);
                        }}
                      >
                        Return to Camp
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
