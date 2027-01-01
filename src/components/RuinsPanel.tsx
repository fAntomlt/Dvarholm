import { ArrowLeft, Clock, Hammer, Minus, Plus, Users } from 'lucide-react';
import { getAssignedWorkersTotal } from '../engine/simulation';
import type { RealmState } from '../engine/types';

interface RuinsPanelProps {
  state: RealmState;
  territoryId: string;
  now: number;
  onSetWorkers: (territoryId: string, count: number) => void;
  onReturn: () => void;
}

function fmtDur(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

/**
 * Reworked Creative Left-Side Ruins Restoration Panel.
 * Features ruined architecture artwork, interactive villager allocation stepper,
 * live restoration progress gauge, and full-width Return button.
 */
export function RuinsPanel({
  state,
  territoryId,
  now,
  onSetWorkers,
  onReturn,
}: RuinsPanelProps) {
  const conquest = state.conquest;
  const terr = conquest?.territories.find((t) => t.id === territoryId);
  if (!conquest || !terr) return null;

  const job = terr.ruinsClearJob;
  const curWorkers = job?.villagersSent ?? 0;
  const fromCityId = job?.fromCityId ?? conquest.activeCityId;
  const fromCity = conquest.cities[fromCityId];
  const isFromActive = fromCityId === conquest.activeCityId;
  const fromPop = fromCity ? (isFromActive ? state.population : fromCity.population) : 0;
  const assignedInFrom = fromCity
    ? isFromActive
      ? getAssignedWorkersTotal(state)
      : fromCity.buildings.reduce(
          (s, b) => s + b.assignedWorkers + (b.repairJob?.workersAssigned ?? 0),
          0,
        )
    : 0;
  const maxAddable = Math.max(0, Math.min(fromPop - assignedInFrom, fromPop - 2));
  const totalMs = job ? Math.max(1, job.endsAt - job.startedAt) : 1;
  const elapsedMs = job ? Math.max(0, Math.min(totalMs, now - job.startedAt)) : 0;
  const remainingMs = job ? Math.max(0, job.endsAt - now) : 0;
  const pct = job ? Math.round((elapsedMs / totalMs) * 100) : 0;

  return (
    <aside className="siege-side-panel ruins-side-panel">
      {/* Illustrated Ruins Banner */}
      <div className="ruins-hero-banner">
        <img src="/assets/world/biome_ruins.jpg" alt="" className="ruins-hero-bg" />
        <div className="ruins-hero-scrim">
          <img src="/assets/sprites/building_ruins.png" alt="Ruins" className="ruins-hero-sprite" />
          <div>
            <div className="ruins-hero-title">{terr.name}</div>
            <div className="ruins-hero-sub">Restoration Site</div>
          </div>
        </div>
      </div>

      <div className="ruins-flavor-card">
        <img src="/assets/icons/tool_hammer.png" alt="" style={{ width: 22, height: 22, flexShrink: 0 }} />
        <span>
          Shattered walls and rubble cover these streets. Dispatch idle villagers to clear the wreckage and raise a new Keep.
        </span>
      </div>

      {/* Interactive Villager Crew Allocation */}
      <div className="ruins-worker-card">
        <div className="ruins-worker-head">
          <span><Users size={13} color="#9de892" /> Restoration Crew</span>
          <strong style={{ color: '#ffe5a3' }}>{curWorkers} Assigned</strong>
        </div>
        <div className="custom-stepper">
          <button
            className="custom-step-btn"
            disabled={curWorkers <= 0}
            onClick={() => onSetWorkers(territoryId, curWorkers - 1)}
          >
            <Minus size={14} />
          </button>
          <span className="custom-step-val">{curWorkers}</span>
          <button
            className="custom-step-btn"
            disabled={maxAddable <= 0}
            onClick={() => onSetWorkers(territoryId, curWorkers + 1)}
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="ruins-worker-sub">
          {maxAddable > 0
            ? `${maxAddable} idle villager${maxAddable === 1 ? '' : 's'} ready to help`
            : 'No idle villagers available right now'}
        </div>
      </div>

      {/* Live Restoration Progress Gauge */}
      <div className="ruins-progress-box">
        <div className="ruins-progress-head">
          <span><Hammer size={12} color="#f5cb5c" /> Clearing Progress</span>
          <strong>{curWorkers > 0 ? `${pct}%` : 'Awaiting Crew'}</strong>
        </div>
        <div className="siege-overall-bar" style={{ height: 10 }}>
          <div
            className="siege-overall-fill"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, #b07a28, #f5cb5c)',
            }}
          />
        </div>
        <div className="ruins-progress-foot">
          <span>
            <Clock size={11} /> {job ? `${fmtDur(remainingMs)} remaining` : 'Add villagers above to begin'}
          </span>
          {curWorkers > 0 && <span>{curWorkers} working</span>}
        </div>
      </div>

      {/* Full-Width Return Button */}
      <div className="siege-side-actions">
        <button
          className="parchment-btn gold"
          style={{ width: '100%', justifyContent: 'center', fontSize: 12.5, padding: '9px 14px' }}
          onClick={onReturn}
        >
          <ArrowLeft size={14} /> Return
        </button>
      </div>
    </aside>
  );
}
