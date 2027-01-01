import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Castle,
  Clock,
  Compass,
  Crown,
  Eye,
  Flame,
  Hammer,
  Minus,
  Plus,
  RotateCcw,
  ScrollText,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  createEmptyArmyState,
  getArmyStatsSummary,
  getTotalHealthySoldiers,
} from '../engine/army';
import { SOLDIER_CLASSES, SOLDIER_CLASS_ORDER } from '../engine/catalog';
import {
  ATLAS_VIEWBOX_H,
  ATLAS_VIEWBOX_W,
  estimateBattleWinChance,
  getCombinedOwnedGarrison,
  getEffectiveWarDurationMs,
  getScoutMissionDurations,
  getScoutMissionPhase,
  getTerritoryDisplayData,
  isTerritoryAttackable,
} from '../engine/conquest';
import { WarChronicleView } from './WarChronicleView';
import { getPopulationCap } from '../engine/simulation';
import type {
  ConquestWarReport,
  RealmState,
  SoldierClass,
  TierCounts,
} from '../engine/types';

const CITY_BANNER_BACKGROUNDS: string[] = [
  '/assets/map/valley_summer.jpg',
  '/assets/map/valley_spring.jpg',
  '/assets/map/valley_autumn.jpg',
  '/assets/map/valley_winter.jpg',
  '/assets/wilds/forest_glade.jpg',
  '/assets/wilds/river_pier.jpg',
  '/assets/world/biome_crags.jpg',
  '/assets/world/biome_ruins.jpg',
  '/assets/world/expedition_march.jpg',
  '/assets/world/war_battlefield.jpg',
  '/assets/forge/forge_bg.jpg',
];

function pickCityBannerBg(territoryId: string): string {
  let h = 0;
  for (let i = 0; i < territoryId.length; i++) {
    h = (h * 31 + territoryId.charCodeAt(i)) >>> 0;
  }
  return CITY_BANNER_BACKGROUNDS[h % CITY_BANNER_BACKGROUNDS.length];
}

interface ConquestModalProps {
  state: RealmState;
  now: number;
  onSendScout: (targetTerritoryId: string) => void;
  onLaunchWar: (targetTerritoryId: string, sentSoldiers: Record<SoldierClass, TierCounts>) => void;
  onOpenRuins: (territoryId: string) => void;
  onOpenBigWar: () => void;
  onSwitchCity: (territoryId: string) => void;
  onWatchBattle: (territoryId: string, isAttacking: boolean) => void;
  onClose: () => void;
}

