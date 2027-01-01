import { useState } from 'react';
import { Clock, Scale, ShoppingBag, TrendingUp, X } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { ARTISANAL_RECIPES } from '../engine/catalog';
import type { ArtisanalKey, CaravanOffer, RealmState, ResourceKey } from '../engine/types';

interface CaravanModalProps {
  state: RealmState;
  caravan: NonNullable<RealmState['activeCaravan']>;
  now: number;
  refusedKeys: string[];
  onRefuseItem: (itemKey: string) => void;
  onHaggleSell: (kind: 'forged' | 'artisanal', id: string, multiplier: number, name: string, payout: number) => void;
  onBuyOffer: (offer: CaravanOffer) => void;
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

function OfferVisual({ offer }: { offer: CaravanOffer }) {
  if (offer.kind === 'resource' && offer.resource) {
    return <img src={RES_ICON[offer.resource]} alt={offer.label} style={{ width: 26, height: 26, objectFit: 'contain' }} />;
  }
  const src =
    offer.kind === 'worm'
      ? '/assets/icons/icon_worm.png'
      : offer.kind === 'lure'
        ? '/assets/icons/icon_lure.png'
        : '/assets/icons/icon_arrow.png';
  return <img src={src} alt={offer.label} style={{ width: 26, height: 26, objectFit: 'contain' }} />;
}

/** Crusader-Kings Split Caravan Stage: Randomized Gold-Only Stock (Materials + Supplies) & Risk-Weighted Barter */
export function CaravanModal({
  state,
  caravan,
  now,
  refusedKeys,
  onRefuseItem,
  onHaggleSell,
  onBuyOffer,
  onClose,
}: CaravanModalProps) {
  const [selected, setSelected] = useState<{
    kind: 'forged' | 'artisanal';
    id: string;
    name: string;
    baseGold: number;
  } | null>(null);
  const [markup, setMarkup] = useState(1.0);
  const [patience, setPatience] = useState(100);

  const remSec = Math.max(0, Math.ceil((caravan.departsAt - now) / 1000));
  const remLabel = `${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')}`;

  const pushPrice = () => {
    if (!selected || markup >= 1.35) return;
    // Risk scales by item value/tier & current markup — includes a small chance of instant walkout even on try #1!
    const valueFactor = selected.baseGold >= 70 ? 1.3 : selected.baseGold >= 40 ? 1.12 : 0.95;
    const markupSteps = Math.max(0, Math.round((markup - 1.0) / 0.07));
    const walkoutChance = Math.min(0.45, (0.065 + markupSteps * 0.065) * valueFactor);

    const instantWalkout = Math.random() < walkoutChance;
    const rawDrop = Math.round((14 + Math.random() * 44) * valueFactor);
    const nextP = instantWalkout ? 0 : Math.max(0, patience - rawDrop);

    if (nextP <= 0) {
      sfx.playAnvilStrike(0, false);
      setPatience(0);
      const itemKey = `${selected.kind}:${selected.id}`;
      onRefuseItem(itemKey);
      setSelected(null);
      return;
    }
    sfx.playCoin();
    setPatience(nextP);
    setMarkup((m) => Math.min(1.35, Number((m + 0.07).toFixed(2))));
  };

  const hasSellables =
    (Object.keys(ARTISANAL_RECIPES) as ArtisanalKey[]).some((k) => (state.artisanal?.[k] ?? 0) > 0) ||
    (state.inventory?.length ?? 0) > 0;

  return (
    <div className="forge-overlay" onClick={onClose}>
      <div
        className="ck-split-window"
        style={{ width: 'min(840px, 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT STAGE: Hand-Painted Animated Traveling Merchant Portrait */}
        <div className="ck-stage-portrait">
          <div className="ck-portrait-frame">
            <img
              src="/assets/portraits/merchant.jpg"
              alt="Traveling Merchant"
              className={`ck-portrait-img ${patience <= 45 ? 'tense' : ''}`}
            />
            <div className="ck-portrait-glow" />
            <div className="ck-portrait-vignette" />
          </div>
          <div className="ck-portrait-plate">
            <div className="ck-portrait-name">Traveling Merchant</div>
            <div className="ck-portrait-role" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Clock size={11} /> Departs in {remLabel}
            </div>
          </div>
        </div>

        {/* RIGHT STAGE: Randomized Gold Stock (Materials + Supplies) vs Sell & Barter */}
        <div className="ck-stage-options">
          <div className="ck-options-header">
            <img src="/assets/icons/res_gold.png" alt="" style={{ width: 22, height: 22 }} />
            <span className="forge-title" style={{ fontSize: 15 }}>Merchant Caravan</span>
            <span className="ck-res-chip pos" style={{ marginLeft: 'auto', marginRight: 8 }}>
              <img src="/assets/icons/res_gold.png" alt="Gold" />
              {Math.floor(state.resources.gold)}
            </span>
            <button className="close-btn" style={{ color: '#e6d3b3' }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          {/* SECTION 1: RANDOMIZED CARAVAN STOCK (Materials & Supplies for Gold) */}
          <div className="ck-trade-section buy">
            <div className="ck-section-heading">
              <ShoppingBag size={13} color="#ffd570" />
              <span>Caravan Stock (Gold)</span>
              <small>Randomized materials &amp; supplies each visit</small>
            </div>
            <div className="ck-supply-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {(caravan.offers ?? []).map((offer) => {
                const soldOut = offer.stock <= 0;
                const cantAfford = state.resources.gold < offer.priceGold;
                return (
                  <button
                    key={offer.id}
                    className="ck-supply-card"
                    style={{ flexDirection: 'row', justifyContent: 'space-between', padding: '7px 10px' }}
                    disabled={soldOut || cantAfford}
                    onClick={() => {
                      sfx.playCoin();
                      onBuyOffer(offer);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <OfferVisual offer={offer} />
                      <div style={{ textAlign: 'left' }}>
                        <div className="ck-supply-name">
                          {offer.label} ×{offer.amount}
                        </div>
                        <div style={{ fontSize: 10, color: '#bfa584' }}>
                          {soldOut ? 'Sold out' : `Left: ${offer.stock}`}
                        </div>
                      </div>
                    </div>
                    <span className={`ck-mini-cost ${cantAfford ? 'missing-val' : ''}`}>
                      <img src="/assets/icons/res_gold.png" alt="" />
                      {offer.priceGold}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SECTION 2: SELL & BARTER YOUR GOODS */}
          <div className="ck-trade-section sell">
            <div className="ck-section-heading">
              <Scale size={13} color="#8fe87e" />
              <span>Sell &amp; Barter Your Goods</span>
              <small>Haggle up to +35% — risky!</small>
            </div>

            {hasSellables ? (
              <div className="ck-barter-list">
                {(Object.keys(ARTISANAL_RECIPES) as ArtisanalKey[]).map((k) => {
                  const qty = state.artisanal?.[k] ?? 0;
                  if (qty <= 0) return null;
                  const rec = ARTISANAL_RECIPES[k];
                  const refusedCount = Math.min(
                    qty,
                    refusedKeys.filter((rk) => rk === `artisanal:${k}`).length,
                  );
                  const sellableQty = qty - refusedCount;
                  return (
                    <div key={k} style={{ display: 'contents' }}>
                      {sellableQty > 0 && (
                        <button
                          className={`bp-visual-card ${selected?.id === k ? 'active' : ''}`}
                          onClick={() => {
                            setSelected({ kind: 'artisanal', id: k, name: rec.name, baseGold: rec.baseSellGold });
                            setMarkup(1.0);
                            setPatience(100);
                          }}
                        >
                          <img src="/assets/icons/res_food.png" alt="" style={{ width: 22, height: 22 }} />
                          <span style={{ flex: 1, fontSize: 12 }}>
                            {rec.name} <strong style={{ opacity: 0.75 }}>×{sellableQty}</strong>
                          </span>
                          <span className="ck-mini-cost">
                            <img src="/assets/icons/res_gold.png" alt="" />
                            {rec.baseSellGold}
                          </span>
                        </button>
                      )}
                      {refusedCount > 0 && (
                        <button
                          disabled
                          className="bp-visual-card"
                          style={{ opacity: 0.42 }}
                        >
                          <img src="/assets/icons/res_food.png" alt="" style={{ width: 22, height: 22 }} />
                          <span style={{ flex: 1, fontSize: 12 }}>
                            {rec.name} <strong style={{ opacity: 0.75 }}>×{refusedCount}</strong>
                          </span>
                          <span className="ck-mini-cost">
                            <img src="/assets/icons/res_gold.png" alt="" />
                            Refused
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
                {(state.inventory ?? []).map((item) => {
                  const refused = refusedKeys.includes(`forged:${item.id}`);
                  return (
                    <button
                      key={item.id}
                      disabled={refused}
                      className={`bp-visual-card ${selected?.id === item.id ? 'active' : ''}`}
                      style={refused ? { opacity: 0.4 } : undefined}
                      onClick={() => {
                        setSelected({
                          kind: 'forged',
                          id: item.id,
                          name: item.name,
                          baseGold: item.sellGold,
                        });
                        setMarkup(1.0);
                        setPatience(100);
                      }}
                    >
                      <img src="/assets/icons/ui_forge.png" alt="" style={{ width: 22, height: 22 }} />
                      <span style={{ flex: 1, fontSize: 12 }}>{item.name}</span>
                      <span className="ck-mini-cost">
                        <img src="/assets/icons/res_gold.png" alt="" />
                        {refused ? 'Refused' : item.sellGold}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: '#bfa584', textAlign: 'center', padding: '10px 0' }}>
                Craft goods in the Forge or Kitchen to sell here.
              </div>
            )}

            {selected && (
              <div className="ck-barter-bar">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: '#f5e6cc', fontWeight: 700 }}>{selected.name}</span>
                  <span className="ck-res-chip pos" style={{ fontSize: 14 }}>
                    <img src="/assets/icons/res_gold.png" alt="" style={{ width: 16, height: 16 }} />
                    {Math.round(selected.baseGold * markup)} ({Math.round(markup * 100)}%)
                  </span>
                </div>
                <div className="meter-label" style={{ fontSize: 11, marginBottom: 4 }}>
                  <span>Merchant Patience</span>
                  <span>{patience}%</span>
                </div>
                <div className="queue-bar" style={{ height: 8, marginBottom: 8 }}>
                  <div
                    className="queue-bar-fill"
                    style={{
                      width: `${patience}%`,
                      background: patience > 45 ? '#7bc96f' : '#d95a4c',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="parchment-btn"
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                    disabled={markup >= 1.35}
                    onClick={pushPrice}
                  >
                    <TrendingUp size={13} /> {markup >= 1.35 ? 'Max Price' : 'Haggle +7%'}
                  </button>
                  <button
                    className="parchment-btn gold"
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                    onClick={() => {
                      sfx.playFanfare();
                      const payout = Math.round(selected.baseGold * markup);
                      onHaggleSell(selected.kind, selected.id, markup, selected.name, payout);
                      setSelected(null);
                    }}
                  >
                    <img src="/assets/icons/res_gold.png" alt="" style={{ width: 14, height: 14 }} /> Sell Item
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
