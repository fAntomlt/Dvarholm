import { createEmptyArmyState } from './army';
import { createInitialConquestState } from './conquest';
import {
  applyCommand,
  createInitialState,
  generateCaravanOffers,
  generateExpeditionOffers,
  generateRecruitCandidate,
  getHeroMaxHp,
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
        hp: 140,
        maxHp: 140,
        equipment: {},
        titles: ['Sworn Defender'],
      },
    ];
  } else {
    parsed.heroes = parsed.heroes.map((h) => {
      const maxHp = getHeroMaxHp(h);
      return { ...h, maxHp, hp: typeof h.hp === 'number' ? Math.min(maxHp, h.hp) : maxHp };
    });
  }
  const avgLv =
    parsed.heroes.reduce((s, h) => s + (h.level ?? 1), 0) / Math.max(1, parsed.heroes.length);
  parsed.recruitPool = Array.isArray(parsed.recruitPool)
    ? parsed.recruitPool
    : [generateRecruitCandidate(Date.now(), avgLv)];
  parsed.expeditions = Array.isArray(parsed.expeditions)
    ? parsed.expeditions.map((j) => ({
        ...j,
        name: j.name ?? 'Frontier Expedition',
        biome: j.biome ?? 'forest',
        xPct: typeof j.xPct === 'number' ? j.xPct : 25,
        yPct: typeof j.yPct === 'number' ? j.yPct : 30,
        minPower: typeof j.minPower === 'number' ? j.minPower : 30,
        rewards: j.rewards ?? { wood: 25, gold: 20 },
        xpReward: typeof j.xpReward === 'number' ? j.xpReward : 40,
      }))
    : [];
  const activeBiomes = new Set(parsed.expeditions.map((j) => j.biome));
  const rawOffers =
    Array.isArray(parsed.availableExpeditions) && parsed.availableExpeditions.length > 0
      ? parsed.availableExpeditions
      : generateExpeditionOffers(Date.now(), avgLv, 4);
  parsed.availableExpeditions = rawOffers.filter((o) => !activeBiomes.has(o.biome));
  parsed.storedBeams = parsed.storedBeams ?? 0;
  parsed.army = parsed.army ?? createEmptyArmyState();
  if (!parsed.conquest || !Array.isArray(parsed.conquest.territories) || parsed.conquest.territories.length !== 15) {
    parsed.conquest = createInitialConquestState(parsed.createdAt || Date.now(), {
      buildings: parsed.buildings,
      plots: parsed.plots,
      naturalNodes: parsed.naturalNodes ?? [],
      husbandry: parsed.husbandry ?? [],
      hearth: parsed.hearth,
      population: parsed.population,
      sickVillagers: parsed.sickVillagers ?? 0,
      army: parsed.army,
    });
  }
  parsed.nextExpeditionSpawnAt = parsed.nextExpeditionSpawnAt ?? Date.now() + 18 * 60_000;
  parsed.availableDelveIds = Array.isArray(parsed.availableDelveIds)
    ? parsed.availableDelveIds
    : ['pine_den', 'sunken_mine'];
  parsed.nextDelveSpawnAt = parsed.nextDelveSpawnAt ?? Date.now() + 30 * 60_000;
  parsed.pendingRaids = Array.isArray(parsed.pendingRaids) ? parsed.pendingRaids : [];
  parsed.nextRaidAt = parsed.nextRaidAt ?? Date.now() + 48 * 60_000;
  parsed.lastRaidReport = parsed.lastRaidReport ?? null;
  parsed.raidHistory = Array.isArray(parsed.raidHistory) ? parsed.raidHistory : [];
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
      let loaded = migrateState(parsed);
      const resetKey = 'dvarholm_m2_full_reset_v2';
      if (loaded.conquest && !window.localStorage.getItem(resetKey)) {
        if (loaded.conquest.activeConquestWar) {
          loaded = applyCommand(loaded, { type: 'CANCEL_CONQUEST_WAR' });
        }
        if (loaded.conquest) {
          loaded = {
            ...loaded,
            conquest: {
              ...loaded.conquest,
              activeScoutMission: null,
              activeConquestWar: null,
              activeBigWar: null,
              nextBigWarAt: null,
              warReports: [],
              territories: loaded.conquest.territories.map((t) => ({
                ...t,
                scouted: t.status === 'owned' || t.status === 'ruins',
                scoutedAt: t.status === 'owned' ? Date.now() : null,
              })),
            },
          };
        }
        window.localStorage.setItem(resetKey, '1');
        this.save(loaded);
      }
      return applyCommand(loaded, { type: 'TICK', now: Date.now() });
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
