import { useState } from 'react';
import { Clock, Compass, Flag, Shield, Swords, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { EXPEDITION_REGIONS, HERO_DEFS, type ExpeditionRegionDef } from '../engine/catalog';
import {
  getBusyHeroIds,
  getHeroPower,
  getRealmDefensePower,
} from '../engine/simulation';
import type { RealmState, ResourceKey } from '../engine/types';

interface WorldMapModalProps {
  state: RealmState;
  now: number;
  onStartExpedition: (region: ExpeditionRegionDef, heroIds: string[]) => void;
  onClaimExpedition: (jobId: string, region: ExpeditionRegionDef) => void;
  onResolveRaid: (raidId: string) => void;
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

function fmtTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/** Crusader-Kings Split-Stage World Map, Timed Expeditions & AI Bandit Raid Defense */
export function WorldMapModal({
  state,
  now,
  onStartExpedition,
  onClaimExpedition,
  onResolveRaid,
  onDismissRaidReport,
  onClose,
}: WorldMapModalProps) {
  const [selectedRegionId, setSelectedRegionId] = useState<string>(EXPEDITION_REGIONS[0].id);
  const [selectedHeroIds, setSelectedHeroIds] = useState<string[]>([]);

  const busyIds = getBusyHeroIds(state);
  const availableHeroes = (state.heroes ?? []).filter((h) => !busyIds.has(h.id));
  const validSelectedIds = selectedHeroIds.filter((id) =>
    availableHeroes.some((h) => h.id === id),
  );
  const selectedPower = availableHeroes
    .filter((h) => validSelectedIds.includes(h.id))
    .reduce((sum, h) => sum + getHeroPower(h), 0);

  const region =
    EXPEDITION_REGIONS.find((r) => r.id === selectedRegionId) ?? EXPEDITION_REGIONS[0];
  const defense = getRealmDefensePower(state);
  const activeRaid = (state.pendingRaids ?? []).find((r) => !r.resolved) ?? null;
  const watchtowerCount = state.buildings.filter(
    (b) => b.type === 'watchtower' && !b.construction,
  ).length;

  const toggleHero = (heroId: string) => {
    setSelectedHeroIds((prev) => {
      const clean = prev.filter((id) => availableHeroes.some((h) => h.id === id));
      if (clean.includes(heroId)) return clean.filter((id) => id !== heroId);
      if (clean.length >= 2) return [clean[1], heroId];
      return [...clean, heroId];
    });
  };

  const lowFood = state.resources.food < region.foodCost;
  const lowPower = selectedPower < region.minPower;
  const canDispatch = validSelectedIds.length > 0 && !lowFood && !lowPower;

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(900px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Realm Defense & Bandit Raid Watch */}
        <div className="ck-stage-portrait" style={{ justifyContent: 'flex-start', padding: 14, gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
            <Shield size={18} color="#f5cb5c" />
            <span className="forge-title" style={{ fontSize: 14 }}>
              Realm Defense
            </span>
          </div>

          <div className="world-def-box">
            <div className="world-def-total">
              <span>Defense Power</span>
              <strong style={{ color: '#f5cb5c', fontSize: 18 }}>{defense.total}</strong>
            </div>
            <div className="world-def-row">
              <span>Great Keep</span>
              <strong>+{defense.keepPower}</strong>
            </div>
            <div className="world-def-row">
              <span>Watchtowers ({watchtowerCount})</span>
              <strong>+{defense.towerPower}</strong>
            </div>
            <div className="world-def-row">
              <span>Home Heroes</span>
              <strong>+{defense.heroPower}</strong>
            </div>
          </div>

          {/* Active Incoming Bandit Raid Warning */}
          {activeRaid ? (
            <div className="world-raid-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#ff8a80', fontWeight: 700, fontSize: 13 }}>
                <Swords size={15} /> {activeRaid.attackerName}
              </div>
              <div style={{ fontSize: 11, color: '#e6d3b3', margin: '4px 0' }}>
                Arriving in <strong>{fmtTime(activeRaid.arrivesAt - now)}</strong> · Raid Strength{' '}
                <strong style={{ color: defense.total >= activeRaid.strength ? '#8fe87e' : '#ff7e75' }}>
                  {activeRaid.strength}
                </strong>
              </div>
              <div style={{ fontSize: 11, color: defense.total >= activeRaid.strength ? '#8fe87e' : '#f4cf6e', marginBottom: 8 }}>
                {defense.total >= activeRaid.strength
                  ? 'Garrison holds the advantage — sally out for spoils!'
                  : 'Build Watchtowers or equip Hero gear before they strike!'}
              </div>
              <button
                className="parchment-btn gold"
                style={{ width: '100%', padding: '7px 10px', fontSize: 12 }}
                onClick={() => {
                  sfx.playFanfare();
                  onResolveRaid(activeRaid.id);
                }}
              >
                Sally Out &amp; Defend Now
              </button>
            </div>
          ) : (
            <div className="world-peace-card">
              <Flag size={14} color="#8fe87e" />
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#e6d3b3' }}>
                  Borders Quiet
                </div>
                <div style={{ fontSize: 11, color: '#a8967a' }}>
                  Next bandit scout in ~{fmtTime((state.nextRaidAt ?? now) - now)}
                </div>
              </div>
            </div>
          )}

          {/* Last Raid Report */}
          {state.lastRaidReport && (
            <div className="world-report-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 12, color: state.lastRaidReport.victory ? '#8fe87e' : '#ff8a80' }}>
                  {state.lastRaidReport.victory ? 'Raid Repelled!' : 'Bandits Pillaged!'}
                </strong>
                <button className="close-btn" style={{ color: '#d8c39e' }} onClick={onDismissRaidReport}>
                  ×
                </button>
              </div>
              <div style={{ fontSize: 11, color: '#c9b694' }}>
                {state.lastRaidReport.attackerName} (Str {state.lastRaidReport.raidStrength} vs Def{' '}
                {state.lastRaidReport.defensePower})
              </div>
            </div>
          )}

          {/* Active / Ready Expeditions */}
          {(state.expeditions ?? []).length > 0 && (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="forge-section-label">Active Expeditions</div>
              {(state.expeditions ?? []).map((job) => {
                const reg = EXPEDITION_REGIONS.find((r) => r.id === job.regionId);
                if (!reg) return null;
                const done = now >= job.endsAt;
                return (
                  <div key={job.id} className="world-exp-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <strong>{reg.name}</strong>
                      <span style={{ color: done ? '#8fe87e' : '#f4cf6e' }}>
                        {done ? 'Returned!' : fmtTime(job.endsAt - now)}
                      </span>
                    </div>
                    {done && (
                      <button
                        className="parchment-btn gold"
                        style={{ width: '100%', marginTop: 5, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          sfx.playFanfare();
                          onClaimExpedition(job.id, reg);
                        }}
                      >
                        Claim Expedition Spoils
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT STAGE: Illustrated Frontier Map & Expedition Dispatch */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_world.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>
              Frontier Map &amp; Expeditions
            </span>
            <button
              className="close-btn"
              style={{ marginLeft: 'auto', color: '#e6d3b3' }}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>

          {/* Interactive Medieval Frontier Map */}
          <div className="frontier-map-board">
            <svg className="frontier-map-roads" viewBox="0 0 100 100" preserveAspectRatio="none">
              {EXPEDITION_REGIONS.map((r) => (
                <line
                  key={r.id}
                  x1="50"
                  y1="50"
                  x2={r.xPct}
                  y2={r.yPct}
                  stroke="rgba(244, 207, 110, 0.38)"
                  strokeWidth="0.7"
                  strokeDasharray="2 2"
                />
              ))}
            </svg>

            {/* Central Dvarholm Keep Marker */}
            <div className="frontier-keep-pin" style={{ left: '50%', top: '50%' }}>
              <img src="/assets/icons/ui_estate.png" alt="Dvarholm" />
              <span>Dvarholm</span>
            </div>

            {/* 4 Clickable Frontier Regions */}
            {EXPEDITION_REGIONS.map((r) => {
              const activeHere = (state.expeditions ?? []).some((e) => e.regionId === r.id);
              return (
                <button
                  key={r.id}
                  className={`frontier-node-pin ${selectedRegionId === r.id ? 'active' : ''} ${activeHere ? 'marching' : ''}`}
                  style={{ left: `${r.xPct}%`, top: `${r.yPct}%` }}
                  onClick={() => setSelectedRegionId(r.id)}
                >
                  <Compass size={13} />
                  <span>{r.name}</span>
                </button>
              );
            })}
          </div>

          {/* Selected Region Details + Party Selector */}
          <div className="world-region-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14, color: '#f5cf76' }}>{region.name}</strong>
              <span style={{ fontSize: 11, color: '#d5c19e', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Clock size={12} /> {Math.round(region.durationSeconds / 60)}m · Min Power{' '}
                <strong className={lowPower && validSelectedIds.length > 0 ? 'missing-val' : ''}>
                  {region.minPower}
                </strong>
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#bfa989', margin: '3px 0 8px' }}>
              {region.subtitle}
            </div>

            <div className="delve-card-meta" style={{ marginBottom: 8 }}>
              <span className={`ck-mini-cost ${lowFood ? 'missing-val' : ''}`}>
                <img src="/assets/icons/res_food.png" alt="Food" /> -{region.foodCost} Rations
              </span>
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#9de892' }}>
                {Object.entries(region.rewards).map(([k, v]) => (
                  <span key={k} className="ck-mini-cost" style={{ color: '#9de892' }}>
                    <img src={RES_ICON[k as ResourceKey]} alt={k} /> +{v}
                  </span>
                ))}
                <span>+{region.xpReward} XP</span>
              </span>
            </div>

            {/* Pick 1-2 Available Heroes */}
            <div style={{ fontSize: 11, color: '#d8c39e', marginBottom: 5 }}>
              Select 1–2 Heroes (Selected Power:{' '}
              <strong style={{ color: selectedPower >= region.minPower ? '#8fe87e' : '#ff7e75' }}>
                {selectedPower}
              </strong>
              /{region.minPower}):
            </div>
            <div className="world-hero-pick-row">
              {availableHeroes.length === 0 ? (
                <span style={{ fontSize: 11, color: '#a8967a' }}>
                  All heroes are currently away on expeditions.
                </span>
              ) : (
                availableHeroes.map((h) => {
                  const def = HERO_DEFS[h.defId];
                  const picked = validSelectedIds.includes(h.id);
                  return (
                    <button
                      key={h.id}
                      className={`world-hero-chip ${picked ? 'picked' : ''}`}
                      onClick={() => toggleHero(h.id)}
                    >
                      <img src={def?.portrait} alt={def?.name} />
                      <span>
                        {def?.name} (Pwr {getHeroPower(h)})
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <button
              className="parchment-btn gold"
              style={{ width: '100%', marginTop: 10, padding: '8px 14px', display: 'flex', justifyContent: 'center', gap: 8 }}
              disabled={!canDispatch}
              onClick={() => {
                sfx.playFanfare();
                onStartExpedition(region, validSelectedIds);
                setSelectedHeroIds([]);
              }}
            >
              <Compass size={15} /> Dispatch Expedition
              <span className={`ck-mini-cost ${lowFood ? 'missing-val' : ''}`}>
                <img src="/assets/icons/res_food.png" alt="" /> {region.foodCost}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
