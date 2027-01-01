import { useState } from 'react';
import { Minus, Plus, Users, X } from 'lucide-react';
import { getPopulationCap } from '../engine/simulation';
import type { RealmState } from '../engine/types';

interface CityTransferPanelProps {
  state: RealmState;
  onTransfer: (fromCityId: string, toCityId: string, count: number) => void;
  onClose: () => void;
}

/**
 * Dedicated On-Screen Villager Transfer Panel.
 * Lets the player pull idle villagers from ANY other owned city into the currently active city.
 * Defaults to 0 when no idle villagers are available and uses custom +/- stepper buttons.
 */
export function CityTransferPanel({ state, onTransfer, onClose }: CityTransferPanelProps) {
  const conquest = state.conquest;
  const [counts, setCounts] = useState<Record<string, number>>({});
  if (!conquest) return null;

  const activeId = conquest.activeCityId;
  const activeCity = conquest.cities[activeId];
  const destCap = activeCity ? getPopulationCap(activeCity.buildings) : 0;
  const destSpace = Math.max(0, destCap - (activeCity?.population ?? 0));
  const sources = Object.values(conquest.cities).filter((c) => c.territoryId !== activeId);

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div className="transfer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ck-options-header" style={{ marginBottom: 10 }}>
          <Users size={18} color="#f5cb5c" />
          <span className="forge-title" style={{ fontSize: 15 }}>
            Transfer Villagers to {activeCity?.name ?? 'Current City'}
          </span>
          <button className="close-btn" style={{ color: '#e6d3b3', marginLeft: 'auto' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="transfer-sub-row">
          <span>Housing in {activeCity?.name}:</span>
          <strong>
            {activeCity?.population ?? 0} / {destCap} ({destSpace} bed{destSpace === 1 ? '' : 's'} free)
          </strong>
        </div>

        <div className="transfer-list">
          {sources.length === 0 ? (
            <div className="conquest-empty-box">You have no other cities to transfer villagers from.</div>
          ) : (
            sources.map((src) => {
              const assigned = src.buildings.reduce(
                (s, b) => s + b.assignedWorkers + (b.repairJob?.workersAssigned ?? 0),
                0,
              );
              const idle = Math.max(0, src.population - assigned);
              const maxMove = Math.max(0, Math.min(idle, src.population - 2, destSpace));
              const cur = Math.min(counts[src.territoryId] ?? 0, maxMove);
              return (
                <div key={src.territoryId} className="transfer-row">
                  <div className="transfer-row-info">
                    <strong>{src.name}</strong>
                    <span>
                      {maxMove > 0
                        ? `${idle} idle villager${idle === 1 ? '' : 's'} available (${src.population} total)`
                        : destSpace <= 0
                          ? 'No free housing beds here'
                          : `No idle villagers (${assigned}/${src.population} working)`}
                    </span>
                  </div>
                  <div className="custom-stepper compact">
                    <button
                      className="custom-step-btn"
                      disabled={cur <= 0}
                      onClick={() => setCounts((p) => ({ ...p, [src.territoryId]: Math.max(0, cur - 1) }))}
                    >
                      <Minus size={12} />
                    </button>
                    <span className="custom-step-val">{cur}</span>
                    <button
                      className="custom-step-btn"
                      disabled={cur >= maxMove}
                      onClick={() => setCounts((p) => ({ ...p, [src.territoryId]: Math.min(maxMove, cur + 1) }))}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <button
                    className="parchment-btn gold"
                    style={{ fontSize: 11, padding: '5px 12px' }}
                    disabled={cur <= 0}
                    onClick={() => {
                      onTransfer(src.territoryId, activeId, cur);
                      setCounts((p) => ({ ...p, [src.territoryId]: 0 }));
                    }}
                  >
                    Transfer
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
