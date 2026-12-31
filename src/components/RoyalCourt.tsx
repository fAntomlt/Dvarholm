import { useEffect, useRef, useState } from 'react';
import { Clock, Dices, Flame, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { ARTISANAL_RECIPES } from '../engine/catalog';
import { canAfford } from '../engine/simulation';
import type { ArtisanalKey, RealmState, ResourceKey } from '../engine/types';

interface RoyalCourtProps {
  state: RealmState;
  now: number;
  onDiceSettle: (goldDelta: number) => void;
  onStartCraft: (recipeId: ArtisanalKey) => void;
  onClaimCraft: (jobId: string, recipeId: ArtisanalKey) => void;
  onClose: () => void;
}

type TavernTab = 'dice' | 'kitchen';

const RESOURCE_ICON: Record<ResourceKey, string> = {
  wood: '/assets/icons/res_wood.png',
  stone: '/assets/icons/res_stone.png',
  food: '/assets/icons/res_food.png',
  gold: '/assets/icons/res_gold.png',
  iron: '/assets/icons/res_iron.png',
  firewood: '/assets/icons/res_firewood.png',
  herbs: '/assets/icons/res_herbs.png',
};

function DieFace({ value, rolling }: { value: number; rolling: boolean }) {
  const pips: Record<number, [number, number][]> = {
    1: [[24, 24]],
    2: [[14, 14], [34, 34]],
    3: [[14, 14], [24, 24], [34, 34]],
    4: [[14, 14], [34, 14], [14, 34], [34, 34]],
    5: [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]],
    6: [[14, 12], [34, 12], [14, 24], [34, 24], [14, 36], [34, 36]],
  };
  return (
    <svg viewBox="0 0 48 48" className={`die-svg ${rolling ? 'die-rolling' : ''}`}>
      <rect x="3" y="3" width="42" height="42" rx="7" fill="#f5e9ce" stroke="#755324" strokeWidth="2.5" />
      {(pips[value] ?? pips[1]).map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="3.8" fill="#2a1a0d" />
      ))}
    </svg>
  );
}

function RecipeIcon({ id }: { id: ArtisanalKey }) {
  const iconMap: Record<ArtisanalKey, string> = {
    bread: '/assets/icons/rec_bread.png',
    ale: '/assets/icons/rec_ale.png',
    salve: '/assets/icons/rec_salve.png',
  };
  return (
    <img
      src={iconMap[id]}
      alt={id}
      className="bp-svg-icon"
      style={{ objectFit: 'contain' }}
    />
  );
}

