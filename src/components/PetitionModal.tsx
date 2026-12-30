import { useRef, useState } from 'react';
import { Dices, ShieldCheck, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { canAfford } from '../engine/simulation';
import type { ForgedItem, RealmState, ResourceBag, ResourceKey } from '../engine/types';

interface PetitionModalProps {
  state: RealmState;
  encounterIdx: number;
  onResolve: (payload: {
    resourceDelta?: Partial<ResourceBag>;
    moraleDelta?: number;
    awardItem?: ForgedItem;
    removeItemId?: string;
    resultTitle: string;
    resultSubtitle?: string;
    resultTone?: 'gold' | 'good' | 'warn' | 'epic';
  }) => void;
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

interface EncounterDef {
  id: string;
  visitor: string;
  role: string;
  story: string;
  accent: string;
  hatColor: string;
  safeTitle: string;
  safeCost?: Partial<ResourceBag>;
  safePreview: Partial<ResourceBag>;
  safeMorale?: number;
  gambleTitle: string;
  gambleCost?: Partial<ResourceBag>;
  winChance: number;
  winPreview: Partial<ResourceBag>;
  winMorale?: number;
  winItemLabel?: string;
  losePreview: Partial<ResourceBag>;
  loseMorale?: number;
  safeResult: () => {
    resourceDelta?: Partial<ResourceBag>;
    moraleDelta?: number;
    resultTitle: string;
    resultSubtitle?: string;
    resultTone: 'gold' | 'good' | 'warn' | 'epic';
  };
  winResult: () => {
    resourceDelta?: Partial<ResourceBag>;
    moraleDelta?: number;
    awardItem?: ForgedItem;
    resultTitle: string;
    resultSubtitle?: string;
    resultTone: 'gold' | 'good' | 'warn' | 'epic';
  };
  loseResult: (state: RealmState) => {
    resourceDelta?: Partial<ResourceBag>;
    moraleDelta?: number;
    resultTitle: string;
    resultSubtitle?: string;
    resultTone: 'gold' | 'good' | 'warn' | 'epic';
  };
}

const ENCOUNTERS: EncounterDef[] = [
  {
    id: 'border_peddler',
    visitor: 'Border Peddler',
    role: 'Relic Trader',
    story:
      '"My lord, I salvaged a sealed war-chest from the ruined pass. Collect my gate toll — or gamble 45 Gold on what lies inside!"',
    accent: '#8a4a24',
    hatColor: '#c9933b',
    safeTitle: 'Collect Gate Toll',
    safePreview: { gold: 15 },
    gambleTitle: 'Buy Sealed Chest',
    gambleCost: { gold: 45 },
    winChance: 0.58,
    winPreview: { gold: -45 },
    winItemLabel: 'Gilded Warblade (85g)',
    losePreview: { gold: -45 },
    safeResult: () => ({
      resourceDelta: { gold: 15 },
      resultTitle: 'Gate Toll Collected',
      resultSubtitle: 'Border Peddler paid passage',
      resultTone: 'gold',
    }),
    winResult: () => ({
      resourceDelta: { gold: -45 },
      awardItem: {
        id: `relic-${Date.now()}`,
        blueprintId: 'steel_longsword',
        name: 'Gilded Warblade',
        category: 'weapon',
        quality: 'masterwork',
        quench: 'oil',
        power: 38,
        sellGold: 85,
        forgedAt: Date.now(),
      },
      resultTitle: 'Relic Chest Opened!',
      resultSubtitle: 'Found Masterwork Gilded Warblade',
      resultTone: 'epic',
    }),
    loseResult: () => ({
      resourceDelta: { gold: -45 },
      resultTitle: 'Chest Was Empty!',
      resultSubtitle: 'Only rusted iron scraps inside',
      resultTone: 'warn',
    }),
  },
  {
    id: 'frost_herbalist',
    visitor: 'Mist Herbalist',
    role: 'Apothecary',
    story:
      '"Highland herbs bloom only once a frost. Trade rations for my satchel — or let me distill your herbs into a royal tonic."',
    accent: '#2c6b4d',
    hatColor: '#1f4a35',
    safeTitle: 'Trade Rations',
    safeCost: { food: 30 },
    safePreview: { herbs: 8 },
    gambleTitle: 'Distill Royal Tonic',
    gambleCost: { herbs: 12 },
    winChance: 0.55,
    winPreview: { gold: 45, herbs: 10 },
    winMorale: 4,
    losePreview: { herbs: -12 },
    loseMorale: -5,
    safeResult: () => ({
      resourceDelta: { food: -30, herbs: 8 },
      resultTitle: 'Herbs Purchased',
      resultSubtitle: 'Traded rations with the Herbalist',
      resultTone: 'good',
    }),
    winResult: () => ({
      resourceDelta: { gold: 45, herbs: 10 },
      moraleDelta: 4,
      resultTitle: 'Royal Tonic Succeeded!',
      resultSubtitle: 'Nobles paid handsomely for the elixir',
      resultTone: 'epic',
    }),
    loseResult: () => ({
      resourceDelta: { herbs: -12 },
      moraleDelta: -5,
      resultTitle: 'Alembic Shattered',
      resultSubtitle: 'Bitter fumes soured the hall',
      resultTone: 'warn',
    }),
  },
  {
    id: 'iron_knight',
    visitor: 'Errant Knight',
    role: 'Oathsworn',
    story:
      '"Our bridge to the ridge mine collapsed. Spare timber to mend it for Iron — or fund my expedition into the deep vein!"',
    accent: '#4a5568',
    hatColor: '#718096',
    safeTitle: 'Grant Timber',
    safeCost: { wood: 40 },
    safePreview: { iron: 10 },
    safeMorale: 2,
    gambleTitle: 'Fund Deep Vein Quest',
    gambleCost: { gold: 40, iron: 10 },
    winChance: 0.55,
    winPreview: { gold: 75, iron: 18 },
    winMorale: 4,
    losePreview: { gold: -40, iron: -10 },
    safeResult: () => ({
      resourceDelta: { wood: -40, iron: 10 },
      moraleDelta: 2,
      resultTitle: 'Bridge Repaired',
      resultSubtitle: 'Knight delivered ridge Iron',
      resultTone: 'good',
    }),
    winResult: () => ({
      resourceDelta: { gold: 75, iron: 18 },
      moraleDelta: 4,
      resultTitle: 'Deep Vein Victory!',
      resultSubtitle: 'Knight returned laden with treasure',
      resultTone: 'epic',
    }),
    loseResult: () => ({
      resourceDelta: { gold: -40, iron: -10 },
      resultTitle: 'Expedition Repelled',
      resultSubtitle: 'Bandits drove the knight back',
      resultTone: 'warn',
    }),
  },
  {
    id: 'river_smuggler',
    visitor: 'River Smuggler',
    role: 'Contraband',
    story:
      '"My barge ran aground at dusk. Seize my deck cargo cleanly — or share supplies and split the hidden hold below!"',
    accent: '#59336e',
    hatColor: '#3a1e4a',
    safeTitle: 'Seize Deck Cargo',
    safePreview: { wood: 18, stone: 12 },
    gambleTitle: 'Split Hidden Hold',
    gambleCost: { food: 50 },
    winChance: 0.58,
    winPreview: { gold: 55, food: 35 },
    losePreview: { food: -50 },
    loseMorale: -4,
    safeResult: () => ({
      resourceDelta: { wood: 18, stone: 12 },
      resultTitle: 'Contraband Seized',
      resultSubtitle: 'Claimed timber & stone from barge',
      resultTone: 'good',
    }),
    winResult: () => ({
      resourceDelta: { gold: 55, food: 35 },
      resultTitle: 'Hidden Hold Jackpot!',
      resultSubtitle: 'Smuggler honored the split',
      resultTone: 'epic',
    }),
    loseResult: () => ({
      resourceDelta: { food: -50 },
      moraleDelta: -4,
      resultTitle: 'Smuggler Ambush!',
      resultSubtitle: 'Barge fled with your supplies',
      resultTone: 'warn',
    }),
  },
];

function ResourceRow({ bag, sign }: { bag?: Partial<ResourceBag>; sign?: '+' | '-' }) {
  if (!bag) return null;
  const entries = (Object.entries(bag) as [ResourceKey, number][]).filter(([, v]) => v !== 0);
  if (entries.length === 0) return null;
  return (
    <div className="ck-icon-row">
      {entries.map(([k, v]) => {
        const isNeg = sign === '-' || v < 0;
        const abs = Math.abs(v);
        return (
          <span key={k} className={`ck-res-chip ${isNeg ? 'neg' : 'pos'}`}>
            <img src={RES_ICON[k]} alt={k} />
            {isNeg ? `-${abs}` : `+${abs}`}
          </span>
        );
      })}
    </div>
  );
}

/** Crusader-Kings Split Event Stage: Expressive Animated NPC Portrait + Story Quote + Clear Cost/Win/Fail Options */
export function PetitionModal({ state, encounterIdx, onResolve, onClose }: PetitionModalProps) {
  const resolvedRef = useRef(false);
  const [hoverMood, setHoverMood] = useState<'idle' | 'safe' | 'risky'>('idle');
  const enc = ENCOUNTERS[encounterIdx % ENCOUNTERS.length];
  const canSafe = !enc.safeCost || canAfford(state.resources, enc.safeCost);
  const canGamble = !enc.gambleCost || canAfford(state.resources, enc.gambleCost);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="ck-split-window" style={{ width: 'min(740px, 95vw)' }} onClick={(e) => e.stopPropagation()}>
        {/* LEFT STAGE: Hand-Painted Animated Petitioner Portrait (reacts to hovered choice!) */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src={
                enc.id === 'border_peddler'
                  ? '/assets/portraits/peddler.jpg'
                  : enc.id === 'frost_herbalist'
                    ? '/assets/portraits/herbalist.jpg'
                    : enc.id === 'iron_knight'
                      ? '/assets/portraits/knight.jpg'
                      : '/assets/portraits/smuggler.jpg'
              }
              alt={enc.visitor}
              className={`ck-portrait-img ${hoverMood === 'risky' ? 'excited' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">{enc.visitor}</div>
            <div className="ck-portrait-role">{enc.role}</div>
          </div>
        </div>

        {/* RIGHT STAGE: Story Quote + Clearly Labeled Cost / Gain / Risk Options */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_court.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>Royal Audience</span>
            <button className="close-btn" style={{ marginLeft: 'auto', color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          <div className="ck-story-quote">{enc.story}</div>

          <div className="ck-choice-list">
            {/* Safe Option Card */}
            <button
              className="ck-choice-card"
              disabled={!canSafe}
              onMouseEnter={() => setHoverMood('safe')}
              onMouseLeave={() => setHoverMood('idle')}
              onClick={() => {
                if (resolvedRef.current) return;
                resolvedRef.current = true;
                sfx.playCoin();
                onResolve(enc.safeResult());
              }}
            >
              <div className="ck-choice-top">
                <ShieldCheck size={16} color="#8fe87e" />
                <strong>{enc.safeTitle}</strong>
                <span className="ck-chance-tag safe">Guaranteed</span>
              </div>
              <div className="ck-outcome-grid">
                {enc.safeCost && (
                  <div className="ck-labeled-row">
                    <span className="ck-row-label neg">Give:</span>
                    <ResourceRow bag={enc.safeCost} sign="-" />
                  </div>
                )}
                <div className="ck-labeled-row">
                  <span className="ck-row-label pos">Receive:</span>
                  <ResourceRow bag={enc.safePreview} sign="+" />
                  {enc.safeMorale && (
                    <span className="ck-res-chip pos">
                      <img src="/assets/icons/res_morale.png" alt="Morale" />+{enc.safeMorale}
                    </span>
                  )}
                </div>
              </div>
            </button>

            {/* Chance / Risky Option Card */}
            <button
              className="ck-choice-card risky"
              disabled={!canGamble}
              onMouseEnter={() => setHoverMood('risky')}
              onMouseLeave={() => setHoverMood('idle')}
              onClick={() => {
                if (resolvedRef.current) return;
                resolvedRef.current = true;
                if (Math.random() < enc.winChance) {
                  sfx.playFanfare();
                  onResolve(enc.winResult());
                } else {
                  sfx.playAnvilStrike(0, false);
                  onResolve(enc.loseResult(state));
                }
              }}
            >
              <div className="ck-choice-top">
                <Dices size={16} color="#f5cf76" />
                <strong>{enc.gambleTitle}</strong>
                <span className="ck-chance-tag">{Math.round(enc.winChance * 100)}% Chance</span>
              </div>
              <div className="ck-outcome-grid">
                <div className="ck-labeled-row">
                  <span className="ck-row-label pos">Win:</span>
                  {enc.winItemLabel && (
                    <span className="ck-res-chip pos">
                      <img src="/assets/icons/ui_forge.png" alt="" />
                      {enc.winItemLabel}
                    </span>
                  )}
                  <ResourceRow bag={enc.winPreview} />
                  {enc.winMorale && (
                    <span className="ck-res-chip pos">
                      <img src="/assets/icons/res_morale.png" alt="Morale" />+{enc.winMorale}
                    </span>
                  )}
                </div>
                <div className="ck-labeled-row risk-row">
                  <span className="ck-row-label neg">Fail:</span>
                  <ResourceRow bag={enc.losePreview} sign="-" />
                  {enc.loseMorale && (
                    <span className="ck-res-chip neg">
                      <img src="/assets/icons/res_morale.png" alt="Morale" />
                      {enc.loseMorale}
                    </span>
                  )}
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
