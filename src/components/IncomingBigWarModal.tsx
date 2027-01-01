import { Clock, Shield, Swords, X } from 'lucide-react';
import { getArmyStatsSummary } from '../engine/army';
import { SOLDIER_CLASSES, SOLDIER_CLASS_ORDER } from '../engine/catalog';
import type { RealmState, TierCounts } from '../engine/types';

interface IncomingBigWarModalProps {
  state: RealmState;
  now: number;
  onStartNow: () => void;
  onWatchBattle: (cityId: string) => void;
  onClose: () => void;
}

function fmtDur(ms: number): string {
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

/**
 * Incoming Defensive Big War Preparation & Inspection Modal.
 */
export function IncomingBigWarModal({
  state,
  now,
  onStartNow,
  onWatchBattle,
  onClose,
}: IncomingBigWarModalProps) {
  const conquest = state.conquest;
  const bw = conquest?.activeBigWar;
  if (!conquest || !bw) return null;

  const targetCity = conquest.cities[bw.targetCityId];
  const enemySum = getArmyStatsSummary(bw.enemyArmy, 82);
  const defSum = targetCity
    ? getArmyStatsSummary(targetCity.army.garrison, targetCity.army.morale)
    : null;
  const wallDef = targetCity
    ? 50 +
      targetCity.buildings
        .filter((b) => b.type === 'watchtower' && !b.construction && !b.damaged)
        .reduce((s, b) => s + b.level * 28, 0)
    : 50;
  const isPrep = bw.phase === 'warning';

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div className="war-result-modal" style={{ width: 'min(680px, 95vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="ck-options-header" style={{ marginBottom: 10 }}>
          <span className="forge-title" style={{ fontSize: 15 }}>
            {isPrep ? 'Incoming Invasion' : 'City Under Siege'}
          </span>
          <button className="close-btn" style={{ color: '#e6d3b3', marginLeft: 'auto' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Battlefield Banner */}
        <div className="conquest-chronicle-hero" style={{ marginBottom: 10 }}>
          <img src="/assets/world/war_battlefield.jpg" alt="" className="conquest-chronicle-bg" />
          <div className="conquest-chronicle-scrim">
            <div className="conquest-chronicle-crest">
              <img src={bw.attackerPortrait ?? '/assets/portraits/smuggler.jpg'} alt={bw.attackerName} />
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 13 }}>{bw.attackerName}</strong>
                <span>Invading Force</span>
                <b className="pwr-tag enemy">PWR {enemySum.effectivePower}</b>
              </div>
            </div>

            <div className="conquest-result-word" style={{ color: '#f5cb5c', fontSize: 18, textAlign: 'center' }}>
              <Clock size={16} style={{ display: 'block', margin: '0 auto 3px' }} />
              {isPrep ? fmtDur(bw.warningEndsAt - now) : fmtDur(bw.battleEndsAt - now)}
            </div>

            <div className="conquest-chronicle-crest right">
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 13 }}>{targetCity?.name ?? 'Your City'}</strong>
                <span>Defending Garrison</span>
                <b className="pwr-tag ours">PWR {defSum?.effectivePower ?? 0}</b>
              </div>
              <img src="/assets/portraits/knight.jpg" alt="" />
            </div>
          </div>
        </div>

        {/* Balanced 3-Column Stats (Status stat removed!) */}
        <div className="conquest-chronicle-stats row3" style={{ marginBottom: 10 }}>
          <div>
            <span>Enemy Troops</span>
            <strong style={{ color: '#ff9c8a' }}>{enemySum.totalHealthy}</strong>
          </div>
          <div>
            <span>Your Garrison</span>
            <strong style={{ color: '#9de892' }}>{defSum?.totalHealthy ?? 0}</strong>
          </div>
          <div>
            <span>City Walls</span>
            <strong>{wallDef}</strong>
          </div>
        </div>

        {/* Unit Breakdown */}
        <div className="conquest-ledger-wrap" style={{ marginBottom: 12 }}>
          <div className="conquest-ledger-title">Intel on Invading Army vs. City Garrison</div>
          <div className="conquest-ledger-table">
            <div className="conquest-ledger-head" style={{ gridTemplateColumns: '1.6fr 1fr 1fr' }}>
              <span>Unit Class</span>
              <span>Invader</span>
              <span>Your Garrison</span>
            </div>
            {SOLDIER_CLASS_ORDER.map((cls) => {
              const eCnt = sumTiers(bw.enemyArmy[cls]);
              const dCnt = sumTiers(targetCity?.army.garrison[cls]);
              if (eCnt === 0 && dCnt === 0) return null;
              return (
                <div key={cls} className="conquest-ledger-row" style={{ gridTemplateColumns: '1.6fr 1fr 1fr' }}>
                  <span className="conquest-ledger-cls">
                    <img src={SOLDIER_CLASSES[cls].icon} alt={cls} />
                    {SOLDIER_CLASSES[cls].name}
                  </span>
                  <span style={{ color: '#ff9c8a' }}>{eCnt}</span>
                  <span style={{ color: '#9de892' }}>{dCnt}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Full-Width Bottom Action Button */}
        {isPrep ? (
          <button
            className="parchment-btn gold"
            style={{ width: '100%', justifyContent: 'center', fontSize: 13, padding: '10px 18px' }}
            onClick={onStartNow}
          >
            <Swords size={15} /> Start War Now
          </button>
        ) : (
          <button
            className="parchment-btn danger-btn"
            style={{ width: '100%', justifyContent: 'center', fontSize: 13, padding: '10px 18px' }}
            onClick={() => onWatchBattle(bw.targetCityId)}
          >
            <Shield size={15} /> Watch Live Defense
          </button>
        )}
      </div>
    </div>
  );
}
