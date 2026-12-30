import { useRef, useState } from 'react';
import { Flame, Home, UserPlus, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { SETTLER_FAMILIES } from '../engine/catalog';
import { canAfford, getPopulationCap } from '../engine/simulation';
import type { ActiveSettler, RealmState, ResourceBag, ResourceKey } from '../engine/types';

interface SettlerModalProps {
  state: RealmState;
  settler: ActiveSettler;
  onResolve: (action: 'welcome' | 'feast' | 'decline') => void;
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

function CostBagRow({
  bag,
  resources,
}: {
  bag: Partial<ResourceBag>;
  resources: ResourceBag;
}) {
  return (
    <>
      {Object.entries(bag).map(([k, v]) => {
        if (!v) return null;
        const rk = k as ResourceKey;
        const missing = resources[rk] < v;
        return (
          <span key={k} className={`ck-res-chip ${missing ? 'missing-val' : 'neg'}`}>
            <img src={RES_ICON[rk]} alt={k} />
            -{v}
          </span>
        );
      })}
    </>
  );
}

function RewardBagRow({ bag }: { bag: Partial<ResourceBag> }) {
  return (
    <>
      {Object.entries(bag).map(([k, v]) => {
        if (!v) return null;
        const rk = k as ResourceKey;
        return (
          <span key={k} className="ck-res-chip pos">
            <img src={RES_ICON[rk]} alt={k} />
            +{v}
          </span>
        );
      })}
    </>
  );
}

/** Crusader-Kings Split-Stage Settler Arrival Event Modal */
export function SettlerModal({ state, settler, onResolve, onClose }: SettlerModalProps) {
  const family = SETTLER_FAMILIES[settler.familyIdx % SETTLER_FAMILIES.length];
  const [hoverMood, setHoverMood] = useState<'idle' | 'welcome' | 'feast'>('idle');
  const resolvedRef = useRef(false);

  const housingCap = getPopulationCap(state.buildings);
  const openBeds = Math.max(0, housingCap - state.population);
  const willJoin = Math.min(openBeds, settler.settlersCount);
  const canFeast = canAfford(state.resources, family.feastCost);

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(740px, 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Oil-Painted Portrait + Settler Family Plate */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src={family.portrait}
              alt={family.name}
              className={`ck-portrait-img ${hoverMood === 'feast' ? 'excited' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">{family.name}</div>
            <div className="ck-portrait-role">{family.role}</div>
          </div>
        </div>

        {/* RIGHT STAGE: Story + Welcome / Welcome Feast / Turn Away */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <Home size={18} color="#8fe87e" />
            <span className="forge-title" style={{ fontSize: 15 }}>
              Settlers at the Gate
            </span>
            <span
              style={{
                marginLeft: 8,
                fontSize: 11,
                color: openBeds > 0 ? '#8fe87e' : '#f4cf6e',
                fontWeight: 700,
              }}
            >
              Housing: {state.population}/{housingCap}
            </span>
            <button
              className="close-btn"
              style={{ marginLeft: 'auto', color: '#e6d3b3' }}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>

          <div className="ck-story-quote">{family.story}</div>

          {openBeds === 0 && (
            <div
              style={{
                fontSize: 11,
                color: '#f4cf6e',
                marginBottom: 8,
                padding: '6px 10px',
                background: 'rgba(244,207,110,0.08)',
                borderLeft: '3px solid #d49d39',
              }}
            >
              All cottages are full — they can still share their arrival gift &amp; boost Morale, or
              build a Peasant Cottage for permanent beds!
            </div>
          )}

          <div className="ck-choice-list">
            {/* Option 1: Free Welcome */}
            <button
              className="ck-choice-card"
              onMouseEnter={() => setHoverMood('welcome')}
              onMouseLeave={() => setHoverMood('idle')}
              onClick={() => {
                if (resolvedRef.current) return;
                resolvedRef.current = true;
                sfx.playFanfare();
                onResolve('welcome');
              }}
            >
              <div className="ck-choice-top">
                <UserPlus size={16} color="#8fe87e" />
                <strong>Open the Gates &amp; Welcome</strong>
                <span className="ck-chance-tag safe">Free</span>
              </div>
              <div className="ck-outcome-grid">
                <div className="ck-labeled-row">
                  <span className="ck-row-label pos">Receive:</span>
                  {willJoin > 0 && (
                    <span className="ck-res-chip pos">+{willJoin} Villagers</span>
                  )}
                  <RewardBagRow bag={family.welcomeGift} />
                  <span className="ck-res-chip pos">
                    <img src="/assets/icons/res_morale.png" alt="Morale" />
                    +2
                  </span>
                </div>
              </div>
            </button>

            {/* Option 2: Host Welcome Hearth Feast */}
            <button
              className="ck-choice-card risky"
              disabled={!canFeast}
              onMouseEnter={() => setHoverMood('feast')}
              onMouseLeave={() => setHoverMood('idle')}
              onClick={() => {
                if (resolvedRef.current || !canFeast) return;
                resolvedRef.current = true;
                sfx.playFanfare();
                onResolve('feast');
              }}
            >
              <div className="ck-choice-top">
                <Flame size={16} color="#f5cf76" />
                <strong>Host a Welcome Hearth Feast</strong>
                <span className="ck-chance-tag">Generous</span>
              </div>
              <div className="ck-outcome-grid">
                <div className="ck-labeled-row">
                  <span className="ck-row-label neg">Give:</span>
                  <CostBagRow bag={family.feastCost} resources={state.resources} />
                </div>
                <div className="ck-labeled-row">
                  <span className="ck-row-label pos">Receive:</span>
                  {willJoin > 0 && (
                    <span className="ck-res-chip pos">+{willJoin} Villagers</span>
                  )}
                  <RewardBagRow bag={family.feastGift} />
                  <span className="ck-res-chip pos">
                    <img src="/assets/icons/res_morale.png" alt="Morale" />
                    +6
                  </span>
                </div>
              </div>
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
            <button
              className="parchment-btn"
              style={{ fontSize: 11, padding: '5px 12px', opacity: 0.85 }}
              onClick={() => {
                if (resolvedRef.current) return;
                resolvedRef.current = true;
                onResolve('decline');
              }}
            >
              Turn Away Politely
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