function fmtHours(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function sumTiers(arr?: TierCounts): number {
  if (!arr) return 0;
  return arr.reduce((s, n) => s + n, 0);
}

function createEmptySelection(): Record<SoldierClass, TierCounts> {
  return createEmptyArmyState().garrison;
}

function computeCounterPct(
  atk: Record<SoldierClass, TierCounts>,
  def: Record<SoldierClass, TierCounts>,
): number {
  const totalAtk = Math.max(1, SOLDIER_CLASS_ORDER.reduce((s, c) => s + sumTiers(atk[c]), 0));
  const totalDef = Math.max(1, SOLDIER_CLASS_ORDER.reduce((s, c) => s + sumTiers(def[c]), 0));
  let atkC = 0;
  let defC = 0;
  for (const cls of SOLDIER_CLASS_ORDER) {
    const aCnt = sumTiers(atk[cls]);
    const dCnt = sumTiers(def[cls]);
    if (aCnt > 0) {
      let countered = 0;
      for (const tc of SOLDIER_CLASSES[cls].counters) countered += sumTiers(def[tc]);
      atkC += (aCnt / totalAtk) * (countered / totalDef) * 0.45;
    }
    if (dCnt > 0) {
      let countered = 0;
      for (const tc of SOLDIER_CLASSES[cls].counters) countered += sumTiers(atk[tc]);
      defC += (dCnt / totalDef) * (countered / totalAtk) * 0.45;
    }
  }
  return Math.round((atkC - defC) * 100);
}

/**
 * Full-Bleed Inland Realm Conquest Map (15 exact Voronoi provinces, zero oceans, zero unruled gaps).
 * - Unscouted territories reveal NO stats until scouting finishes.
 * - Unconnected enemy territories are cleanly greyed out based on exact shared borders.
 * - Scouting & marching use animated caravan wagons along clean route lines.
 * - Attack Composer unlocks only for adjacent, scouted territories, with smart class + tier controls.
 */
export function ConquestModal({
  state,
  now,
  onSendScout,
  onLaunchWar,
  onOpenRuins,
  onOpenBigWar,
  onSwitchCity,
  onWatchBattle,
  onClose,
}: ConquestModalProps) {
  const conquest = state.conquest;
  const [selectedId, setSelectedId] = useState<string>(
    conquest?.activeCityId ?? conquest?.homeTerritoryId ?? 't7',
  );
  const [rightTab, setRightTab] = useState<'map' | 'attack' | 'reports'>('map');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [customForce, setCustomForce] = useState<Record<SoldierClass, TierCounts>>(
    () => createEmptySelection(),
  );
  // Active selected tier per class in Assault Composer (default to highest owned tier when choosing)
  const [activeTierByClass, setActiveTierByClass] = useState<Record<SoldierClass, number>>({
    footmen: 0,
    pikemen: 0,
    archers: 0,
    crossbowmen: 0,
    cavalry: 0,
    siege: 0,
  });

  // Strict viewport-clamped Pan & Zoom
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const hydratedTerritories = useMemo(() => {
    if (!conquest) return [];
    return conquest.territories.map((t) => ({
      ...t,
      display: getTerritoryDisplayData(t),
    }));
  }, [conquest]);

  if (!conquest) return null;

  const selectedTerr =
    hydratedTerritories.find((t) => t.id === selectedId) ?? hydratedTerritories[0];
  const attackable = isTerritoryAttackable(conquest, selectedTerr.id);
  const activeArmy = state.army ?? createEmptyArmyState();
  // Combined healthy garrison across ALL owned cities (silent multi-city pool!)
  const combinedGarrison = useMemo(
    () => (conquest ? getCombinedOwnedGarrison(conquest) : createEmptyArmyState().garrison),
    [conquest],
  );
  const activeCity = conquest.cities[conquest.activeCityId];
  const ownedCities = Object.values(conquest.cities);
  const activeWar = conquest.activeConquestWar;
  const activeScout = conquest.activeScoutMission ?? null;
  const bigWar = conquest.activeBigWar;
  const warMarchEnd = activeWar?.marchEndsAt ?? activeWar?.startedAt ?? 0;
  const warIsMarching = Boolean(activeWar && now < warMarchEnd);
  const warIsFighting = Boolean(activeWar && now >= warMarchEnd);

  const clampPan = (nx: number, ny: number, z: number): { x: number; y: number } => {
    const vp = viewportRef.current;
    const w = vp?.clientWidth ?? 800;
    const h = vp?.clientHeight ?? 365;
    const maxX = Math.max(0, (w * z - w) / 2);
    const maxY = Math.max(0, (h * z - h) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  const applyFractionPreset = (frac: number) => {
    const out = createEmptySelection();
    for (const cls of SOLDIER_CLASS_ORDER) {
      for (let t = 0; t < 5; t++) {
        out[cls][t] = Math.floor((combinedGarrison[cls][t] ?? 0) * frac);
      }
    }
    setCustomForce(out);
  };

  const setUnitCount = (cls: SoldierClass, tierIdx: number, val: number) => {
    const maxAvail = combinedGarrison[cls][tierIdx] ?? 0;
    const clamped = Math.max(0, Math.min(maxAvail, Math.floor(val || 0)));
    setCustomForce((prev) => {
      const next = { ...prev };
      const arr = [...prev[cls]] as TierCounts;
      arr[tierIdx] = clamped;
      next[cls] = arr;
      return next;
    });
  };

  const effectiveForce = createEmptySelection();
  for (const cls of SOLDIER_CLASS_ORDER) {
    for (let t = 0; t < 5; t++) {
      effectiveForce[cls][t] = Math.min(
        customForce[cls][t] ?? 0,
        combinedGarrison[cls][t] ?? 0,
      );
    }
  }
  const plannedSummary = getArmyStatsSummary(effectiveForce, activeArmy.morale);
  const enemySummary = getArmyStatsSummary(selectedTerr.enemyGarrison, 80);
  const isScouted = selectedTerr.display.scouted;
  const breachPct = Math.min(100, Math.round((plannedSummary.siegePower / Math.max(1, selectedTerr.fortification)) * 100));
  const counterPct = isScouted ? computeCounterPct(effectiveForce, selectedTerr.enemyGarrison) : 0;
  const winChance = isScouted
    ? estimateBattleWinChance(
        plannedSummary.effectivePower * (1 + counterPct / 100),
        enemySummary.effectivePower * (1 + ((100 - breachPct) / 100) * 0.45),
      )
    : null;

  // Live Scout Caravan Position along route aimed at target province dot
  const scoutOverlay = (() => {
    if (!activeScout) return null;
    const fromT = hydratedTerritories.find((t) => t.id === activeScout.fromCityId);
    const toT = hydratedTerritories.find((t) => t.id === activeScout.targetTerritoryId);
    if (!fromT || !toT) return null;
    const phase = getScoutMissionPhase(activeScout, now);
    let x = toT.display.labelX;
    let y = toT.display.labelY;
    if (phase === 'outbound') {
      const p = Math.max(0, Math.min(1, (now - activeScout.startedAt) / Math.max(1, activeScout.arriveAt - activeScout.startedAt)));
      x = fromT.display.labelX + (toT.display.labelX - fromT.display.labelX) * p;
      y = fromT.display.labelY + (toT.display.labelY - fromT.display.labelY) * p;
    } else if (phase === 'returning') {
      const p = Math.max(0, Math.min(1, (now - activeScout.surveyEndsAt) / Math.max(1, activeScout.returnsAt - activeScout.surveyEndsAt)));
      x = toT.display.labelX + (fromT.display.labelX - toT.display.labelX) * p;
      y = toT.display.labelY + (fromT.display.labelY - toT.display.labelY) * p;
    }
    return { fromT, toT, phase, x, y };
  })();

  // Live Conquest War Route Line aimed cleanly at bottom of war badge (NO extra red dot!)
  const warOverlay = (() => {
    if (!activeWar) return null;
    const fromT = hydratedTerritories.find((t) => t.id === activeWar.fromCityId);
    const toT = hydratedTerritories.find((t) => t.id === activeWar.targetTerritoryId);
    if (!fromT || !toT) return null;
    const targetX = toT.display.labelX;
    const targetY = toT.display.labelY + 4; // touches bottom of war marker cleanly
    let x = targetX;
    let y = targetY;
    if (warIsMarching) {
      const p = Math.max(0, Math.min(1, (now - activeWar.startedAt) / Math.max(1, warMarchEnd - activeWar.startedAt)));
      x = fromT.display.labelX + (targetX - fromT.display.labelX) * p;
      y = fromT.display.labelY + (targetY - fromT.display.labelY) * p;
    }
    return { fromT, toT, targetX, targetY, x, y };
  })();

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) dragRef.current.moved = true;
    setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const applyZoom = (nextZoom: number) => {
    const clampedZ = Math.max(1.0, Math.min(2.6, Math.round(nextZoom * 100) / 100));
    setZoom(clampedZ);
    setPan((prev) => clampPan(prev.x, prev.y, clampedZ));
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    applyZoom(zoom * (e.deltaY < 0 ? 1.14 : 0.88));
  };

  const scoutDurs = getScoutMissionDurations(conquest, conquest.activeCityId, selectedTerr.id);
  const selectedReport: ConquestWarReport | null =
    conquest.warReports.find((r) => r.id === selectedReportId) ?? conquest.warReports[0] ?? null;

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className={`ck-split-window conquest-modal-shell ${rightTab !== 'map' ? 'full-width-reports' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT SIDEBAR: Active Operations & Your Cities List (ONLY shown on Map tab — zero empty sidebars!) */}
        {rightTab === 'map' && (
        <div className="ck-stage-portrait conquest-left-rail">
          {bigWar && (
            <div
              className="conquest-alert-card danger clickable"
              onClick={() => onOpenBigWar()}
            >
              <div className="conquest-alert-title">
                <AlertTriangle size={14} color="#ff8a7a" />
                {bigWar.phase === 'warning' ? 'INCOMING SIEGE' : 'UNDER SIEGE'}
              </div>
              <div className="conquest-alert-body">
                {bigWar.attackerName} vs <strong>{conquest.cities[bigWar.targetCityId]?.name}</strong>
              </div>
              <div className="conquest-alert-timer">
                <Clock size={11} />
                {bigWar.phase === 'warning'
                  ? `Impact ${fmtHours(bigWar.warningEndsAt - now)}`
                  : `Battle ends ${fmtHours(bigWar.battleEndsAt - now)}`}
              </div>
              {bigWar.phase === 'fighting' && (
                <button
                  className="parchment-btn danger-btn conquest-watch-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onWatchBattle(bigWar.targetCityId, false);
                  }}
                >
                  <Swords size={12} /> Watch Defense
                </button>
              )}
            </div>
          )}

          {scoutOverlay && activeScout && (
            <div
              className="conquest-alert-card scout clickable"
              onClick={() => setSelectedId(activeScout.targetTerritoryId)}
            >
              <div className="conquest-alert-title">
                <Eye size={13} color="#7bd0ff" />
                Scout Mission
                <span className="conquest-alert-status-text">
                  {scoutOverlay.phase === 'outbound'
                    ? 'En Route'
                    : scoutOverlay.phase === 'scouting'
                      ? 'Surveying'
                      : 'Returning'}
                </span>
              </div>
              <div className="conquest-alert-body">{scoutOverlay.toT.name}</div>
              <div className="conquest-alert-timer">
                <Clock size={11} /> Return in {fmtHours(activeScout.returnsAt - now)}
              </div>
              <div className="queue-bar" style={{ height: 5, marginTop: 4 }}>
                <div
                  className="queue-bar-fill"
                  style={{
                    width: `${Math.min(100, ((now - activeScout.startedAt) / Math.max(1, activeScout.returnsAt - activeScout.startedAt)) * 100)}%`,
                    background: '#5aaee6',
                  }}
                />
              </div>
            </div>
          )}

          {warOverlay && activeWar && (
            <div
              className="conquest-alert-card war clickable"
              onClick={() => setSelectedId(activeWar.targetTerritoryId)}
            >
              <div className="conquest-alert-title">
                <Swords size={13} color="#ff9d6b" />
                {warIsMarching ? 'Army Marching' : 'Siege Underway'}
              </div>
              <div className="conquest-alert-body">
                {warOverlay.fromT.name} to <strong>{warOverlay.toT.name}</strong>
              </div>
              <div className="conquest-alert-timer">
                <Clock size={11} />{' '}
                {warIsMarching
                  ? `Arrives in ${fmtHours(warMarchEnd - now)}`
                  : `${fmtHours(activeWar.endsAt - now)} left`}
              </div>
              <div className="queue-bar" style={{ height: 5, marginTop: 4 }}>
                <div
                  className="queue-bar-fill"
                  style={{
                    width: `${Math.min(100, ((now - activeWar.startedAt) / Math.max(1, activeWar.endsAt - activeWar.startedAt)) * 100)}%`,
                    background: '#e05a4d',
                  }}
                />
              </div>
              {warIsFighting && (
                <button
                  className="parchment-btn gold conquest-watch-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onWatchBattle(activeWar.targetTerritoryId, true);
                  }}
                >
                  <Eye size={12} /> Watch Live Siege
                </button>
              )}
            </div>
          )}

          {rightTab === 'map' && (
            <div className="conquest-cities-box">
              <div className="forge-section-label" style={{ fontSize: 10.5, marginBottom: 6 }}>
                Your Cities
              </div>
              <div className="conquest-cities-list">
                {ownedCities.map((city) => {
                  const isCur = city.territoryId === selectedTerr.id;
                  const soldiers = getTotalHealthySoldiers(city.army);
                  const armyPwr = getArmyStatsSummary(city.army.garrison, city.army.morale).effectivePower;
                  const dmgCount = city.buildings.filter((b) => b.damaged).length;
                  const popCap = getPopulationCap(city.buildings);
                  return (
                    <button
                      key={city.territoryId}
                      className={`conquest-city-card modern ${isCur ? 'active' : ''}`}
                      onClick={() => setSelectedId(city.territoryId)}
                    >
                      <div className="conquest-city-banner">
                        <img src={pickCityBannerBg(city.territoryId)} alt="" className="conquest-city-banner-bg" />
                        <div className="conquest-city-banner-scrim">
                          <strong>{city.name}</strong>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            {city.territoryId === conquest.homeTerritoryId && (
                              <span title="Capital City" style={{ display: 'inline-flex' }}>
                                <Crown size={14} color="#f5cb5c" />
                              </span>
                            )}
                            {dmgCount > 0 && (
                              <span className="conquest-city-dmg-badge">
                                <Flame size={11} /> {dmgCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="conquest-city-tiles">
                        <div className="conquest-city-tile">
                          <Users size={12} color="#9de892" />
                          <b>{city.population}/{popCap}</b>
                          <span>Population</span>
                        </div>
                        <div className="conquest-city-tile">
                          <Shield size={12} color="#8ebce0" />
                          <b>{soldiers}</b>
                          <span>Troops</span>
                        </div>
                        <div className="conquest-city-tile">
                          <Swords size={12} color="#f5cb5c" />
                          <b>{armyPwr}</b>
                          <span>Power</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        )}

        {/* RIGHT STAGE: Clean Header (Atlas & Chronicle only — NO Assault Plan tab at top!) */}
        <div className="ck-stage-options conquest-right-stage">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_codex.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 16 }}>
              {rightTab === 'attack' ? `Assault Plan — ${selectedTerr.name}` : 'Conquest'}
            </span>
            <div className="ck-inline-tabs">
              {rightTab === 'attack' ? (
                <button
                  className="ck-mini-tab active"
                  onClick={() => setRightTab('map')}
                >
                  <ArrowLeft size={12} /> Back to Map
                </button>
              ) : (
                <>
                  <button
                    className={`ck-mini-tab ${rightTab === 'map' ? 'active' : ''}`}
                    onClick={() => setRightTab('map')}
                  >
                    <Compass size={12} /> Map
                  </button>
                  <button
                    className={`ck-mini-tab ${rightTab === 'reports' ? 'active' : ''}`}
                    onClick={() => setRightTab('reports')}
                  >
                    <ScrollText size={12} /> Chronicle ({conquest.warReports.length})
                  </button>
                </>
              )}
            </div>
            <button className="close-btn" style={{ color: '#e6d3b3' }} onClick={onClose}>
              <X size={17} />
            </button>
          </div>

          {/* ================= TAB 1: FULL-BLEED INLAND PROVINCE MAP ================= */}
          {rightTab === 'map' && (
            <div className="conquest-map-pane">
              <div
                ref={viewportRef}
                className="conquest-atlas-viewport"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onWheel={handleWheel}
              >
                <div className="conquest-zoom-controls" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    className="conquest-zoom-btn"
                    title="Zoom in"
                    onClick={() => applyZoom(zoom + 0.25)}
                  >
                    <Plus size={14} />
                  </button>
                  <span className="conquest-zoom-pct">{Math.round(zoom * 100)}%</span>
                  <button
                    className="conquest-zoom-btn"
                    title="Zoom out"
                    onClick={() => applyZoom(zoom - 0.25)}
                  >
                    <Minus size={14} />
                  </button>
                  <button
                    className="conquest-zoom-btn"
                    title="Reset camera"
                    onClick={() => {
                      setZoom(1.0);
                      setPan({ x: 0, y: 0 });
                    }}
                  >
                    <RotateCcw size={13} />
                  </button>
                </div>

                <div
                  className="conquest-atlas-transform"
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  }}
                >
                  <svg
                    viewBox={`0 0 ${ATLAS_VIEWBOX_W} ${ATLAS_VIEWBOX_H}`}
                    className="conquest-atlas-svg"
                    preserveAspectRatio="xMidYMid slice"
                  >
                    <image
                      href="/assets/map/conquest_continent.jpg"
                      x={0}
                      y={0}
                      width={ATLAS_VIEWBOX_W}
                      height={ATLAS_VIEWBOX_H}
                      preserveAspectRatio="xMidYMid slice"
                    />

                    {/* Exact Voronoi Province Borders covering 100% of the map (NO unruled gaps!) */}
                    {hydratedTerritories.map((t) => {
                      const isSel = t.id === selectedTerr.id;
                      const isReachable = isTerritoryAttackable(conquest, t.id);
                      const isOurs = t.status === 'owned' || t.status === 'ruins';
                      const isUnreachableEnemy = t.status === 'enemy' && !isReachable;
                      const isUnderSiege =
                        activeWar?.targetTerritoryId === t.id || bigWar?.targetCityId === t.id;
                      const fill = isUnreachableEnemy
                        ? 'rgba(42, 38, 34, 0.2)'
                        : isOurs
                          ? 'rgba(56, 128, 56, 0.16)'
                          : isSel
                            ? 'rgba(245, 203, 92, 0.16)'
                            : 'rgba(255, 255, 255, 0.001)';

                      return (
                        <g
                          key={t.id}
                          className={`atlas-kingdom-group ${isSel ? 'selected' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (dragRef.current.moved) return;
                            setSelectedId(t.id);
                          }}
                        >
                          <polygon
                            points={t.display.polygon}
                            fill={fill}
                            className="atlas-border-poly"
                            stroke={
                              isSel
                                ? '#8f5f0c'
                                : isUnderSiege
                                  ? '#c9433a'
                                  : isOurs
                                    ? '#255228'
                                    : isUnreachableEnemy
                                      ? 'rgba(48, 42, 36, 0.65)'
                                      : '#3a2c1c'
                            }
                            strokeWidth={isSel ? 3.2 : isUnderSiege ? 2.4 : 1.5}
                            strokeLinejoin="round"
                          />
                          {isUnderSiege && (
                            <polygon
                              points={t.display.polygon}
                              fill="#ff6b61"
                              className="atlas-siege-flash"
                              pointerEvents="none"
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* Clean Modern Province Pins, Biome Landmarks & Typography */}
                    {hydratedTerritories.map((t) => {
                      const isOurs = t.status === 'owned' || t.status === 'ruins';
                      const isReachable = isTerritoryAttackable(conquest, t.id);
                      const isUnreachableEnemy = t.status === 'enemy' && !isReachable;
                      const isWar =
                        activeWar?.targetTerritoryId === t.id || bigWar?.targetCityId === t.id;
                      const isScouted = t.display.scouted && !isOurs;
                      const pinColor = isWar
                        ? '#c4372d'
                        : isOurs
                          ? '#2f7d3a'
                          : isScouted
                            ? '#2570a3'
                            : isUnreachableEnemy
                              ? '#6b655d'
                              : '#3b3024';

                      return (
                        <g
                          key={`lbl-${t.id}`}
                          transform={`translate(${t.display.labelX},${t.display.labelY})`}
                          pointerEvents="none"
                        >
                          {/* Subtle Living Biome Landmark Under Marker */}
                          <g transform="translate(0,15)" opacity={isUnreachableEnemy ? 0.45 : 0.72}>
                            {t.display.biome === 'mountains' && (
                              <path d="M-11,4 L-5,-5 L1,4 M-2,4 L4,-3 L10,4" fill="none" stroke="#4a3c2c" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
                            )}
                            {t.display.biome === 'forest' && (
                              <g fill="#425e34">
                                <circle cx={-6} cy={0} r={2.8} />
                                <circle cx={0} cy={-2} r={3.2} />
                                <circle cx={6} cy={0} r={2.6} />
                              </g>
                            )}
                            {t.display.biome === 'highlands' && (
                              <path d="M-10,2 Q-3,-5 4,2 T12,1" fill="none" stroke="#594734" strokeWidth={1.3} strokeLinecap="round" />
                            )}
                            {t.display.biome === 'marsh' && (
                              <path d="M-9,1 Q-5,-2 -1,1 T7,1" fill="none" stroke="#3f6159" strokeWidth={1.2} strokeLinecap="round" />
                            )}
                            {t.display.biome === 'plains' && (
                              <path d="M-8,2 L8,2 M-4,-1 L4,-1" stroke="#6d5a38" strokeWidth={1.1} strokeLinecap="round" />
                            )}
                          </g>

                          {/* Modern Territory Name Above Pin */}
                          <text
                            y={-15}
                            textAnchor="middle"
                            className={`atlas-kingdom-label ${isUnreachableEnemy ? 'unreachable' : ''}`}
                          >
                            {t.name}
                          </text>

                          {/* Clean Crown ("karūna") Icon Under Province Name */}
                          {isWar ? (
                            <g>
                              <rect x={-9} y={-9} width={18} height={18} rx={3} fill="#781d16" stroke="#f5cb5c" strokeWidth={1.3} />
                              <line x1={-4.5} y1={-4.5} x2={4.5} y2={4.5} stroke="#ffe8ad" strokeWidth={1.8} strokeLinecap="round" />
                              <line x1={4.5} y1={-4.5} x2={-4.5} y2={4.5} stroke="#ffe8ad" strokeWidth={1.8} strokeLinecap="round" />
                            </g>
                          ) : (
                            <g transform="translate(0, 1)">
                              <path
                                d="M -8,5 L -9.5,-3.5 L -4,0.5 L 0,-6 L 4,0.5 L 9.5,-3.5 L 8,5 Z"
                                fill={pinColor}
                                stroke="#f8edd4"
                                strokeWidth={1}
                                strokeLinejoin="round"
                              />
                              <rect x={-8} y={5.5} width={16} height={2.2} rx={0.6} fill={pinColor} />
                              {/* Ruins Restoration Needed Badge beside Crown */}
                              {t.status === 'ruins' && (
                                <g transform="translate(14,-1)">
                                  <circle r={7} fill="#9e671c" stroke="#ffe5a3" strokeWidth={1.2} />
                                  <path d="M -3,3 L 2,-2 M 0,-4 L 4,0 L 2,2 L -2,-2 Z" stroke="#fff3d1" strokeWidth={1.4} fill="#fff3d1" strokeLinecap="round" />
                                </g>
                              )}
                            </g>
                          )}
                        </g>
                      );
                    })}

                    {/* Live Animated Scout Route & Caravan Wagon (100% Centered SVG Pulse!) */}
                    {scoutOverlay && (
                      <g pointerEvents="none">
                        <line
                          x1={scoutOverlay.fromT.display.labelX}
                          y1={scoutOverlay.fromT.display.labelY}
                          x2={scoutOverlay.toT.display.labelX}
                          y2={scoutOverlay.toT.display.labelY}
                          stroke="#1e6ba3"
                          strokeWidth={2.2}
                          strokeDasharray="6 4"
                          className="atlas-route-dash"
                        />
                        <g transform={`translate(${scoutOverlay.x},${scoutOverlay.y})`}>
                          {scoutOverlay.phase === 'scouting' && (
                            <circle cx={0} cy={0} r={20} fill="rgba(56,152,224,0.16)" stroke="#2e88cc" strokeWidth={1.6}>
                              <animate attributeName="r" values="16;28;16" dur="2s" repeatCount="indefinite" />
                              <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2s" repeatCount="indefinite" />
                            </circle>
                          )}
                          <image
                            href="/assets/sprites/caravan_wagon.png"
                            x={-18}
                            y={-18}
                            width={36}
                            height={36}
                          />
                          <text
                            y={25}
                            textAnchor="middle"
                            className="atlas-route-tag scout"
                          >
                            {scoutOverlay.phase === 'outbound'
                              ? 'Scout En Route'
                              : scoutOverlay.phase === 'scouting'
                                ? 'Surveying'
                                : 'Scout Returning'}
                          </text>
                        </g>
                      </g>
                    )}

                    {/* Live Animated Conquest War Route aimed cleanly at bottom of war badge + Caravan Wagon while marching */}
                    {warOverlay && activeWar && (
                      <g
                        style={{ cursor: warIsFighting ? 'pointer' : 'default' }}
                        onClick={(e) => {
                          if (!warIsFighting) return;
                          e.stopPropagation();
                          onWatchBattle(activeWar.targetTerritoryId, true);
                        }}
                      >
                        <line
                          x1={warOverlay.fromT.display.labelX}
                          y1={warOverlay.fromT.display.labelY}
                          x2={warOverlay.targetX}
                          y2={warOverlay.targetY + 5}
                          stroke="#8f1d15"
                          strokeWidth={2.6}
                          strokeDasharray="7 5"
                          className="atlas-route-dash"
                        />
                        {warIsMarching && (
                          <g transform={`translate(${warOverlay.x},${warOverlay.y})`}>
                            <image
                              href="/assets/sprites/caravan_wagon.png"
                              x={-20}
                              y={-20}
                              width={40}
                              height={40}
                            />
                            <text y={24} textAnchor="middle" className="atlas-route-tag war">
                              Army Marching
                            </text>
                          </g>
                        )}
                      </g>
                    )}
                  </svg>
                </div>
              </div>

              {/* REWORKED VERTICAL PROVINCE DOSSIER (ZERO pills! ZERO leaked stats before scouting!) */}
              <div className="conquest-dossier-vertical">
                {activeScout?.targetTerritoryId === selectedTerr.id && scoutOverlay ? (
                  <div className="conquest-op-dossier scout">
                    <div className="conquest-op-art">
                      <img src="/assets/sprites/caravan_wagon.png" alt="Scout Caravan" />
                    </div>
                    <div className="conquest-dossier-vbody">
                      <div className="conquest-dossier-vhead">
                        <div>
                          <strong>{selectedTerr.name}</strong>
                        </div>
                        <span className="conquest-plain-status" style={{ color: '#8ad4ff' }}>
                          {scoutOverlay.phase === 'outbound'
                            ? 'En Route'
                            : scoutOverlay.phase === 'scouting'
                              ? 'Surveying'
                              : 'Returning'}
                        </span>
                      </div>
                      <div className="queue-bar" style={{ height: 7, marginTop: 4 }}>
                        <div
                          className="queue-bar-fill"
                          style={{
                            width: `${Math.min(100, ((now - activeScout.startedAt) / Math.max(1, activeScout.returnsAt - activeScout.startedAt)) * 100)}%`,
                            background: 'linear-gradient(90deg, #2e88cc, #7fd0ff)',
                          }}
                        />
                      </div>
                      <div className="conquest-op-meta">
                        <span>
                          <Clock size={12} />{' '}
                          {scoutOverlay.phase === 'outbound'
                            ? `Arrives in ${fmtHours(activeScout.arriveAt - now)}`
                            : scoutOverlay.phase === 'scouting'
                              ? `Survey finishes in ${fmtHours(activeScout.surveyEndsAt - now)}`
                              : `Report arrives in ${fmtHours(activeScout.returnsAt - now)}`}
                        </span>
                        <span>
                          <Eye size={12} /> Gathering: Garrison, Walls, Ruler &amp; Wealth
                        </span>
                      </div>
                    </div>
                  </div>
                ) : activeWar?.targetTerritoryId === selectedTerr.id && warOverlay ? (
                  <div className="conquest-op-dossier war">
                    <div className="conquest-op-art wide">
                      <img src="/assets/world/war_battlefield.jpg" alt="Active Siege" />
                    </div>
                    <div className="conquest-dossier-vbody">
                      <div className="conquest-dossier-vhead">
                        <div>
                          <strong>{selectedTerr.name}</strong>
                          <div className="conquest-dossier-ruler">
                            {warIsMarching
                              ? `Your host is marching from ${warOverlay.fromT.name}`
                              : `Active siege against ${selectedTerr.display.rulerName}`}
                          </div>
                        </div>
                        <span className="conquest-plain-status" style={{ color: '#ffb088' }}>
                          {warIsMarching ? 'Marching' : 'Siege Underway'}
                        </span>
                      </div>
                      <div className="queue-bar" style={{ height: 7, marginTop: 4 }}>
                        <div
                          className="queue-bar-fill"
                          style={{
                            width: `${Math.min(100, ((now - activeWar.startedAt) / Math.max(1, activeWar.endsAt - activeWar.startedAt)) * 100)}%`,
                            background: 'linear-gradient(90deg, #b83227, #f5cb5c)',
                          }}
                        />
                      </div>
                      <div className="conquest-op-meta">
                        <span>
                          <Clock size={12} />{' '}
                          {warIsMarching
                            ? `Arrives in ${fmtHours(warMarchEnd - now)}`
                            : `Siege ends in ${fmtHours(activeWar.endsAt - now)}`}
                        </span>
                        <span>
                          <Swords size={12} /> Deployed:{' '}
                          {getArmyStatsSummary(activeWar.sentSoldiers, activeWar.attackerMorale).totalHealthy} troops (
                          {getArmyStatsSummary(activeWar.sentSoldiers, activeWar.attackerMorale).effectivePower} PWR)
                        </span>
                      </div>
                      {warIsFighting && (
                        <div className="conquest-vactions">
                          <button
                            className="parchment-btn gold"
                            style={{ fontSize: 11.5, padding: '6px 14px' }}
                            onClick={() => onWatchBattle(selectedTerr.id, true)}
                          >
                            <Swords size={13} /> Watch Live Siege
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : selectedTerr.status === 'enemy' && !isScouted ? (
                  <div className="conquest-unscouted-dossier">
                    <div className="conquest-dossier-vhead">
                      <strong>{selectedTerr.name}</strong>
                    </div>
                    <div className="conquest-vdivider" />
                    <div className="conquest-plain-msg">
                      <img src="/assets/icons/ui_codex.png" alt="" style={{ width: 22, height: 22, flexShrink: 0 }} />
                      <span>
                        {attackable
                          ? 'We have no information about this province. Send scouts to gather intelligence.'
                          : 'We have no information on this province, and scouts cannot be sent to territories that do not border our realm.'}
                      </span>
                    </div>
                    {attackable && activeScout && activeScout.targetTerritoryId !== selectedTerr.id && (
                      <div className="conquest-scout-busy-note">
                        <Clock size={13} color="#7bd0ff" style={{ flexShrink: 0 }} />
                        <span>
                          Scouts are already deployed to{' '}
                          <strong>
                            {conquest.territories.find((x) => x.id === activeScout.targetTerritoryId)?.name ?? 'another province'}
                          </strong>
                          . Wait until they return ({fmtHours(activeScout.returnsAt - now)} left).
                        </span>
                      </div>
                    )}
                    {!activeScout && attackable && (
                      <div className="conquest-vactions">
                        <button
                          className="parchment-btn gold"
                          style={{ fontSize: 11.5, padding: '6px 14px' }}
                          onClick={() => onSendScout(selectedTerr.id)}
                        >
                          <Eye size={13} /> Send Scouts ({Math.round(scoutDurs.totalMs / 60_000)}m round trip)
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="conquest-scouted-dossier">
                    <div className="conquest-dossier-portrait">
                      <img src={selectedTerr.display.rulerPortrait} alt={selectedTerr.display.rulerName} />
                    </div>
                    <div className="conquest-dossier-vbody">
                      <div className="conquest-dossier-vhead">
                        <div>
                          <strong>{selectedTerr.name}</strong>
                          <div className="conquest-dossier-ruler">
                            {selectedTerr.display.rulerName}, {selectedTerr.display.rulerTitle}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="conquest-plain-status">
                            {selectedTerr.status === 'owned'
                              ? 'Owned Province'
                              : selectedTerr.status === 'ruins'
                                ? 'Conquered Ruins'
                                : 'Scouted Province'}
                          </span>
                          {selectedTerr.status === 'owned' && selectedTerr.id !== conquest.activeCityId && (
                            <button
                              className="parchment-btn gold"
                              style={{ fontSize: 11, padding: '5px 12px' }}
                              onClick={() => onSwitchCity(selectedTerr.id)}
                            >
                              <Castle size={12} /> Enter {selectedTerr.name}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="conquest-vdivider" />

                      {/* Clean Vertical Key-Value Info Formation (Specialty & Trade Goods removed!) */}
                      <div className="conquest-vgrid">
                        <div className="conquest-vrow">
                          <span>Population</span>
                          <strong>~{selectedTerr.display.populationEstimate.toLocaleString()}</strong>
                        </div>
                        <div className="conquest-vrow">
                          <span>Wealth</span>
                          <strong>{selectedTerr.display.wealthLevel}</strong>
                        </div>
                        <div className="conquest-vrow">
                          <span>Current Activity</span>
                          <strong>{selectedTerr.display.activityStatus}</strong>
                        </div>
                        {selectedTerr.status === 'enemy' && (
                          <>
                            <div className="conquest-vrow">
                              <span>Fortifications</span>
                              <strong>Walls {selectedTerr.fortification}</strong>
                            </div>
                            <div className="conquest-vrow">
                              <span>Estimated Army Power</span>
                              <strong style={{ color: '#ff9c8a' }}>{enemySummary.effectivePower}</strong>
                            </div>
                            <div className="conquest-vrow">
                              <span>Garrison Composition</span>
                              <strong className="conquest-goods-inline">
                                {SOLDIER_CLASS_ORDER.map((cls) => {
                                  const cnt = sumTiers(selectedTerr.enemyGarrison[cls]);
                                  if (cnt <= 0) return null;
                                  return (
                                    <span key={cls} className="conquest-good-text">
                                      <img src={SOLDIER_CLASSES[cls].icon} alt={cls} />
                                      {SOLDIER_CLASSES[cls].name} {cnt}
                                    </span>
                                  );
                                })}
                              </strong>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Strict Conditional Actions: HIDE buttons when unavailable! */}
                      <div className="conquest-vactions">
                        {selectedTerr.status === 'enemy' && (
                          <>
                            {attackable && activeScout && activeScout.targetTerritoryId !== selectedTerr.id && (
                      <div className="conquest-scout-busy-note">
                        <Clock size={13} color="#7bd0ff" style={{ flexShrink: 0 }} />
                        <span>
                          Scouts are already deployed to{' '}
                          <strong>
                            {conquest.territories.find((x) => x.id === activeScout.targetTerritoryId)?.name ?? 'another province'}
                          </strong>
                          . Wait until they return ({fmtHours(activeScout.returnsAt - now)} left).
                        </span>
                      </div>
                    )}
                    {!activeScout && attackable && (
                              <button
                                className="parchment-btn"
                                style={{ fontSize: 11, padding: '6px 12px' }}
                                onClick={() => onSendScout(selectedTerr.id)}
                              >
                                <Eye size={12} /> Re-Scout ({Math.round(scoutDurs.totalMs / 60_000)}m)
                              </button>
                            )}
                            {activeWar?.targetTerritoryId === selectedTerr.id && warIsFighting && (
                              <button
                                className="parchment-btn gold"
                                style={{ fontSize: 11.5, padding: '6px 14px' }}
                                onClick={() => onWatchBattle(selectedTerr.id, true)}
                              >
                                <Swords size={13} /> Watch Live Siege
                              </button>
                            )}
                            {!activeWar && attackable && isScouted && (
                              <button
                                className="parchment-btn gold"
                                style={{ fontSize: 11.5, padding: '6px 14px' }}
                                onClick={() => setRightTab('attack')}
                              >
                                <Swords size={13} /> Plan Assault ({fmtHours(getEffectiveWarDurationMs(selectedTerr))})
                              </button>
                            )}
                          </>
                        )}

                        {selectedTerr.status === 'ruins' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: '100%' }}>
                            <span style={{ color: '#e6d3b3', fontSize: 12 }}>
                              This city is in ruins and needs to be restored.
                            </span>
                            <div>
                              <button
                                className="parchment-btn gold"
                                style={{ fontSize: 11.5, padding: '6px 14px' }}
                                onClick={() => onOpenRuins(selectedTerr.id)}
                              >
                                <Hammer size={13} /> Restore City
                              </button>
                            </div>
                          </div>
                        )}

                        {selectedTerr.status === 'owned' && bigWar?.targetCityId === selectedTerr.id && bigWar.phase === 'fighting' && (
                          <button
                            className="parchment-btn danger-btn"
                            style={{ fontSize: 11 }}
                            onClick={() => onWatchBattle(selectedTerr.id, false)}
                          >
                            <Swords size={12} /> Watch Defense Battle
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 2: STATIC, TIER-AWARE ASSAULT COMPOSER ================= */}
          {rightTab === 'attack' && (
            <div className="conquest-attack-pane">
              <div className="conquest-attack-banner">
                <img src="/assets/world/war_battlefield.jpg" alt="" className="conquest-attack-bg" />
                <div className="conquest-attack-banner-inner">
                  <div className="conquest-vs-side">
                    <img src="/assets/portraits/knight.jpg" alt="" className="conquest-vs-portrait" />
                    <div>
                      <strong>{activeCity?.name ?? 'Dvarholm'}</strong>
                      <span>Sending {plannedSummary.totalHealthy} Troops</span>
                    </div>
                  </div>
                  <div className="conquest-vs-mid">
                    <Swords size={22} color="#ffe285" />
                    <span>{fmtHours(getEffectiveWarDurationMs(selectedTerr))} Siege</span>
                  </div>
                  <div className="conquest-vs-side right">
                    <div>
                      <strong>{selectedTerr.name}</strong>
                      <span>Enemy Power {enemySummary.effectivePower}</span>
                    </div>
                    <img src={selectedTerr.display.rulerPortrait} alt="" className="conquest-vs-portrait" />
                  </div>
                </div>
              </div>

              <div className="conquest-preset-bar">
                <span style={{ fontSize: 11, color: '#cbb08a', fontWeight: 700 }}>Quick Select:</span>
                {[
                  { label: 'Clear', f: 0 },
                  { label: '25%', f: 0.25 },
                  { label: '50%', f: 0.5 },
                  { label: '75%', f: 0.75 },
                  { label: 'All Troops', f: 1 },
                ].map((p) => (
                  <button
                    key={p.label}
                    className="ck-mini-tab"
                    onClick={() => applyFractionPreset(p.f)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="conquest-attack-grid">
                {/* Smart Class Cards with Tier Selector & Rock-Solid Static Widths */}
                <div className="conquest-troop-list">
                  {SOLDIER_CLASS_ORDER.map((cls) => {
                    const def = SOLDIER_CLASSES[cls];
                    const ownedTiers = [0, 1, 2, 3, 4].filter((ti) => (combinedGarrison[cls][ti] ?? 0) > 0);
                    if (ownedTiers.length === 0) return null;
                    const selTierIdx = ownedTiers.includes(activeTierByClass[cls])
                      ? activeTierByClass[cls]
                      : ownedTiers[ownedTiers.length - 1];
                    const tDef = def.tiers[selTierIdx];
                    const avail = combinedGarrison[cls][selTierIdx] ?? 0;
                    const chosen = effectiveForce[cls][selTierIdx];
                    const classTotalChosen = sumTiers(effectiveForce[cls]);

                    return (
                      <div key={cls} className={`conquest-troop-card ${classTotalChosen > 0 ? 'selected' : ''}`}>
                        <div className="conquest-troop-top">
                          <img src={def.icon} alt={def.name} className="conquest-troop-icon" />
                          <div className="conquest-troop-meta">
                            <div className="conquest-troop-title">
                              <strong>{tDef.name}</strong>
                              <span className="conquest-tier-label">Tier {tDef.tier}</span>
                            </div>
                            <div className="conquest-troop-stats">
                              <span>ATK {tDef.attack}</span>
                              <span>DEF {tDef.defense}</span>
                              <span>SIEGE {tDef.siegePower}</span>
                              <span className="conquest-counter-hint">
                                Beats: {def.counters.map((c) => SOLDIER_CLASSES[c].name).join(', ')}
                              </span>
                            </div>
                          </div>

                          {/* Tier Switcher when player owns multiple tiers of this class */}
                          {ownedTiers.length > 1 && (
                            <div className="conquest-tier-tabs">
                              {ownedTiers.map((ti) => (
                                <button
                                  key={ti}
                                  className={`conquest-tier-btn ${ti === selTierIdx ? 'active' : ''}`}
                                  onClick={() => setActiveTierByClass((prev) => ({ ...prev, [cls]: ti }))}
                                >
                                  T{ti + 1}
                                  {effectiveForce[cls][ti] > 0 ? ` (${effectiveForce[cls][ti]})` : ''}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Rock-Solid Static Width Control Row (NEVER shifts when toggling Max/0!) */}
                        <div className="conquest-troop-controls static-row">
                          <input
                            type="range"
                            min={0}
                            max={avail}
                            value={chosen}
                            onChange={(e) => setUnitCount(cls, selTierIdx, Number(e.target.value))}
                          />
                          <input
                            type="number"
                            min={0}
                            max={avail}
                            value={chosen}
                            onChange={(e) => setUnitCount(cls, selTierIdx, Number(e.target.value))}
                            className="wilds-qty-input conquest-num-input"
                          />
                          <span className="conquest-avail-cap">/ {avail}</span>
                          <button
                            className="conquest-max-btn"
                            onClick={() => setUnitCount(cls, selTierIdx, chosen === avail ? 0 : avail)}
                          >
                            {chosen === avail ? 'Zero' : 'Max'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {SOLDIER_CLASS_ORDER.every((cls) => sumTiers(combinedGarrison[cls]) === 0) && (
                    <div className="conquest-empty-box">
                      No healthy soldiers available. Recruit troops in your Barracks first.
                    </div>
                  )}
                </div>

                {/* Forecast Panel matching Royal Barracks (world-def-box + army-stat-icons) */}
                <div className="conquest-forecast-panel">
                  <div className="world-def-box" style={{ width: '100%' }}>
                    <div className="world-def-total">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Swords size={15} color="#f5cb5c" /> Power
                      </span>
                      <strong style={{ color: '#f5cb5c', fontSize: 18 }}>{plannedSummary.effectivePower}</strong>
                    </div>
                    <div className="army-stat-icons">
                      <span title="Selected Soldiers">
                        <Users size={12} color="#9de892" />
                        <strong>{plannedSummary.totalHealthy}</strong>
                        <small>Troops</small>
                      </span>
                      <span title="Total Attack">
                        <Swords size={12} color="#f0a875" />
                        <strong>{plannedSummary.attack}</strong>
                        <small>Attack</small>
                      </span>
                      <span title="Total Defense">
                        <Shield size={12} color="#8ebce0" />
                        <strong>{plannedSummary.defense}</strong>
                        <small>Defense</small>
                      </span>
                      <span title="Total Siege Power">
                        <Hammer size={12} color="#c9a6e8" />
                        <strong>{plannedSummary.siegePower}</strong>
                        <small>Siege</small>
                      </span>
                    </div>
                  </div>

                  <div className="conquest-synergy-box">
                    <div className="conquest-synergy-row">
                      <span>Army Balance ({plannedSummary.activeClasses}/6 classes)</span>
                      <strong style={{ color: plannedSummary.diversityMult >= 1 ? '#9de892' : '#ff9a8a' }}>
                        {Math.round((plannedSummary.diversityMult - 1) * 100) >= 0 ? '+' : ''}
                        {Math.round((plannedSummary.diversityMult - 1) * 100)}%
                      </strong>
                    </div>
                    <div className="conquest-synergy-row">
                      <span>Wall Breach (Walls {selectedTerr.fortification})</span>
                      <strong style={{ color: '#f5cb5c' }}>{breachPct}%</strong>
                    </div>
                    <div className="conquest-synergy-row">
                      <span>Counter Advantage</span>
                      <strong style={{ color: counterPct >= 0 ? '#9de892' : '#ff8a7a' }}>
                        {counterPct >= 0 ? '+' : ''}{counterPct}%
                      </strong>
                    </div>
                  </div>

                  {winChance !== null && (
                    <div className="conquest-win-meter">
                      <div className="conquest-win-head">
                        <span>Estimated Victory Chance</span>
                        <strong style={{ color: winChance >= 60 ? '#9de892' : winChance >= 40 ? '#f5cb5c' : '#ff8a7a' }}>
                          {winChance}%
                        </strong>
                      </div>
                      <div className="conquest-win-bar">
                        <div
                          className="conquest-win-fill"
                          style={{
                            width: `${winChance}%`,
                            background: winChance >= 60 ? '#57b868' : winChance >= 40 ? '#e0a943' : '#d64545',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {!activeWar && attackable && isScouted && plannedSummary.totalHealthy > 0 && (
                    <button
                      className="parchment-btn gold conquest-launch-btn"
                      onClick={() => {
                        onLaunchWar(selectedTerr.id, effectiveForce);
                        setRightTab('map');
                      }}
                    >
                      <Swords size={15} /> Launch Conquest War
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 3: EXTENSIVE MEDIEVAL WAR CHRONICLE ================= */}
          {rightTab === 'reports' && (
            <div className="conquest-reports-pane">
              {conquest.warReports.length === 0 ? (
                <div className="conquest-empty-box" style={{ padding: 36 }}>
                  <ScrollText size={28} color="#8f7856" />
                  <div>No War Chronicles recorded yet. Conquer a province to pen your first legend.</div>
                </div>
              ) : (
                <div className="conquest-reports-split">
                  <div className="conquest-reports-list">
                    {conquest.warReports.map((rep) => {
                      const active = selectedReport?.id === rep.id;
                      return (
                        <button
                          key={rep.id}
                          className={`conquest-report-item ${active ? 'active' : ''} ${rep.victory ? 'win' : 'loss'}`}
                          onClick={() => setSelectedReportId(rep.id)}
                        >
                          <img
                            src={rep.defenderPortrait ?? '/assets/portraits/knight.jpg'}
                            alt=""
                            className="conquest-report-thumb"
                          />
                          <div style={{ flex: 1 }}>
                            <div className="conquest-report-item-title">{rep.territoryName}</div>
                            <div
                              className="conquest-report-item-sub"
                              style={{ color: rep.victory ? '#72e685' : '#ff7b72', fontWeight: 700 }}
                            >
                              {rep.victory ? 'Victory' : 'Defeat'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {selectedReport && <WarChronicleView report={selectedReport} />}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
