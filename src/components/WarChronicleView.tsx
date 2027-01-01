import { SOLDIER_CLASSES, SOLDIER_CLASS_ORDER } from '../engine/catalog';
import type { ConquestWarReport, TierCounts } from '../engine/types';

function fmtHours(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function fmtDate(ts?: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function sumTiers(arr?: TierCounts): number {
  if (!arr) return 0;
  return arr.reduce((s, n) => s + n, 0);
}

function nameFontSize(name: string): number {
  if (name.length > 18) return 11;
  if (name.length > 13) return 12;
  return 13.5;
}

/**
 * Shared Medieval War Chronicle Report View.
 * Used both inside the Conquest Chronicle tab AND as the centered post-war result modal.
 */
export function WarChronicleView({
  report,
  inModal = false,
}: {
  report: ConquestWarReport;
  inModal?: boolean;
}) {
  const leftIsOurs = report.kind === 'conquest';
  const rightIsOurs = !leftIsOurs;
  const leftName = report.attackerCityName ?? 'Dvarholm';
  const rightName = report.territoryName;

  return (
    <div className={`conquest-chronicle-scroll ${inModal ? 'in-modal' : ''}`}>
      <div className="conquest-chronicle-hero">
        <img src="/assets/world/war_battlefield.jpg" alt="" className="conquest-chronicle-bg" />
        <div className="conquest-chronicle-scrim">
          <div className="conquest-chronicle-crest">
            <img src={report.attackerPortrait ?? '/assets/portraits/knight.jpg'} alt="" />
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: nameFontSize(leftName) }}>{leftName}</strong>
              <span>{report.attackerRulerName ?? 'Your Realm'}</span>
              <b className={`pwr-tag ${leftIsOurs ? 'ours' : 'enemy'}`}>PWR {report.attackerPower}</b>
            </div>
          </div>

          <div
            className="conquest-result-word"
            style={{ color: report.victory ? '#72e685' : '#ff6b61' }}
          >
            {report.victory ? 'Victory' : 'Defeat'}
          </div>

          <div className="conquest-chronicle-crest right">
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: nameFontSize(rightName) }}>{rightName}</strong>
              <span>{report.defenderRulerName ?? 'Foreign Lord'}</span>
              <b className={`pwr-tag ${rightIsOurs ? 'ours' : 'enemy'}`}>PWR {report.defenderPower}</b>
            </div>
            <img src={report.defenderPortrait ?? '/assets/portraits/blacksmith.jpg'} alt="" />
          </div>
        </div>
      </div>

      <div className="conquest-battle-type">
        {report.kind === 'defense' ? 'Defensive Battle' : 'Offensive Conquest'}
      </div>
      <div className="conquest-chronicle-quote">
        "{report.chronicleNote ?? `The battle for ${report.territoryName} echoed across the realm.`}"
      </div>

      {/* Balanced 4 + 3 full-width rows (ZERO empty slot!) */}
      <div className="conquest-chronicle-stats-rows">
        <div className="conquest-chronicle-stats row4">
          <div>
            <span>Duration</span>
            <strong>{report.durationMs ? fmtHours(report.durationMs) : '—'}</strong>
          </div>
          <div>
            <span>Date</span>
            <strong>{fmtDate(report.resolvedAt)}</strong>
          </div>
          <div>
            <span>Own Killed</span>
            <strong style={{ color: '#ff8a7a' }}>{report.soldiersLost}</strong>
          </div>
          <div>
            <span>Wounded</span>
            <strong style={{ color: '#f5cb5c' }}>{report.soldiersWounded}</strong>
          </div>
        </div>
        <div className="conquest-chronicle-stats row3">
          <div>
            <span>Wall Breach</span>
            <strong>{report.siegeBreachPct ?? 0}%</strong>
          </div>
          <div>
            <span>Counter Bonus</span>
            <strong>
              {(report.counterBonusPct ?? 0) >= 0 ? '+' : ''}
              {report.counterBonusPct ?? 0}%
            </strong>
          </div>
          <div>
            <span>{report.kind === 'conquest' ? 'Gold Spoils' : 'Buildings Damaged'}</span>
            <strong style={{ color: report.victory ? '#9de892' : '#ff8a7a' }}>
              {report.kind === 'conquest'
                ? `+${report.goldLooted ?? 0}g`
                : report.buildingsDamaged ?? 0}
            </strong>
          </div>
        </div>
      </div>

      {(report.sentByClass || report.enemyByClass) && (
        <div className="conquest-ledger-wrap">
          <div className="conquest-ledger-title">Casualty & Force Ledger</div>
          <div className="conquest-ledger-table">
            <div className="conquest-ledger-head">
              <span>Unit Class</span>
              <span>Sent</span>
              <span>Own Killed</span>
              <span>Wounded</span>
              <span>Enemies Killed</span>
            </div>
            {(() => {
              const totalSentAll = Math.max(
                1,
                SOLDIER_CLASS_ORDER.reduce((s, c) => s + sumTiers(report.sentByClass?.[c]), 0),
              );
              const hasWoundedMap =
                Boolean(report.woundedByClass) &&
                SOLDIER_CLASS_ORDER.some((c) => sumTiers(report.woundedByClass?.[c]) > 0);
              const hasKilledMap =
                Boolean(report.killedByClass) &&
                (report.soldiersLost === 0 ||
                  SOLDIER_CLASS_ORDER.some((c) => sumTiers(report.killedByClass?.[c]) > 0));

              return SOLDIER_CLASS_ORDER.map((cls) => {
                const sent = sumTiers(report.sentByClass?.[cls]);
                const wnd = hasWoundedMap
                  ? sumTiers(report.woundedByClass?.[cls])
                  : report.soldiersWounded > 0 && sent > 0
                    ? Math.round((sent / totalSentAll) * report.soldiersWounded)
                    : 0;
                const killed = hasKilledMap
                  ? sumTiers(report.killedByClass?.[cls])
                  : report.soldiersLost > 0 && sent > 0
                    ? Math.round((sent / totalSentAll) * report.soldiersLost)
                    : 0;
                const ene = sumTiers(report.enemyByClass?.[cls]);
                if (sent === 0 && ene === 0) return null;
                return (
                  <div key={cls} className="conquest-ledger-row">
                    <span className="conquest-ledger-cls">
                      <img src={SOLDIER_CLASSES[cls].icon} alt={cls} />
                      {SOLDIER_CLASSES[cls].name}
                    </span>
                    <span>{sent}</span>
                    <span style={{ color: '#ff8a7a' }}>{killed}</span>
                    <span style={{ color: '#f5cb5c' }}>{wnd}</span>
                    <span style={{ color: '#9de892' }}>{report.victory ? ene : Math.round(ene * 0.4)}</span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
