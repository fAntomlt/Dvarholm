import { Castle, Clock, Shield, Swords, Users } from 'lucide-react';
import { getArmyStatsSummary } from '../engine/army';
import { SOLDIER_CLASSES, SOLDIER_CLASS_ORDER } from '../engine/catalog';
import { getTerritoryDisplayData } from '../engine/conquest';
import type { RealmState, TierCounts } from '../engine/types';

interface SiegeWarPanelProps {
  state: RealmState;
  territoryId: string;
  isAttacking: boolean;
  now: number;
  onOpenMap: () => void;
  onReturnToCity: () => void;
}

function fmtDur(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

function sumTiers(arr?: TierCounts): number {
  if (!arr) return 0;
  return arr.reduce((s, n) => s + n, 0);
}

/**
 * Big Left-Side Live Siege War Command Panel.
 * Displays both fighting territories side-by-side with ruler portraits,
 * realistic slow-moving tug-of-war momentum bar, dynamically eroding stats
 * (troops, morale, wall integrity, supplies), phase tracker, and unit breakdown.
 */
export function SiegeWarPanel({
  state,
  territoryId,
  isAttacking,
  now,
  onOpenMap,
  onReturnToCity,
}: SiegeWarPanelProps) {
  const conquest = state.conquest;
  if (!conquest) return null;

  const targetTerr = conquest.territories.find((t) => t.id === territoryId);
  if (!targetTerr) return null;

  const activeWar = isAttacking ? conquest.activeConquestWar : null;
  const bigWar = !isAttacking ? conquest.activeBigWar : null;

  const startAt = activeWar?.startedAt ?? bigWar?.warningEndsAt ?? now;
  const endAt = activeWar?.endsAt ?? bigWar?.battleEndsAt ?? now + 3_600_000;
  const totalMs = Math.max(1, endAt - startAt);
  const elapsedMs = Math.max(0, Math.min(totalMs, now - startAt));
  const remainingMs = Math.max(0, endAt - now);
  const progress = elapsedMs / totalMs; // 0..1

  const fromTerr = activeWar
    ? conquest.territories.find((t) => t.id === activeWar.fromCityId) ?? targetTerr
    : targetTerr;
  const fromDisplay = getTerritoryDisplayData(fromTerr);
  const targetDisplay = getTerritoryDisplayData(targetTerr);

  const atkGarrison = activeWar ? activeWar.sentSoldiers : bigWar?.enemyArmy;
  const defGarrison = activeWar
    ? targetTerr.enemyGarrison
    : conquest.cities[territoryId]?.army.garrison;

  const atkSummary = atkGarrison ? getArmyStatsSummary(atkGarrison, activeWar?.attackerMorale ?? 82) : null;
  const defSummary = defGarrison ? getArmyStatsSummary(defGarrison, 80) : null;
  const atkPwr = Math.max(1, atkSummary?.effectivePower ?? 100);
  const defPwr = Math.max(1, defSummary?.effectivePower ?? 100);
  const baseAdvantage = atkPwr / (atkPwr + defPwr); // 0..1 favoring attacker
  const attackerWillWin = baseAdvantage >= 0.5;

  // Realistic multi-wave tug-of-war: both sides surge and push back during the battle
  // (using layered harmonic waves seeded by territory) before smoothly converging toward ~98%/2% at the end!
  const damp = Math.pow(Math.max(0, 1 - progress), 0.75);
  const waveA = Math.sin(progress * Math.PI * 5.4 + 0.6) * 0.14;
  const waveB = Math.cos(progress * Math.PI * 9.2 + 1.9) * 0.085;
  const wave = (waveA + waveB) * damp;
  const startShare = 0.5 + (baseAdvantage - 0.5) * 0.25;
  const targetEnd = attackerWillWin ? 0.98 : 0.02;
  const ease = Math.pow(progress, 1.45);
  const tugFrac = startShare + (targetEnd - startShare) * ease + wave;
  const tugPct = Math.max(2, Math.min(98, Math.round(tugFrac * 100)));

  // Smoothly eroding campaign stats tied to real elapsed progress & advantage
  const atkLossFactor = progress * (1 - baseAdvantage) * 0.58 + progress * 0.14;
  const defLossFactor = progress * baseAdvantage * 0.62 + progress * 0.12;
  const wallBreachFactor = Math.min(1, ((atkSummary?.siegePower ?? 0) / Math.max(1, targetTerr.fortification)) * progress * 1.15 + progress * 0.3);

  const atkMorale = Math.max(20, Math.round(92 - atkLossFactor * 60 + (tugPct - 50) * 0.25));
  const defMorale = Math.max(18, Math.round(90 - defLossFactor * 65 - (tugPct - 50) * 0.25));
  const atkSupplies = Math.max(15, Math.round(100 - progress * 68));
  const defWalls = Math.max(0, Math.round((1 - wallBreachFactor) * 100));
  const defOrder = Math.max(12, Math.round(95 - progress * 55 - (100 - defWalls) * 0.25));

  const atkInitialTroops = atkSummary?.totalHealthy ?? 0;
  const defInitialTroops = defSummary?.totalHealthy ?? 0;
  const atkRemainingTroops = Math.max(0, Math.round(atkInitialTroops * (1 - atkLossFactor)));
  const defRemainingTroops = Math.max(0, Math.round(defInitialTroops * (1 - defLossFactor)));

  const isMarching = Boolean(activeWar?.marchEndsAt && now < activeWar.marchEndsAt);
  const phaseLabel = isMarching
    ? 'Army Marching'
    : progress < 0.25
      ? 'Opening Skirmish'
      : progress < 0.6
        ? 'Siege Bombardment'
        : progress < 0.85
          ? 'Breaching the Walls'
          : 'Final Assault';

  const leftName = isAttacking ? (conquest.cities[fromTerr.id]?.name ?? fromTerr.name) : (bigWar?.attackerName ?? 'Invader');
  const rightName = targetTerr.name;
  const leftPortrait = isAttacking ? fromDisplay.rulerPortrait : '/assets/portraits/smuggler.jpg';
  const rightPortrait = targetDisplay.rulerPortrait;

  return (
    <aside className="siege-side-panel">
      {/* Header */}
      <div className="siege-side-header">
        <div className="siege-side-title-row">
          <Swords size={18} color="#f5cb5c" />
          <span>{isAttacking ? `Siege of ${rightName}` : `Defense of ${rightName}`}</span>
        </div>
        <div className="siege-side-phase">
          <span className="siege-phase-tag">{phaseLabel}</span>
          <span className="siege-phase-time">
            <Clock size={12} /> {fmtDur(remainingMs)} left
          </span>
        </div>
        <div className="siege-overall-bar">
          <div className="siege-overall-fill" style={{ width: `${Math.max(2, Math.round(progress * 100))}%` }} />
        </div>
        <div className="siege-overall-meta">
          <span>Elapsed: {fmtDur(elapsedMs)}</span>
          <span>{Math.round(progress * 100)}% Complete</span>
        </div>
      </div>

      {/* Both Territories Face-Off */}
      <div className="siege-faceoff-row">
        <div className="siege-side-crest">
          <img src={leftPortrait} alt={leftName} />
          <strong>{leftName}</strong>
          <span>Attacker</span>
        </div>
        <div className="siege-vs-glyph">
          <Swords size={18} color="#ffe285" />
        </div>
        <div className="siege-side-crest right">
          <img src={rightPortrait} alt={rightName} />
          <strong>{rightName}</strong>
          <span>Defender</span>
        </div>
      </div>

      {/* Realistic Tug-of-War Momentum Bar */}
      <div className="siege-tug-box">
        <div className="siege-tug-labels">
          <span style={{ color: tugPct >= 50 ? '#9de892' : '#d6c29d' }}>
            {tugPct}% {leftName}
          </span>
          <span style={{ color: tugPct < 50 ? '#ff9c8a' : '#d6c29d' }}>
            {rightName} {100 - tugPct}%
          </span>
        </div>
        <div className="siege-tug-track">
          <div className="siege-tug-left" style={{ width: `${tugPct}%` }} />
          <div className="siege-tug-center-mark" />
        </div>
        <div className="siege-tug-verdict">
          {tugPct >= 58
            ? `${leftName} holds clear field advantage`
            : tugPct <= 42
              ? `${rightName} defenders are holding strong`
              : 'Evenly matched — siege hangs in the balance'}
        </div>
      </div>

      {/* Eroding Live Stats Comparison */}
      <div className="siege-stats-grid">
        <div className="siege-stat-col">
          <div className="siege-stat-col-head">{leftName}</div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span><Users size={11} /> Active Troops</span><b>{atkRemainingTroops}/{atkInitialTroops}</b></div>
            <div className="siege-meter-bar"><div className="siege-meter-fill blue" style={{ width: `${Math.round((atkRemainingTroops / Math.max(1, atkInitialTroops)) * 100)}%` }} /></div>
          </div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span><Shield size={11} /> Morale</span><b>{atkMorale}%</b></div>
            <div className="siege-meter-bar"><div className="siege-meter-fill gold" style={{ width: `${atkMorale}%` }} /></div>
          </div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span>Supplies</span><b>{atkSupplies}%</b></div>
            <div className="siege-meter-bar"><div className="siege-meter-fill green" style={{ width: `${atkSupplies}%` }} /></div>
          </div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span>Army Power</span><b>{atkPwr}</b></div>
          </div>
        </div>

        <div className="siege-stat-col">
          <div className="siege-stat-col-head enemy">{rightName}</div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span><Users size={11} /> Garrison</span><b>{defRemainingTroops}/{defInitialTroops}</b></div>
            <div className="siege-meter-bar"><div className="siege-meter-fill red" style={{ width: `${Math.round((defRemainingTroops / Math.max(1, defInitialTroops)) * 100)}%` }} /></div>
          </div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span><Castle size={11} /> Wall Integrity</span><b>{defWalls}%</b></div>
            <div className="siege-meter-bar"><div className="siege-meter-fill stone" style={{ width: `${defWalls}%` }} /></div>
          </div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span>Morale</span><b>{defMorale}%</b></div>
            <div className="siege-meter-bar"><div className="siege-meter-fill gold" style={{ width: `${defMorale}%` }} /></div>
          </div>
          <div className="siege-meter-item">
            <div className="siege-meter-label"><span>Town Order</span><b>{defOrder}%</b></div>
          </div>
        </div>
      </div>

      {/* Deployed Unit Class Breakdown */}
      <div className="siege-units-box">
        <div className="siege-units-title">Engaged Regiments</div>
        <div className="siege-units-list">
          {SOLDIER_CLASS_ORDER.map((cls) => {
            const aCnt = sumTiers(atkGarrison?.[cls]);
            const dCnt = sumTiers(defGarrison?.[cls]);
            if (aCnt === 0 && dCnt === 0) return null;
            return (
              <div key={cls} className="siege-unit-row">
                <span className="siege-unit-num blue">{aCnt}</span>
                <span className="siege-unit-mid">
                  <img src={SOLDIER_CLASSES[cls].icon} alt={cls} />
                  {SOLDIER_CLASSES[cls].name}
                </span>
                <span className="siege-unit-num red">{dCnt}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="siege-side-actions">
        <button className="parchment-btn" style={{ flex: 1, justifyContent: 'center' }} onClick={onOpenMap}>
          Conquest Map
        </button>
        <button className="parchment-btn gold" style={{ flex: 1, justifyContent: 'center' }} onClick={onReturnToCity}>
          Return to City
        </button>
      </div>
    </aside>
  );
}