/** Animated Medieval Tavern Croupier & Dice Table + Animated Medieval Cook & Hearth Kitchen */
export function RoyalCourt({
  state,
  now,
  onDiceSettle,
  onStartCraft,
  onClaimCraft,
  onClose,
}: RoyalCourtProps) {
  const [tab, setTab] = useState<TavernTab>('dice');
  const [wager, setWager] = useState(15);
  const [rolling, setRolling] = useState(false);
  const [playerDice, setPlayerDice] = useState<[number, number]>([4, 5]);
  const [houseDice, setHouseDice] = useState<[number, number]>([3, 4]);
  const [diceOutcome, setDiceOutcome] = useState<string | null>(null);
  const rollTimerRef = useRef<number | null>(null);
  const rollingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (rollTimerRef.current) window.clearInterval(rollTimerRef.current);
      rollingRef.current = false;
    };
  }, []);

  const handleRollDice = () => {
    if (rollingRef.current || rolling || state.resources.gold < wager) return;
    rollingRef.current = true;
    setRolling(true);
    setDiceOutcome(null);
    sfx.playBellows();

    let ticks = 0;
    rollTimerRef.current = window.setInterval(() => {
      ticks++;
      setPlayerDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
      setHouseDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
      if (ticks >= 10) {
        if (rollTimerRef.current) window.clearInterval(rollTimerRef.current);
        rollTimerRef.current = null;
        rollingRef.current = false;
        const p1 = 1 + Math.floor(Math.random() * 6);
        const p2 = 1 + Math.floor(Math.random() * 6);
        const h1 = 1 + Math.floor(Math.random() * 6);
        const h2 = 1 + Math.floor(Math.random() * 6);
        setPlayerDice([p1, p2]);
        setHouseDice([h1, h2]);
        setRolling(false);

        const pSum = p1 + p2;
        const hSum = h1 + h2;
        if (pSum > hSum) {
          sfx.playFanfare();
          onDiceSettle(wager);
          setDiceOutcome(`+${wager}g`);
        } else if (pSum < hSum) {
          sfx.playAnvilStrike(0, false);
          onDiceSettle(-wager);
          setDiceOutcome(`-${wager}g`);
        } else {
          sfx.playHarvest();
          setDiceOutcome('Push');
        }
      }
    }, 65);
  };

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(820px, 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Hand-Painted Animated Croupier / Royal Cook Portrait */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src={tab === 'dice' ? '/assets/portraits/croupier.jpg' : '/assets/portraits/cook.jpg'}
              alt={tab === 'dice' ? 'Tavern Croupier' : 'Royal Cook'}
              className={`ck-portrait-img ${rolling ? 'excited' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">
              {tab === 'dice' ? 'Tavern Croupier' : 'Royal Cook'}
            </div>
            <div className="ck-portrait-role">
              {tab === 'dice' ? 'High-Low Dice' : 'Kitchen & Brewery'}
            </div>
          </div>
        </div>

        {/* RIGHT STAGE: Clean Tabbed Dice Table & Kitchen Recipes */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/ui_court.png" alt="Tavern" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>Royal Tavern</span>
            <div className="ck-inline-tabs">
              <button
                className={`ck-mini-tab ${tab === 'dice' ? 'active' : ''}`}
                onClick={() => setTab('dice')}
              >
                <Dices size={12} /> Dice
              </button>
              <button
                className={`ck-mini-tab ${tab === 'kitchen' ? 'active' : ''}`}
                onClick={() => setTab('kitchen')}
              >
                <Flame size={12} /> Kitchen
              </button>
            </div>
            <button className="close-btn" style={{ color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          {tab === 'dice' ? (
            <div className="tavern-scene" style={{ flex: 1, justifyContent: 'center' }}>
              <div className="dice-arena" style={{ width: '100%' }}>
                <div className="dice-side">
                  <span className="forge-section-label">You ({playerDice[0] + playerDice[1]})</span>
                  <div className="dice-pair">
                    <DieFace value={playerDice[0]} rolling={rolling} />
                    <DieFace value={playerDice[1]} rolling={rolling} />
                  </div>
                </div>
                <div className="dice-vs">{diceOutcome ?? 'VS'}</div>
                <div className="dice-side">
                  <span className="forge-section-label">House ({houseDice[0] + houseDice[1]})</span>
                  <div className="dice-pair">
                    <DieFace value={houseDice[0]} rolling={rolling} />
                    <DieFace value={houseDice[1]} rolling={rolling} />
                  </div>
                </div>
              </div>

              <div className="wager-row">
                {[15, 40, 80].map((amt) => (
                  <button
                    key={amt}
                    className={`parchment-btn ${wager === amt ? 'gold' : ''}`}
                    disabled={rolling}
                    onClick={() => setWager(amt)}
                  >
                    <img src={RESOURCE_ICON.gold} alt="" style={{ width: 14, height: 14 }} /> {amt}
                  </button>
                ))}
                <button
                  className="parchment-btn gold"
                  style={{ padding: '8px 24px' }}
                  disabled={rolling || state.resources.gold < wager}
                  onClick={handleRollDice}
                >
                  <Dices size={15} /> {rolling ? 'Rolling...' : 'Roll Dice'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Distinct Hearth Menu Section */}
              <div className="ck-trade-section buy">
                <div className="ck-section-heading">
                  <Flame size={13} color="#ffd570" />
                  <span>Hearth Recipes</span>
                  <small>Click a recipe to start brewing</small>
                </div>
                <div className="kitchen-grid" style={{ width: '100%', gridTemplateColumns: '1fr' }}>
                  {Object.values(ARTISANAL_RECIPES).map((rec) => {
                    const owned = state.artisanal?.[rec.id] ?? 0;
                    const ok =
                      canAfford(state.resources, rec.cost) && (state.craftingQueue?.length ?? 0) < 3;
                    return (
                      <button
                        key={rec.id}
                        className="build-visual-card"
                        disabled={!ok}
                        onClick={() => {
                          sfx.playHarvest();
                          onStartCraft(rec.id);
                        }}
                      >
                        <RecipeIcon id={rec.id} />
                        <div className="build-card-meta">
                          <div className="build-card-title">
                            {rec.name} <span className="build-count-mini">×{owned}</span>
                          </div>
                          <div className="build-yield-line">
                            <img src={RESOURCE_ICON.gold} alt="" /> {rec.baseSellGold}g
                            <span className="build-time-tag">
                              <Clock size={10} /> {rec.craftSeconds}s
                            </span>
                          </div>
                          <div className="build-cost-strip">
                            {Object.entries(rec.cost).map(([k, v]) => {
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
              </div>

              {/* Distinct Active Kettle Queue Section */}
              <div className="kitchen-queue-panel">
                <div className="ck-section-heading" style={{ marginBottom: 6 }}>
                  <Clock size={13} color="#9fc995" />
                  <span>Active Kettle Queue</span>
                  <small>{(state.craftingQueue ?? []).length} / 3 slots</small>
                </div>
                {(state.craftingQueue ?? []).length === 0 ? (
                  <div style={{ fontSize: 11, color: '#9c8669', textAlign: 'center', padding: '6px 0' }}>
                    Kettles are idle — pick a recipe above.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(state.craftingQueue ?? []).map((j) => {
                      const total = Math.max(1, j.endsAt - j.startedAt);
                      const remMs = Math.max(0, j.endsAt - now);
                      const done = remMs <= 0;
                      const rem = Math.ceil(remMs / 1000);
                      const pct = Math.min(100, ((total - remMs) / total) * 100);
                      return (
                        <div key={j.id} className="kitchen-queue-item">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <RecipeIcon id={j.recipeId} />
                            <span style={{ flex: 1, fontSize: 12, fontWeight: 700, color: '#f2e0be' }}>
                              {ARTISANAL_RECIPES[j.recipeId].name}
                            </span>
                            {done ? (
                              <button
                                className="parchment-btn gold"
                                style={{ padding: '4px 12px', fontSize: 11 }}
                                onClick={() => {
                                  sfx.playFanfare();
                                  onClaimCraft(j.id, j.recipeId);
                                }}
                              >
                                Take
                              </button>
                            ) : (
                              <strong style={{ color: '#e6c373', fontSize: 12 }}>{rem}s</strong>
                            )}
                          </div>
                          <div className="queue-bar" style={{ height: 5, marginTop: 4 }}>
                            <div
                              className="queue-bar-fill"
                              style={{ width: `${pct}%`, background: done ? '#f5cb5c' : '#8db87d' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
