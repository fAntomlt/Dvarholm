import { useState } from 'react';
import { Clock, X } from 'lucide-react';
import { BUILDINGS, HUSBANDRY } from '../engine/catalog';
import { canAfford } from '../engine/simulation';
import type { BuildingType, RealmState, ResourceKey } from '../engine/types';

export type PlacingItem =
  | { kind: 'building'; buildingType: BuildingType; label: string }
  | { kind: 'plot'; label: string }
  | { kind: 'husbandry'; defId: string; label: string };

interface BuildMenuProps {
  state: RealmState;
  onSelectPlace: (item: PlacingItem) => void;
  onClose: () => void;
}

type BuildTab = 'settlement' | 'farming' | 'husbandry' | 'workshop' | 'military';

const RESOURCE_ICON: Record<ResourceKey, string> = {
  wood: '/assets/icons/res_wood.png',
  stone: '/assets/icons/res_stone.png',
  food: '/assets/icons/res_food.png',
  gold: '/assets/icons/res_gold.png',
  iron: '/assets/icons/res_iron.png',
  firewood: '/assets/icons/res_firewood.png',
  herbs: '/assets/icons/res_herbs.png',
};

const BUILDING_PREVIEW: Record<BuildingType, string> = {
  keep: '/assets/sprites/keep.png',
  forge: '/assets/sprites/forge.png',
  windmill: '/assets/sprites/windmill.png',
  farmhouse: '/assets/sprites/farmhouse.png',
  cottage: '/assets/sprites/cottage.png',
  lumber_camp: '/assets/sprites/lumber_camp.png',
  quarry: '/assets/sprites/quarry.png',
  granary: '/assets/sprites/granary.png',
  watchtower: '/assets/sprites/watchtower.png',
  barracks: '/assets/sprites/keep_lv1.png',
  training_grounds: '/assets/sprites/forge.png',
  infirmary: '/assets/sprites/farmhouse.png',
};

/** Hand-painted isometric sprite previews for husbandry pens & orchards */
function HusbandryThumb({ defId }: { defId: string }) {
  const spriteMap: Record<string, string> = {
    chicken_coop: '/assets/sprites/coop.png',
    apiary: '/assets/sprites/apiary.png',
    sheep_pasture: '/assets/sprites/pasture.png',
    apple_orchard: '/assets/sprites/orchard.png',
    vineyard: '/assets/sprites/vineyard.png',
  };
  return <img src={spriteMap[defId] ?? '/assets/sprites/orchard.png'} alt={defId} className="build-thumb-img" />;
}

/**
 * Non-modal Left Side Build Drawer (Law 10):
 * Keeps the valley map 100% visible & interactive underneath, using picture cards + icons!
 */
