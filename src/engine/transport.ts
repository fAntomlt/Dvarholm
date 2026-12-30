import {
  applyCommand,
  createInitialState,
  generateCaravanOffers,
  getMaxWorkersForBuilding,
} from './simulation';
import type { GameCommand, RealmState } from './types';

const STORAGE_KEY = 'dvarholm_save_v6';

/**
 * Clean transport abstraction:
 * - Phases 0-4: LocalTransport (instant localStorage/IndexedDB + JSON export)
 * - Phase 5: SharedWorldTransport (sends the exact same GameCommands to the shared server)
 */
export interface WorldTransport {
  load(): RealmState;
  dispatch(state: RealmState, cmd: GameCommand): RealmState;
  save(state: RealmState): void;
  reset(): RealmState;
  exportJson(state: RealmState): string;
  importJson(raw: string): RealmState;
}

function migrateState(parsed: RealmState): RealmState {
  if (Array.isArray(parsed.buildings)) {
    parsed.buildings = parsed.buildings.map((b) => ({
      ...b,
      assignedWorkers: Math.min(b.assignedWorkers ?? 0, getMaxWorkersForBuilding(b.level)),
    }));
  }
  if (Array.isArray(parsed.husbandry)) {
    parsed.husbandry = parsed.husbandry.map((u, idx) => ({
      ...u,
      gridX: typeof u.gridX === 'number' ? u.gridX : 11 + idx,
      gridY: typeof u.gridY === 'number' ? u.gridY : 14,
      construction: u.construction ?? null,
    }));
  }
  parsed.sickVillagers = parsed.sickVillagers ?? 0;
  parsed.artisanal = parsed.artisanal ?? { bread: 1, ale: 0, salve: 0 };
  parsed.craftingQueue = parsed.craftingQueue ?? [];
  parsed.trophiesCaught = parsed.trophiesCaught ?? [];
  parsed.fishingGear = parsed.fishingGear ?? { rodLevel: 1, worms: 4, lures: 0 };
  parsed.huntingGear = parsed.huntingGear ?? { bowLevel: 1, arrows: 5 };
  if (!Array.isArray(parsed.heroes) || parsed.heroes.length === 0) {
    parsed.heroes = [
      {
        id: 'hero-sir_aldous',
        defId: 'sir_aldous',
        level: 1,
        xp: 0,
        equipment: {},
        titles: ['Sworn Defender'],
      },
    ];
  }
  parsed.expeditions = Array.isArray(parsed.expeditions) ? parsed.expeditions : [];
  parsed.pendingRaids = Array.isArray(parsed.pendingRaids) ? parsed.pendingRaids : [];
  parsed.nextRaidAt = parsed.nextRaidAt ?? Date.now() + 18 * 60_000;
  parsed.lastRaidReport = parsed.lastRaidReport ?? null;
  parsed.nextPetitionerAt = parsed.nextPetitionerAt ?? Date.now() + 12 * 60_000;
  parsed.nextCaravanAt = parsed.nextCaravanAt ?? Date.now() + 20 * 60_000;
  if (parsed.activeSettler === undefined) {
    const now = Date.now();
    parsed.activeSettler = {
      id: `settler-mig-${now}`,
      familyIdx: 0,
      settlersCount: 2,
      arrivedAt: now,
      expiresAt: now + 8 * 60_000,
    };
    parsed.nextSettlerAt = now + 16 * 60_000;
  } else {
    parsed.nextSettlerAt = parsed.nextSettlerAt ?? Date.now() + 16 * 60_000;
  }
  if (parsed.activeCaravan && !Array.isArray(parsed.activeCaravan.offers)) {
    parsed.activeCaravan = {
      id: parsed.activeCaravan.id,
      arrivedAt: parsed.activeCaravan.arrivedAt,
      departsAt: parsed.activeCaravan.departsAt,
      offers: generateCaravanOffers(parsed.activeCaravan.arrivedAt || Date.now()),
    };
  }
  return parsed;
}

export class LocalTransport implements WorldTransport {
  private lastTickSaveAt = 0;

  load(): RealmState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createInitialState(Date.now());
        this.save(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw) as RealmState;
      if (!parsed || typeof parsed.version !== 'number' || !Array.isArray(parsed.buildings)) {
        return createInitialState(Date.now());
      }
      return applyCommand(migrateState(parsed), { type: 'TICK', now: Date.now() });
    } catch {
      return createInitialState(Date.now());
    }
  }

  dispatch(state: RealmState, cmd: GameCommand): RealmState {
    const next = applyCommand(state, cmd);
    if (next !== state) {
      // Save immediately on every real player action; throttle passive 1s TICK autosaves to 10s
      if (cmd.type !== 'TICK') {
        this.save(next);
        this.lastTickSaveAt = Date.now();
      } else {
        const now = Date.now();
        if (now - this.lastTickSaveAt >= 10_000) {
          this.save(next);
          this.lastTickSaveAt = now;
        }
      }
    }
    return next;
  }

  save(state: RealmState): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors in restricted environments
    }
  }

  reset(): RealmState {
    const fresh = createInitialState(Date.now());
    this.save(fresh);
    return fresh;
  }

  exportJson(state: RealmState): string {
    return JSON.stringify(state, null, 2);
  }

  importJson(raw: string): RealmState {
    const parsed = JSON.parse(raw) as RealmState;
    if (!parsed || typeof parsed.version !== 'number' || !Array.isArray(parsed.buildings)) {
      throw new Error('Invalid Dvarholm save file');
    }
    const synced = applyCommand(migrateState(parsed), { type: 'TICK', now: Date.now() });
    this.save(synced);
    return synced;
  }
}

export const worldTransport: WorldTransport = new LocalTransport();
