import { useState } from 'react';
import { Heart, Shield, Swords, UserPlus, Wrench, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { HERO_DEFS } from '../engine/catalog';
import {
  canAfford,
  getBusyHeroIds,
  getHeroDisplayName,
  getHeroMaxHp,
  getHeroPower,
  getHeroXpToNextLevel,
} from '../engine/simulation';
import type { ForgeQuality, GearSlot, RealmState, ResourceKey } from '../engine/types';

interface DelvesModalProps {
  state: RealmState;
  now: number;
  onRecruitHero: (heroDefId: string) => void;
  onRecruitCandidate: (candidateId: string) => void;
  onHealHero: (heroId: string) => void;
  onEquipItem: (heroId: string, itemId: string) => void;
  onUnequipItem: (heroId: string, slot: GearSlot) => void;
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

const GEAR_ICON: Record<string, string> = {
  reinforced_beams: '/assets/icons/bp_beams.png',
  iron_shortsword: '/assets/icons/bp_shortsword.png',
  steel_longsword: '/assets/icons/bp_shortsword.png',
  bearded_axe: '/assets/icons/bp_axe.png',
  ashwood_longbow: '/assets/icons/bp_warbow.png',
  elder_staff: '/assets/icons/bp_staff.png',
  heater_shield: '/assets/icons/bp_shield.png',
  buckler_bracer: '/assets/icons/bp_buckler.png',
  runic_ward: '/assets/icons/bp_ward.png',
  master_plowshare: '/assets/icons/bp_plowshare.png',
  war_horn_charm: '/assets/icons/bp_warhorn.png',
};

const ROLE_SKILL_META: Record<string, { icon: string; badge: string; color: string }> = {
  Vanguard: { icon: '/assets/icons/bp_shield.png', badge: 'Shield + Counter', color: '#7cd4ff' },
  Ranger: { icon: '/assets/icons/bp_warbow.png', badge: 'Piercing Volley', color: '#ff9c59' },
  Berserker: { icon: '/assets/icons/bp_axe.png', badge: 'Heavy Stun', color: '#ff6e59' },
  Herbalist: { icon: '/assets/icons/bp_staff.png', badge: 'Squad Heal', color: '#7fe88f' },
};

const QUALITY_COLORS: Record<ForgeQuality, string> = {
  rough: '#9c9284',
  solid: '#c9a66b',
  fine: '#6fd17d',
  masterwork: '#f5cb5c',
  mythic: '#ff7b47',
};

function fmtCd(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Crusader-Kings Split-Stage Warband Roster & Visual Armory Modal */
export function DelvesModal({
  state,
  now,
  onRecruitHero,
  onRecruitCandidate,
  onHealHero,
  onEquipItem,
  onUnequipItem,
  onClose,
}: DelvesModalProps) {
  const [selectedKey, setSelectedKey] = useState<string>(
    (state.heroes ?? [])[0]?.id ?? 'def:sir_aldous',
  );

  const busyIds = getBusyHeroIds(state);
  const heroes = state.heroes ?? [];
  const recruitPool = state.recruitPool ?? [];

  const missingLegendDefs = Object.values(HERO_DEFS).filter(
    (d) => !heroes.some((h) => h.defId === d.id && !h.customName),
  );

  const selectedOwned = heroes.find((h) => h.id === selectedKey) ?? null;
  const selectedLegendDef =
    !selectedOwned && selectedKey.startsWith('def:')
      ? HERO_DEFS[selectedKey.slice(4)] ?? null
      : null;
  const selectedCand =
    !selectedOwned && selectedKey.startsWith('cand:')
      ? recruitPool.find((c) => c.id === selectedKey.slice(5)) ?? null
      : null;

  const activeDef = selectedOwned
    ? HERO_DEFS[selectedOwned.defId] ?? HERO_DEFS.sir_aldous
    : selectedLegendDef
      ? selectedLegendDef
      : selectedCand
        ? HERO_DEFS[selectedCand.defId] ?? HERO_DEFS.sir_aldous
        : HERO_DEFS.sir_aldous;

  const isSelectedBusy = selectedOwned ? busyIds.has(selectedOwned.id) : false;
  const selectedCdMs = selectedOwned ? Math.max(0, (selectedOwned.cooldownUntil ?? 0) - now) : 0;
  const selectedMaxHp = selectedOwned ? getHeroMaxHp(selectedOwned) : activeDef.baseHp;
  const selectedHp = selectedOwned
    ? Math.min(selectedMaxHp, selectedOwned.hp ?? selectedMaxHp)
    : activeDef.baseHp;

  const skillMeta = ROLE_SKILL_META[activeDef.role] ?? ROLE_SKILL_META.Vanguard;
  const salveCount = state.artisanal?.salve ?? 0;
  const canHealWithMats =
    salveCount > 0 || (state.resources.herbs >= 6 && state.resources.food >= 12);

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(880px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Non-Overlapping Hero Portrait + HP/XP Bars + Roster Strip */}
        <div className="ck-stage-portrait hero-left-stage">
          <div className="ck-portrait-frame" style={{ height: 215, flexShrink: 0 }}>
            <img src={activeDef.portrait} alt={activeDef.name} className="ck-portrait-img" />
            <div className="ck-portrait-vignette" />
          </div>

          <div className="hero-static-plate">
            <div className="ck-portrait-name">
              {selectedOwned
                ? `${getHeroDisplayName(selectedOwned)} · Lv.${selectedOwned.level}`
                : selectedCand
                  ? `${selectedCand.customName} · Lv.${selectedCand.level}`
                  : activeDef.name}
            </div>
            <div className="ck-portrait-role">
              {activeDef.role} ·{' '}
              {selectedOwned
                ? `Power ${getHeroPower(selectedOwned)}`
                : `Base Power ${activeDef.basePower}`}
            </div>
          </div>

          {selectedOwned && (
            <div className="hero-vitals-box">
              <div className="meter-label" style={{ fontSize: 10, color: '#9de892' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Heart size={10} /> HP
                </span>
                <span>
                  {selectedHp} / {selectedMaxHp}
                </span>
              </div>
              <div className="queue-bar" style={{ height: 6, marginBottom: 6 }}>
                <div
                  className="queue-bar-fill"
                  style={{
                    width: `${Math.min(100, (selectedHp / Math.max(1, selectedMaxHp)) * 100)}%`,
                    background: selectedHp < selectedMaxHp * 0.4 ? '#e05a4d' : '#6fd17d',
                  }}
                />
              </div>

              <div className="meter-label" style={{ fontSize: 10, color: '#f5cb5c' }}>
                <span>XP</span>
                <span>
                  {selectedOwned.xp} / {getHeroXpToNextLevel(selectedOwned.level)}
                </span>
              </div>
              <div className="queue-bar" style={{ height: 5 }}>
                <div
                  className="queue-bar-fill"
                  style={{
                    width: `${Math.min(100, (selectedOwned.xp / Math.max(1, getHeroXpToNextLevel(selectedOwned.level))) * 100)}%`,
                    background: '#f5cb5c',
                  }}
                />
              </div>

              {selectedHp < selectedMaxHp && (() => {
                const heroInExp = (state.expeditions ?? []).some(
                  (e) => !e.claimed && e.heroIds.includes(selectedOwned.id),
                );
                const heroInRaid = (state.pendingRaids ?? []).some(
                  (r) =>
                    !r.resolved &&
                    ((r.defenderHeroIds ?? []).includes(selectedOwned.id) ||
                      (r.phase === 'fighting' && r.defenderHeroIds === undefined)),
                );
                const heroAway = heroInExp || heroInRaid;
                return (
                <button
                  className="parchment-btn gold"
                  style={{
                    width: '100%',
                    marginTop: 7,
                    padding: '4px 8px',
                    fontSize: 11,
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                  disabled={!canHealWithMats || heroAway}
                  onClick={() => {
                    if (heroAway) return;
                    sfx.playFanfare();
                    onHealHero(selectedOwned.id);
                  }}
                >
                  <Heart size={12} /> {heroAway ? 'In Battle / Away' : 'Heal'}
                  {!heroAway && (salveCount > 0 ? (
                    <span className="ck-mini-cost">
                      <img src="/assets/icons/rec_salve.png" alt="Salve" /> 1
                    </span>
                  ) : (
                    <span className="ck-mini-cost">
                      <span className={state.resources.herbs < 6 ? 'missing-val' : ''}>
                        <img src="/assets/icons/res_herbs.png" alt="" />6
                      </span>
                      <span
                        className={state.resources.food < 12 ? 'missing-val' : ''}
                        style={{ marginLeft: 3 }}
                      >
                        <img src="/assets/icons/res_food.png" alt="" />12
                      </span>
                    </span>
                  ))}
                </button>
                );
              })()}
            </div>
          )}

          <div className="hero-roster-strip">
            {heroes.map((h) => {
              const def = HERO_DEFS[h.defId];
              const away = busyIds.has(h.id);
              const cd = Math.max(0, (h.cooldownUntil ?? 0) - now);
              const mhp = getHeroMaxHp(h);
              const hpPct = Math.min(100, ((h.hp ?? mhp) / Math.max(1, mhp)) * 100);
              const xpPct = Math.min(
                100,
                (h.xp / Math.max(1, getHeroXpToNextLevel(h.level))) * 100,
              );
              return (
                <button
                  key={h.id}
                  className={`hero-mini-btn ${selectedKey === h.id ? 'active' : ''}`}
                  onClick={() => setSelectedKey(h.id)}
                  title={`${getHeroDisplayName(h)} (Lv.${h.level})`}
                >
                  <img src={def?.portrait} alt={getHeroDisplayName(h)} />
                  <div className="hero-mini-bars">
                    <div className="hero-mini-bar hp">
                      <div style={{ width: `${hpPct}%` }} />
                    </div>
                    <div className="hero-mini-bar xp">
                      <div style={{ width: `${xpPct}%` }} />
                    </div>
                  </div>
                  <span>{away ? 'Away' : cd > 0 ? fmtCd(cd) : `Lv.${h.level}`}</span>
                </button>
              );
            })}

            {missingLegendDefs.map((hd) => (
              <button
                key={`def:${hd.id}`}
                className={`hero-mini-btn locked ${selectedKey === `def:${hd.id}` ? 'active' : ''}`}
                onClick={() => setSelectedKey(`def:${hd.id}`)}
                title={`Recruit ${hd.name}`}
              >
                <img src={hd.portrait} alt={hd.name} />
                <span>Hire</span>
              </button>
            ))}

            {recruitPool.map((cand) => {
              const def = HERO_DEFS[cand.defId];
              return (
                <button
                  key={`cand:${cand.id}`}
                  className={`hero-mini-btn locked ${selectedKey === `cand:${cand.id}` ? 'active' : ''}`}
                  onClick={() => setSelectedKey(`cand:${cand.id}`)}
                  title={`Recruit ${cand.customName}`}
                >
                  <img src={def?.portrait} alt={cand.customName} />
                  <span>New</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT STAGE: Pure Visual Heroes & Armory */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_delves.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>
              Warband &amp; Armory
            </span>
            <button
              className="close-btn"
              style={{ marginLeft: 'auto', color: '#e6d3b3' }}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>

          {!selectedOwned ? (
            <div className="hero-recruit-box">
              <div className="hero-skill-crest">
                <div className="hero-skill-icon" style={{ borderColor: skillMeta.color }}>
                  <img src={skillMeta.icon} alt={activeDef.ultimateName} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong style={{ color: '#f5cb5c', fontSize: 13 }}>
                      {activeDef.ultimateName}
                    </strong>
                    <span className="hero-skill-tag" style={{ color: skillMeta.color }}>
                      {skillMeta.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#c9b694' }}>{activeDef.ultimateDesc}</div>
                </div>
              </div>

              <div className="hero-stat-row">
                <span>
                  Power <strong>{activeDef.basePower}</strong>
                </span>
                <span>
                  HP <strong>{activeDef.baseHp}</strong>
                </span>
                <span>
                  ATK <strong>{activeDef.baseAtk}</strong>
                </span>
              </div>

              {selectedLegendDef && (
                <button
                  className="parchment-btn gold"
                  style={{
                    width: '100%',
                    padding: '9px 14px',
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                  disabled={!canAfford(state.resources, selectedLegendDef.recruitCost)}
                  onClick={() => {
                    sfx.playFanfare();
                    onRecruitHero(selectedLegendDef.id);
                    setSelectedKey(`hero-${selectedLegendDef.id}`);
                  }}
                >
                  <UserPlus size={15} /> Recruit {selectedLegendDef.name}
                  <span className="ck-mini-cost">
                    {Object.entries(selectedLegendDef.recruitCost).map(([k, v]) => {
                      if (!v) return null;
                      const rk = k as ResourceKey;
                      const miss = state.resources[rk] < v;
                      return (
                        <span
                          key={k}
                          className={miss ? 'missing-val' : ''}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                        >
                          <img src={RES_ICON[rk]} alt={k} />
                          {v}
                        </span>
                      );
                    })}
                  </span>
                </button>
              )}

              {selectedCand && (
                <button
                  className="parchment-btn gold"
                  style={{
                    width: '100%',
                    padding: '9px 14px',
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                  disabled={heroes.length >= 6 || !canAfford(state.resources, selectedCand.cost)}
                  onClick={() => {
                    sfx.playFanfare();
                    onRecruitCandidate(selectedCand.id);
                    setSelectedKey(`hero-${selectedCand.id}`);
                  }}
                >
                  <UserPlus size={15} /> Recruit {selectedCand.customName} (Lv.{selectedCand.level})
                  <span className="ck-mini-cost">
                    {Object.entries(selectedCand.cost).map(([k, v]) => {
                      if (!v) return null;
                      const rk = k as ResourceKey;
                      const miss = state.resources[rk] < v;
                      return (
                        <span
                          key={k}
                          className={miss ? 'missing-val' : ''}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                        >
                          <img src={RES_ICON[rk]} alt={k} />
                          {v}
                        </span>
                      );
                    })}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="hero-skill-crest">
                <div className="hero-skill-icon" style={{ borderColor: skillMeta.color }}>
                  <img src={skillMeta.icon} alt={activeDef.ultimateName} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ color: '#f5cb5c', fontSize: 13 }}>
                      {activeDef.ultimateName}
                    </strong>
                    <span className="hero-skill-tag" style={{ color: skillMeta.color }}>
                      {skillMeta.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#bfa989', marginTop: 2 }}>
                    {activeDef.ultimateDesc}
                  </div>
                </div>
              </div>

              {(isSelectedBusy || selectedCdMs > 0) && (
                <div
                  style={{
                    fontSize: 11,
                    color: '#f5cb5c',
                    padding: '4px 8px',
                    background: 'rgba(245,203,92,0.1)',
                  }}
                >
                  {isSelectedBusy
                    ? 'On Expedition — gear locked until return.'
                    : `Resting after battle (${fmtCd(selectedCdMs)})`}
                </div>
              )}

              <div className="hero-gear-grid">
                {(
                  [
                    ['weapon', 'Weapon', Swords, '/assets/icons/bp_shortsword.png'],
                    ['shield', 'Shield', Shield, '/assets/icons/bp_shield.png'],
                    ['tool', 'Tool', Wrench, '/assets/icons/bp_plowshare.png'],
                  ] as [GearSlot, string, typeof Swords, string][]
                ).map(([slot, label, Icon, ghostIcon]) => {
                  const eq = selectedOwned.equipment[slot];
                  return (
                    <div
                      key={slot}
                      className="hero-gear-slot"
                      style={{ borderColor: eq ? QUALITY_COLORS[eq.quality] : undefined }}
                    >
                      <div className="hero-gear-slot-head">
                        <Icon size={11} /> {label}
                      </div>
                      <div className="hero-gear-visual">
                        <img
                          src={eq ? GEAR_ICON[eq.blueprintId] ?? ghostIcon : ghostIcon}
                          alt={label}
                          style={{
                            width: 44,
                            height: 44,
                            objectFit: 'contain',
                            opacity: eq ? 1 : 0.2,
                            filter: eq ? 'none' : 'grayscale(1)',
                          }}
                        />
                      </div>
                      {eq ? (
                        <>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: QUALITY_COLORS[eq.quality],
                              textAlign: 'center',
                            }}
                          >
                            {eq.name}
                          </div>
                          <div style={{ fontSize: 10, color: '#d5c19e', textAlign: 'center' }}>
                            +{eq.power} PWR · {eq.quality}
                          </div>
                          <button
                            className="parchment-btn"
                            style={{ fontSize: 10, padding: '2px 6px', marginTop: 2 }}
                            disabled={isSelectedBusy}
                            onClick={() => onUnequipItem(selectedOwned.id, slot)}
                          >
                            Unequip
                          </button>
                        </>
                      ) : (
                        <div style={{ fontSize: 10, color: '#7d6b52', textAlign: 'center' }}>
                          Empty
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {(() => {
                const compatibleInventory = (state.inventory ?? []).filter(
                  (item) =>
                    !item.allowedRoles ||
                    item.allowedRoles.length === 0 ||
                    item.allowedRoles.includes(activeDef.role),
                );
                return (
                  <>
                    <div className="forge-section-label">
                      {activeDef.role} Armory ({compatibleInventory.length})
                    </div>
                    {compatibleInventory.length === 0 ? (
                      <div style={{ fontSize: 11, color: '#a8967a' }}>
                        No {activeDef.role}-compatible gear in Armory — forge {activeDef.role} gear
                        in the Master&apos;s Forge.
                      </div>
                    ) : (
                      <div className="armory-visual-grid">
                        {compatibleInventory.map((item) => (
                          <div
                            key={item.id}
                            className="armory-visual-card"
                            style={{ borderColor: QUALITY_COLORS[item.quality] }}
                          >
                            <img
                              src={GEAR_ICON[item.blueprintId] ?? '/assets/icons/ui_forge.png'}
                              alt={item.name}
                              style={{ width: 34, height: 34, objectFit: 'contain' }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: QUALITY_COLORS[item.quality],
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {item.name}
                              </div>
                              <div style={{ fontSize: 10, color: '#c9b694' }}>
                                +{item.power} PWR
                              </div>
                            </div>
                            <button
                              className="parchment-btn gold"
                              style={{ padding: '3px 8px', fontSize: 10 }}
                              disabled={isSelectedBusy}
                              title="Equip Item"
                              onClick={() => {
                                sfx.playCoin();
                                onEquipItem(selectedOwned.id, item.id);
                              }}
                            >
                              Equip
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