export function BuildMenu({ state, onSelectPlace, onClose }: BuildMenuProps) {
  const [tab, setTab] = useState<BuildTab>('settlement');

  const buildingList = Object.values(BUILDINGS).filter(
    (b) => b.buildable && b.buildCategory === tab,
  );

  return (
    <aside className="build-drawer">
      <div className="build-drawer-head">
        <span className="parchment-title" style={{ color: '#f5cf76' }}>
          Build
        </span>
        <button className="close-btn" style={{ color: '#e6d1aa' }} onClick={onClose} title="Close">
          <X size={16} />
        </button>
      </div>

      {/* Icon-compact Category Tabs */}
      <div className="build-tabs">
        {(
          [
            ['settlement', 'Town'],
            ['farming', 'Farms'],
            ['husbandry', 'Pens'],
            ['workshop', 'Craft'],
            ['military', 'Army'],
          ] as [BuildTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            className={`build-tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="build-drawer-list">
        {tab === 'farming' && (
          <button
            className="build-visual-card"
            disabled={!canAfford(state.resources, { wood: 60, stone: 20, gold: 55 })}
            onClick={() => onSelectPlace({ kind: 'plot', label: 'Farm Plot' })}
            title="Till a new Farm Plot for 15 medieval crops"
          >
            <img src="/assets/sprites/plot_empty.png" alt="Farm Plot" className="build-thumb-img" />
            <div className="build-card-meta">
              <div className="build-card-title">Farm Plot</div>
              <div className="build-cost-strip">
                <span className={state.resources.wood < 60 ? 'missing-val' : ''}>
                  <img src={RESOURCE_ICON.wood} alt="" /> 60
                </span>
                <span className={state.resources.stone < 20 ? 'missing-val' : ''}>
                  <img src={RESOURCE_ICON.stone} alt="" /> 20
                </span>
                <span className={state.resources.gold < 55 ? 'missing-val' : ''}>
                  <img src={RESOURCE_ICON.gold} alt="" /> 55
                </span>
              </div>
            </div>
          </button>
        )}

        {tab === 'husbandry'
          ? Object.values(HUSBANDRY).map((def) => {
              const ok = canAfford(state.resources, def.buyCost);
              const buildSec = Math.max(45, Math.round(def.cycleSeconds * 0.25));
              return (
                <button
                  key={def.id}
                  className="build-visual-card"
                  disabled={!ok}
                  onClick={() =>
                    onSelectPlace({ kind: 'husbandry', defId: def.id, label: def.name })
                  }
                  title={`${def.name}: +${def.yieldAmount} ${def.yieldResource} / ${Math.round(def.cycleSeconds / 60)}m`}
                >
                  <HusbandryThumb defId={def.id} />
                  <div className="build-card-meta">
                    <div className="build-card-title">{def.name}</div>
                    <div className="build-yield-line">
                      <img src={RESOURCE_ICON[def.yieldResource]} alt="" /> +{def.yieldAmount}
                      <span className="build-time-tag">
                        <Clock size={10} /> {buildSec}s
                      </span>
                    </div>
                    <div className="build-cost-strip">
                      {Object.entries(def.buyCost).map(([k, v]) => {
                        const key = k as ResourceKey;
                        const low = state.resources[key] < (v ?? 0);
                        return (
                          <span key={k} className={low ? 'missing-val' : ''}>
                            <img src={RESOURCE_ICON[key]} alt="" /> {v}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </button>
              );
            })
          : buildingList.map((def) => {
              const count = state.buildings.filter((b) => b.type === def.type).length;
              const atCap = count >= def.maxCount;
              const ok = !atCap && canAfford(state.resources, def.baseUpgradeCost);
              return (
                <button
                  key={def.type}
                  className="build-visual-card"
                  disabled={!ok}
                  onClick={() =>
                    onSelectPlace({
                      kind: 'building',
                      buildingType: def.type,
                      label: def.name,
                    })
                  }
                  title={`${def.name} (${count}/${def.maxCount}) — ${def.subtitle}`}
                >
                  <img
                    src={BUILDING_PREVIEW[def.type]}
                    alt={def.name}
                    className="build-thumb-img"
                  />
                  <div className="build-card-meta">
                    <div className="build-card-title">
                      {def.name}{' '}
                      <span className="build-count-mini">
                        {count}/{def.maxCount}
                      </span>
                    </div>
                    <div className="build-yield-line">
                      {def.housingBonus ? (
                        <span style={{ color: '#9ef28d' }}>+{def.housingBonus} Pop</span>
                      ) : (
                        Object.entries(def.productionPerHour).map(([k, v]) => (
                          <span key={k}>
                            <img src={RESOURCE_ICON[k as ResourceKey]} alt="" /> +{v}/h
                          </span>
                        ))
                      )}
                      <span className="build-time-tag">
                        <Clock size={10} /> {def.baseUpgradeSeconds}s
                      </span>
                    </div>
                    <div className="build-cost-strip">
                      {Object.entries(def.baseUpgradeCost).map(([k, v]) => {
                        const key = k as ResourceKey;
                        const low = state.resources[key] < (v ?? 0);
                        return (
                          <span key={k} className={low ? 'missing-val' : ''}>
                            <img src={RESOURCE_ICON[key]} alt="" /> {v}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </button>
              );
            })}
      </div>
    </aside>
  );
}
