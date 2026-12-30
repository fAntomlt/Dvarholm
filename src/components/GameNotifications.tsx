import { Sparkles, X } from 'lucide-react';
import type { ResourceKey } from '../engine/types';

export interface NotificationDelta {
  resource?: ResourceKey;
  icon?: string;
  label?: string;
  amount: number;
}

export interface GameNotificationItem {
  id: number;
  title: string;
  subtitle?: string;
  icon: string;
  tone: 'gold' | 'good' | 'warn' | 'epic';
  deltas?: NotificationDelta[];
  exiting?: boolean;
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

interface GameNotificationsProps {
  item: GameNotificationItem | null;
  onDismiss: (id: number) => void;
}

/** Single-Slot Smooth Animated Medieval Notification (no countdown bar, smooth fade-out!) */
export function GameNotifications({ item, onDismiss }: GameNotificationsProps) {
  if (!item) return null;

  return (
    <div className="game-notif-stack" aria-live="polite">
      <div
        key={item.id}
        className={`game-notif-card tone-${item.tone} ${item.exiting ? 'exiting' : ''}`}
        onClick={() => onDismiss(item.id)}
        role="status"
      >
        <div className="game-notif-crest">
          <img src={item.icon} alt="" className="game-notif-icon" />
          {item.tone === 'epic' && <Sparkles size={12} className="game-notif-sparkle" />}
        </div>
        <div className="game-notif-body">
          <div className="game-notif-title">{item.title}</div>
          {item.subtitle && <div className="game-notif-sub">{item.subtitle}</div>}
          {item.deltas && item.deltas.length > 0 && (
            <div className="game-notif-deltas">
              {item.deltas.map((d, i) => {
                const src = d.icon ?? (d.resource ? RES_ICON[d.resource] : '/assets/icons/res_gold.png');
                const isPos = d.amount >= 0;
                return (
                  <span key={i} className={`game-notif-chip ${isPos ? 'pos' : 'neg'}`}>
                    <img src={src} alt="" />
                    {isPos ? `+${d.amount}` : d.amount}
                    {d.label ? ` ${d.label}` : ''}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        <button
          className="game-notif-close"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(item.id);
          }}
          aria-label="Dismiss"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
