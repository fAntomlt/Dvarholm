import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpCircle,
  Clock,
  Flame,
  Hammer,
  Heart,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { sfx } from '../audio/sfx';
import {
  createEmptyArmyState,
  getArmyStatsSummary,
  getArmyUpkeepPerHour,
  getBarracksCapPerClass,
  getClassHealthyCount,
  getClassQueuedCount,
  getClassUsedSpots,
  getClassWoundedCount,
  getInfirmaryHealRatePerHour,
  getInfirmaryLevel,
  getTotalWoundedSoldiers,
  getTrainingGroundsLevel,
} from '../engine/army';
import { SOLDIER_CLASSES, SOLDIER_CLASS_ORDER } from '../engine/catalog';
import { canAfford } from '../engine/simulation';
import type { RealmState, ResourceBag, ResourceKey, SoldierClass } from '../engine/types';

interface ArmyModalProps {
  state: RealmState;
  now: number;
  onRecruit: (soldierClass: SoldierClass, tier: number, count: number) => void;
  onStartResearch: (soldierClass: SoldierClass) => void;
  onHoldAttraction: () => void;
  onTreatWounded: () => void;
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
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Visual-First Royal Barracks, 6-Class × 5-Tier Army, Training Grounds & Field Infirmary
 */
export function ArmyModal({
  state,
  now,
  onRecruit,
  onStartResearch,
  onHoldAttraction,
  onTreatWounded,
  onClose,
}: ArmyModalProps) {
  const [tab, setTab] = useState<'recruit' | 'training' | 'infirmary'>('recruit');
  const [selectedTiers, setSelectedTiers] = useState<Record<SoldierClass, number>>({
    footmen: 1,
    pikemen: 1,
    archers: 1,
    crossbowmen: 1,
    cavalry: 1,
    siege: 1,
  });
  const [batchQty, setBatchQty] = useState<1 | 5 | 10>(5);

  const army = state.army ?? createEmptyArmyState();
  const capPerClass = getBarracksCapPerClass(state.buildings);
  const tgLv = getTrainingGroundsLevel(state.buildings);
  const infLv = getInfirmaryLevel(state.buildings);
  const healRateHr = getInfirmaryHealRatePerHour(state.buildings);
  const summary = getArmyStatsSummary(army.garrison, army.morale, army.wounded);
  const upkeep = getArmyUpkeepPerHour(army);
  const totalWounded = getTotalWoundedSoldiers(army);
  const attractionCdMs = Math.max(0, army.lastAttractionAt + 15 * 60_000 - now);
  const hasSalve = (state.artisanal?.salve ?? 0) > 0;
  const totalQueueCount = army.recruitQueue.length + (army.tierResearch ? 1 : 0);

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window army-modal-shell"
        style={{ width: 'min(980px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Compact Visual Army Crest + Fixed-Height Scrollable Barracks Queue */}
        <div className="ck-stage-portrait army-left-col">
          <div className="world-def-box">
            <div className="world-def-total">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Swords size={15} color="#f5cb5c" /> Power
              </span>
              <strong style={{ color: '#f5cb5c', fontSize: 18 }}>{summary.effectivePower}</strong>
            </div>
            <div className="army-stat-icons">
              <span title="Ready Soldiers">
                <Users size={12} color="#9de892" />
                <strong>{summary.totalHealthy}</strong>
                <small>Troops</small>
              </span>
              <span title="Total Attack">
                <Swords size={12} color="#f0a875" />
                <strong>{summary.attack}</strong>
                <small>Attack</small>
              </span>
              <span title="Total Defense">
                <Shield size={12} color="#8ebce0" />
                <strong>{summary.defense}</strong>
                <small>Defense</small>
              </span>
              <span title="Total Siege Power (breaks walls)">
                <Hammer size={12} color="#c9a6e8" />
                <strong>{summary.siegePower}</strong>
                <small>Siege</small>
              </span>
            </div>
          </div>

          <div className="empire-companion-card">
            <div className="meter-label" style={{ fontSize: 10.5 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#ffe5a3' }}>
                <Flame size={11} color="#f5cb5c" /> Morale
              </span>
              <strong style={{ color: '#9de892' }}>{Math.round(army.morale)}%</strong>
            </div>
            <div className="queue-bar" style={{ height: 5, marginBottom: 7 }}>
              <div
                className="queue-bar-fill"
                style={{
                  width: `${Math.min(100, army.morale)}%`,
                  background: army.morale >= 75 ? '#6fd17d' : '#d49b4b',
                }}
              />
            </div>
            <div className="army-compact-kv">
              <span>Cap / Class</span>
              <strong style={{ color: capPerClass > 0 ? '#ffe5a3' : '#ff8a80' }}>
                {capPerClass > 0 ? capPerClass : 'No Barracks'}
              </strong>
            </div>
            <div className="army-compact-kv">
              <span>Upkeep / hr</span>
              <span>
                <img src={RES_ICON.food} alt="" className="army-tiny-ico" /> {upkeep.food.toFixed(1)}{' '}
                <img src={RES_ICON.gold} alt="" className="army-tiny-ico" /> {upkeep.gold.toFixed(1)}
              </span>
            </div>
          </div>

          {/* Fixed-Height Scrollable Barracks Queue (never expands modal!) */}
          <div className="empire-companion-card army-queue-box">
            <div className="forge-section-label" style={{ fontSize: 10.5, marginBottom: 6 }}>
              <Clock size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
              Barracks Queue ({totalQueueCount})
            </div>
            <div className="army-queue-scroll">
              {army.tierResearch && (
                <div className="army-q-row research">
                  <img
                    src={SOLDIER_CLASSES[army.tierResearch.soldierClass].icon}
                    alt=""
                    className="army-q-ico"
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="army-q-top">
                      <span>T{army.tierResearch.targetTier} Upgrade</span>
                      <span style={{ color: '#7cd4ff' }}>{fmtTime(army.tierResearch.endsAt - now)}</span>
                    </div>
                    <div className="queue-bar" style={{ height: 4 }}>
                      <div
                        className="queue-bar-fill"
                        style={{
                          width: `${Math.min(100, ((now - army.tierResearch.startedAt) / Math.max(1, army.tierResearch.endsAt - army.tierResearch.startedAt)) * 100)}%`,
                          background: '#7cd4ff',
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}
              {army.recruitQueue.map((j) => {
                const clsDef = SOLDIER_CLASSES[j.soldierClass];
                const pct = Math.min(100, ((now - j.startedAt) / Math.max(1, j.endsAt - j.startedAt)) * 100);
                return (
                  <div key={j.id} className="army-q-row">
                    <img src={clsDef.icon} alt="" className="army-q-ico" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="army-q-top">
                        <span>×{j.count} T{j.tier} {clsDef.name}</span>
                        <span style={{ color: '#9de892' }}>{fmtTime(j.endsAt - now)}</span>
                      </div>
                      <div className="queue-bar" style={{ height: 4 }}>
                        <div className="queue-bar-fill" style={{ width: `${pct}%`, background: '#6fd17d' }} />
                      </div>
                    </div>
                  </div>
                );
              })}
              {totalQueueCount === 0 && (
                <div style={{ fontSize: 11, color: '#7f6e58', textAlign: 'center', padding: '18px 0' }}>
                  Queue empty
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT STAGE: Visual-First Recruit, Training & Infirmary */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_war.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>Royal Barracks</span>
            <div className="ck-inline-tabs">
              <button
                className={`ck-mini-tab ${tab === 'recruit' ? 'active' : ''}`}
                onClick={() => setTab('recruit')}
              >
                <Shield size={12} /> Recruit
              </button>
              <button
                className={`ck-mini-tab ${tab === 'training' ? 'active' : ''}`}
                onClick={() => setTab('training')}
              >
                <ArrowUpCircle size={12} /> Training
              </button>
              <button
                className={`ck-mini-tab ${tab === 'infirmary' ? 'active' : ''}`}
                onClick={() => setTab('infirmary')}
              >
                <Heart size={12} /> Infirmary{totalWounded > 0 ? ` (${totalWounded})` : ''}
              </button>
            </div>
            <button className="close-btn" style={{ color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          {tab === 'recruit' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 11, color: capPerClass > 0 ? '#a8967a' : '#ff8a80' }}>
                  {capPerClass > 0
                    ? `Cohesion: ${summary.activeClasses}/6 Classes (${Math.round((summary.diversityMult - 1) * 100) >= 0 ? '+' : ''}${Math.round((summary.diversityMult - 1) * 100)}%)`
                    : 'Build Royal Barracks (Build → Army)'}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {([1, 5, 10] as const).map((q) => (
                    <button
                      key={q}
                      className={`ck-mini-tab ${batchQty === q ? 'active' : ''}`}
                      style={{ padding: '2px 8px' }}
                      onClick={() => setBatchQty(q)}
                    >
                      ×{q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="army-class-grid">
                {SOLDIER_CLASS_ORDER.map((cls) => {
                  const def = SOLDIER_CLASSES[cls];
                  const unlocked = army.unlockedTiers[cls] ?? 1;
                  const chosenTier = Math.min(unlocked, selectedTiers[cls] ?? 1);
                  const tierSpec = def.tiers[chosenTier - 1];
                  const used = getClassUsedSpots(army, cls);
                  const healthy = getClassHealthyCount(army, cls);
                  const queued = getClassQueuedCount(army, cls);
                  const roomLeft = Math.max(0, capPerClass - used);

                  const totalCost: Partial<ResourceBag> = {};
                  for (const [k, v] of Object.entries(tierSpec.recruitCost)) {
                    if (v !== undefined) totalCost[k as ResourceKey] = v * batchQty;
                  }
                  const canRecruit =
                    capPerClass > 0 && roomLeft >= batchQty && canAfford(state.resources, totalCost);

                  return (
                    <div key={cls} className="army-class-card" style={{ borderLeftColor: def.accent }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <img src={def.icon} alt={def.name} className="army-class-icon" />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong style={{ fontSize: 12, color: '#ffe5a3' }}>{def.name}</strong>
                            <span
                              style={{
                                fontSize: 10.5,
                                color: used >= capPerClass && capPerClass > 0 ? '#ff8a80' : '#9de892',
                                fontWeight: 700,
                              }}
                            >
                              {healthy}{queued > 0 ? `+${queued}` : ''}/{capPerClass}
                            </span>
                          </div>
                          <div className="army-card-micro-stats">
                            <span title="Attack"><Swords size={10} color="#f0a875" /> {tierSpec.attack}</span>
                            <span title="Defense"><Shield size={10} color="#8ebce0" /> {tierSpec.defense}</span>
                            {cls === 'siege' && (
                              <span title="Siege"><Hammer size={10} color="#c9a6e8" /> {tierSpec.siegePower}</span>
                            )}
                            <span className="army-counter-icons" title={`Strong vs ${def.counters.map((c) => SOLDIER_CLASSES[c].name).join(', ')}`}>
                              <ArrowRight size={9} />
                              {def.counters.map((c) => (
                                <img key={c} src={SOLDIER_CLASSES[c].icon} alt={c} />
                              ))}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="army-tier-row">
                        {[1, 2, 3, 4, 5].map((t) => {
                          const isUnlocked = t <= unlocked;
                          const ownedAtTier = army.garrison[cls][t - 1];
                          return (
                            <button
                              key={t}
                              className={`army-tier-btn ${chosenTier === t ? 'active' : ''}`}
                              disabled={!isUnlocked}
                              onClick={() => setSelectedTiers((prev) => ({ ...prev, [cls]: t }))}
                              title={isUnlocked ? `T${t} ${def.tiers[t - 1].name}` : `Unlock T${t} in Training`}
                            >
                              T{t}
                              {ownedAtTier > 0 && <small>{ownedAtTier}</small>}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        className="parchment-btn gold"
                        style={{ width: '100%', fontSize: 10.5, padding: '4px 8px', justifyContent: 'space-between' }}
                        disabled={!canRecruit}
                        onClick={() => {
                          sfx.playAnvilStrike(1, false);
                          onRecruit(cls, chosenTier, batchQty);
                        }}
                      >
                        <span>×{batchQty} T{chosenTier}</span>
                        <span className="ck-mini-cost">
                          {Object.entries(totalCost).map(([k, v]) => {
                            const rk = k as ResourceKey;
                            return (
                              <span
                                key={k}
                                className={state.resources[rk] < (v ?? 0) ? 'missing-val' : ''}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 2, marginLeft: 4 }}
                              >
                                <img src={RES_ICON[rk]} alt="" />
                                {v}
                              </span>
                            );
                          })}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'training' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {/* Visual Training Yard Banner */}
              <div className="army-visual-banner training">
                <img src="/assets/sprites/forge.png" alt="Training Grounds" className="army-banner-sprite" />
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 13, color: '#ffe5a3' }}>
                    Training Grounds {tgLv > 0 ? `Lv.${tgLv}` : '(Not Built)'}
                  </strong>
                  <div style={{ fontSize: 10.5, color: '#9de892', marginTop: 2 }}>
                    <Flame size={11} style={{ verticalAlign: -1 }} /> Garrison Games (+18% Morale)
                  </div>
                </div>
                <button
                  className="parchment-btn gold"
                  style={{ fontSize: 11, padding: '6px 10px' }}
                  disabled={
                    tgLv <= 0 ||
                    attractionCdMs > 0 ||
                    state.resources.food < 25 ||
                    state.resources.gold < 20
                  }
                  onClick={() => {
                    sfx.playFanfare();
                    onHoldAttraction();
                  }}
                >
                  {attractionCdMs > 0 ? (
                    fmtTime(attractionCdMs)
                  ) : (
                    <>
                      Host Games
                      <span className="ck-mini-cost" style={{ marginLeft: 4 }}>
                        <span className={state.resources.food < 25 ? 'missing-val' : ''}>
                          <img src={RES_ICON.food} alt="" />25
                        </span>
                        <span className={state.resources.gold < 20 ? 'missing-val' : ''} style={{ marginLeft: 3 }}>
                          <img src={RES_ICON.gold} alt="" />20
                        </span>
                      </span>
                    </>
                  )}
                </button>
              </div>

              <div className="army-class-grid">
                {SOLDIER_CLASS_ORDER.map((cls) => {
                  const def = SOLDIER_CLASSES[cls];
                  const curTier = army.unlockedTiers[cls] ?? 1;
                  const nextTier = curTier + 1;
                  const cost = curTier < 5 ? def.researchCosts[curTier - 1] : null;
                  const isResearchingThis = army.tierResearch?.soldierClass === cls;
                  const needsTg = tgLv < nextTier;
                  const curSpec = def.tiers[curTier - 1];
                  const nextSpec = curTier < 5 ? def.tiers[nextTier - 1] : null;
                  return (
                    <div key={cls} className="army-class-card" style={{ borderLeftColor: def.accent }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <img src={def.icon} alt={def.name} className="army-class-icon" />
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <strong style={{ fontSize: 12, color: '#ffe5a3' }}>{def.name}</strong>
                            <span style={{ fontSize: 10.5, color: '#f5cb5c', fontWeight: 700 }}>
                              T{curTier} / 5
                            </span>
                          </div>
                          {nextSpec && (
                            <div className="army-card-micro-stats">
                              <span><Swords size={10} color="#9de892" /> +{nextSpec.attack - curSpec.attack}</span>
                              <span><Shield size={10} color="#8ebce0" /> +{nextSpec.defense - curSpec.defense}</span>
                              {cls === 'siege' && (
                                <span><Hammer size={10} color="#c9a6e8" /> +{nextSpec.siegePower - curSpec.siegePower}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      {curTier >= 5 ? (
                        <div style={{ fontSize: 10.5, color: '#9de892', fontWeight: 700 }}>MAX</div>
                      ) : isResearchingThis && army.tierResearch ? (
                        <div style={{ fontSize: 10.5, color: '#7cd4ff', fontWeight: 700 }}>
                          T{nextTier} · {fmtTime(army.tierResearch.endsAt - now)}
                        </div>
                      ) : needsTg ? (
                        <div
                          style={{
                            fontSize: 10,
                            color: '#ff8a80',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <img
                            src="/assets/sprites/forge.png"
                            alt=""
                            style={{ width: 16, height: 16, objectFit: 'contain' }}
                          />
                          <span>Upgrade Training Grounds to Lv.{nextTier}</span>
                        </div>
                      ) : cost ? (
                        <button
                          className="parchment-btn gold"
                          style={{ width: '100%', fontSize: 10.5, padding: '4px 8px', justifyContent: 'space-between' }}
                          disabled={Boolean(army.tierResearch) || !canAfford(state.resources, cost)}
                          onClick={() => {
                            sfx.playCoin();
                            onStartResearch(cls);
                          }}
                        >
                          <span>T{nextTier}</span>
                          <span className="ck-mini-cost">
                            {Object.entries(cost).map(([k, v]) => {
                              const rk = k as ResourceKey;
                              return (
                                <span
                                  key={k}
                                  className={state.resources[rk] < (v ?? 0) ? 'missing-val' : ''}
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 2, marginLeft: 4 }}
                                >
                                  <img src={RES_ICON[rk]} alt="" />
                                  {v}
                                </span>
                              );
                            })}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'infirmary' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="army-visual-banner infirmary">
                <img src="/assets/sprites/farmhouse.png" alt="Field Infirmary" className="army-banner-sprite" />
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 13, color: '#ffe5a3' }}>
                    Field Infirmary {infLv > 0 ? `Lv.${infLv}` : '(Not Built)'}
                  </strong>
                  <div style={{ fontSize: 11, color: '#7fe88f', marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Heart size={12} className={totalWounded > 0 ? 'army-heal-pulse' : ''} />
                    {infLv > 0 ? `+${healRateHr} healed / hr` : 'Build in Build → Army'}
                  </div>
                </div>
                <button
                  className="parchment-btn gold"
                  style={{ fontSize: 11, padding: '6px 12px' }}
                  disabled={
                    infLv <= 0 ||
                    totalWounded <= 0 ||
                    (!hasSalve && state.resources.herbs < 10)
                  }
                  onClick={() => {
                    sfx.playFanfare();
                    onTreatWounded();
                  }}
                >
                  Treat
                  <span className="ck-mini-cost" style={{ marginLeft: 5 }}>
                    {hasSalve ? (
                      <>
                        <img src="/assets/icons/rec_salve.png" alt="Salve" /> 1
                      </>
                    ) : (
                      <span className={state.resources.herbs < 10 ? 'missing-val' : ''}>
                        <img src={RES_ICON.herbs} alt="Herbs" /> 10
                      </span>
                    )}
                  </span>
                </button>
              </div>

              <div className="army-class-grid">
                {SOLDIER_CLASS_ORDER.map((cls) => {
                  const def = SOLDIER_CLASSES[cls];
                  const healthy = getClassHealthyCount(army, cls);
                  const wCount = getClassWoundedCount(army, cls);
                  return (
                    <div key={cls} className="army-class-card" style={{ borderLeftColor: def.accent }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <img src={def.icon} alt={def.name} className="army-class-icon" />
                        <div style={{ flex: 1 }}>
                          <strong style={{ fontSize: 12, color: '#ffe5a3' }}>{def.name}</strong>
                          <div className="army-card-micro-stats">
                            <span style={{ color: '#9de892' }}><Shield size={10} /> {healthy}</span>
                            <span style={{ color: wCount > 0 ? '#ff8a80' : '#7f6e58' }}>
                              <Heart size={10} /> {wCount}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
