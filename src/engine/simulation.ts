import {
  ARTISANAL_RECIPES,
  BUILDINGS,
  CROPS,
  FORGE_BLUEPRINTS,
  HUSBANDRY,
  getUpgradeCost,
  getUpgradeDurationMs,
} from './catalog';
import { buildBlockedSet, getMapBoundsForKeepLevel, isInsideUnlocked } from './pathfinding';
import type {
  ArtisanalKey,
  BuildingInstance,
  CaravanOffer,
  ForgeQuality,
  GameCommand,
  OfflineSummary,
  RealmState,
  ResourceBag,
  ResourceKey,
  Season,
} from './types';

const SEASONS_ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const OVERGROWTH_GRACE_MS = 24 * MS_PER_HOUR; // 24h after maturity before weeds appear

/** Deterministic-friendly randomized Caravan stock (Gold-only supplies + raw materials!) */
export function generateCaravanOffers(seed: number): CaravanOffer[] {
  let s = Math.abs(Math.floor(seed)) || 1337;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const randInt = (min: number, max: number) => min + Math.floor(nextRand() * (max - min + 1));

  const materialPool: Array<{
    resource: ResourceKey;
    label: string;
    amount: number;
    minG: number;
    maxG: number;
  }> = [
    { resource: 'wood', label: 'Timber Crate', amount: 25, minG: 55, maxG: 85 },
    { resource: 'stone', label: 'Cut Stone', amount: 20, minG: 65, maxG: 95 },
    { resource: 'iron', label: 'Iron Ingots', amount: 10, minG: 65, maxG: 95 },
    { resource: 'firewood', label: 'Split Firewood', amount: 20, minG: 40, maxG: 60 },
    { resource: 'herbs', label: 'Wild Herbs', amount: 8, minG: 45, maxG: 65 },
  ];

  const supplyPool: Array<{
    kind: 'worm' | 'lure' | 'arrows';
    label: string;
    amount: number;
    minG: number;
    maxG: number;
  }> = [
    { kind: 'worm', label: 'Worms', amount: 5, minG: 25, maxG: 35 },
    { kind: 'lure', label: 'Golden Lures', amount: 2, minG: 56, maxG: 76 },
    { kind: 'arrows', label: 'Hunting Arrows', amount: 6, minG: 46, maxG: 62 },
  ];

  // Shuffle both pools and pick 2 supplies + 2 raw materials (4 randomized Gold offers per visit!)
  for (let i = materialPool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [materialPool[i], materialPool[j]] = [materialPool[j], materialPool[i]];
  }
  for (let i = supplyPool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [supplyPool[i], supplyPool[j]] = [supplyPool[j], supplyPool[i]];
  }

  const offers: CaravanOffer[] = [];
  for (let i = 0; i < 2; i++) {
    const sup = supplyPool[i];
    offers.push({
      id: `off-sup-${i}-${seed}`,
      kind: sup.kind,
      label: sup.label,
      amount: sup.amount,
      priceGold: randInt(sup.minG, sup.maxG),
      stock: randInt(1, 3),
    });
  }
  for (let i = 0; i < 2; i++) {
    const mat = materialPool[i];
    offers.push({
      id: `off-mat-${i}-${seed}`,
      kind: 'resource',
      resource: mat.resource,
      label: mat.label,
      amount: mat.amount,
      priceGold: randInt(mat.minG, mat.maxG),
      stock: randInt(1, 3),
    });
  }
  return offers;
}

export function createInitialState(now: number = Date.now()): RealmState {
  return {
    version: 5,
    realmName: 'Dvarholm',
    age: 2,
    createdAt: now,
    lastTickAt: now,
    resources: {
      wood: 85,
      stone: 50,
      food: 65,
      gold: 75,
      iron: 15,
      firewood: 40,
      herbs: 6,
    },
    hearth: {
      fuel: 84,
      lit: true,
      lastStokedAt: now,
    },
    morale: 92,
    population: 18,
    sickVillagers: 0,
    banner: 'truce',
    seasonConfig: {
      daysPerSeason: 4,
      epochStartAt: now,
      seasonOverride: null,
    },
    buildings: [
      {
        id: 'b-keep',
        type: 'keep',
        gridX: 12,
        gridY: 12,
        level: 2,
        construction: null,
        assignedWorkers: 4,
      },
      {
        id: 'b-forge',
        type: 'forge',
        gridX: 14,
        gridY: 12,
        level: 1,
        construction: null,
        assignedWorkers: 3,
      },
      {
        id: 'b-windmill',
        type: 'windmill',
        gridX: 12,
        gridY: 14,
        level: 1,
        construction: {
          startedAt: now,
          endsAt: now + 90_000,
          targetLevel: 2,
        },
        assignedWorkers: 2,
      },
      {
        id: 'b-farmhouse',
        type: 'farmhouse',
        gridX: 10,
        gridY: 13,
        level: 2,
        construction: null,
        assignedWorkers: 4,
      },
    ],
    plots: [
      {
        id: 'p-1',
        gridX: 9,
        gridY: 12,
        cropId: 'wheat',
        plantedAt: now - 720_000,
        maturesAt: now + 180_000,
        stage: 'growing',
      },
      {
        id: 'p-2',
        gridX: 9,
        gridY: 13,
        cropId: 'radish',
        plantedAt: now - 60_000,
        maturesAt: now - 15_000,
        stage: 'ready',
      },
      {
        id: 'p-3',
        gridX: 9,
        gridY: 14,
        cropId: 'wheat',
        plantedAt: now - 950_000,
        maturesAt: now - 20_000,
        stage: 'ready',
      },
      {
        id: 'p-4',
        gridX: 10,
        gridY: 14,
        cropId: null,
        plantedAt: null,
        maturesAt: null,
        stage: 'empty',
      },
    ],
    naturalNodes: [
      // Timber Trees (Woodcutters walk here & chop!)
      { id: 'n-tree-1', kind: 'tree', gridX: 8, gridY: 9, variant: 0 },
      { id: 'n-tree-2', kind: 'tree', gridX: 9, gridY: 8, variant: 1 },
      { id: 'n-tree-3', kind: 'tree', gridX: 15, gridY: 9, variant: 0 },
      { id: 'n-tree-4', kind: 'tree', gridX: 16, gridY: 10, variant: 1 },
      { id: 'n-tree-5', kind: 'tree', gridX: 15, gridY: 16, variant: 0 },
      { id: 'n-tree-6', kind: 'tree', gridX: 8, gridY: 16, variant: 1 },
      // Stone & Iron Outcrops (Miners walk here & mine!)
      { id: 'n-rock-1', kind: 'rock', gridX: 16, gridY: 13, variant: 0 },
      { id: 'n-rock-2', kind: 'rock', gridX: 16, gridY: 14, variant: 1 },
      { id: 'n-rock-3', kind: 'rock', gridX: 13, gridY: 8, variant: 0 },
      // Wild Berry & Herb Bushes (Foragers gather here!)
      { id: 'n-bush-1', kind: 'berry_bush', gridX: 8, gridY: 11, variant: 0 },
      { id: 'n-bush-2', kind: 'berry_bush', gridX: 11, gridY: 16, variant: 1 },
      { id: 'n-bush-3', kind: 'berry_bush', gridX: 14, gridY: 16, variant: 0 },
    ],
    husbandry: [
      {
        id: 'h-coop-1',
        defId: 'chicken_coop',
        gridX: 11,
        gridY: 14,
        level: 1,
        construction: null,
        lastCollectedAt: now - 900_000,
      },
    ],
    inventory: [],
    artisanal: { bread: 1, ale: 0, salve: 0 },
    craftingQueue: [],
    trophiesCaught: [],
    activePetitioner: {
      id: `pet-${now}`,
      encounterIdx: 0,
      arrivedAt: now,
      expiresAt: now + 6 * 60_000,
    },
    nextPetitionerAt: now + 12 * 60_000,
    activeCaravan: {
      id: `caravan-${now}`,
      arrivedAt: now,
      departsAt: now + 6 * 60_000,
      offers: generateCaravanOffers(now),
    },
    nextCaravanAt: now + 20 * 60_000,
    fishingGear: { rodLevel: 1, worms: 4, lures: 0 },
    huntingGear: { bowLevel: 1, arrows: 5 },
    forgeXp: 0,
    pendingRaids: [],
    stewardReturnBuffUntil: null,
    lastOfflineSummary: null,
  };
}

export function getCurrentSeason(state: RealmState, now: number): {
  season: Season;
  dayInSeason: number;
  daysPerSeason: number;
} {
  const daysPerSeason = state.seasonConfig.daysPerSeason;
  const elapsedDays = Math.max(0, (now - state.seasonConfig.epochStartAt) / MS_PER_DAY);
  const seasonIndex = Math.floor(elapsedDays / daysPerSeason) % 4;
  const dayInSeason = Math.floor(elapsedDays % daysPerSeason) + 1;
  return {
    season: state.seasonConfig.seasonOverride ?? SEASONS_ORDER[seasonIndex],
    dayInSeason,
    daysPerSeason,
  };
}

export function getAdjacencyBonusMultiplier(
  state: RealmState,
  building: BuildingInstance,
): { multiplier: number; matchedNeighbors: string[] } {
  const def = BUILDINGS[building.type];
  const matchedNeighbors: string[] = [];

  for (const other of state.buildings) {
    if (other.id === building.id) continue;
    const dist = Math.abs(other.gridX - building.gridX) + Math.abs(other.gridY - building.gridY);
    if (dist <= 3 && def.boostedBy.includes(other.type)) {
      matchedNeighbors.push(BUILDINGS[other.type].name);
    }
  }

  const bonusPct = matchedNeighbors.length > 0 ? def.adjacencyBonusPct : 0;
  return {
    multiplier: 1 + bonusPct / 100,
    matchedNeighbors,
  };
}

export interface ResourceRateBreakdown {
  resource: ResourceKey;
  totalPerHour: number;
  sources: { name: string; level: number; amountPerHour: number; synergyPct: number }[];
  globalMultiplier: number;
  hearthLit: boolean;
  bannerWar: boolean;
}

export function getMaxWorkersForBuilding(level: number): number {
  return Math.min(8, 2 + level);
}

export function getAssignedWorkersTotal(state: RealmState): number {
  return state.buildings.reduce((sum, b) => sum + b.assignedWorkers, 0);
}

export function getPopulationCap(buildings: BuildingInstance[]): number {
  let cap = 6;
  for (const b of buildings) {
    const def = BUILDINGS[b.type];
    if (def.housingBonus) {
      cap += def.housingBonus * b.level;
    }
  }
  return cap;
}

export function getSeasonCropSpeedMultiplier(season: Season, preferredSeason: Season): number {
  if (season === 'winter') {
    // Winter-hardy crops (Turnip, Rye) thrive in Winter; warm crops slow down!
    return preferredSeason === 'winter' ? 1.2 : 0.6;
  }
  if (season === preferredSeason) return 1.25;
  if (season === 'spring') return 1.15;
  return 1;
}

export function getHarvestYieldPreview(
  state: RealmState,
  cropId: string,
  stage: 'ready' | 'overgrown',
  now: number,
): number {
  const crop = CROPS[cropId];
  if (!crop) return 0;
  const { season } = getCurrentSeason(state, now);
  const seasonBonus = crop.preferredSeason === season ? 1.25 : 1;
  const weedPenalty = stage === 'overgrown' ? 0.7 : 1;
  return Math.round(crop.yieldAmount * seasonBonus * weedPenalty);
}

export function getPassiveRatesBreakdown(
  state: RealmState,
  resource: ResourceKey,
  now: number,
): ResourceRateBreakdown {
  const { season } = getCurrentSeason(state, now);
  const sickPenalty = Math.max(0.65, 1 - (state.sickVillagers ?? 0) * 0.05);
  const globalMultiplier =
    (state.hearth.lit ? 1 : season === 'winter' ? 0.6 : 0.85) *
    (state.banner === 'war' ? 1.2 : 1) *
    (0.7 + (state.morale / 100) * 0.3) *
    sickPenalty;

  const sources: { name: string; level: number; amountPerHour: number; synergyPct: number }[] = [];
  let totalPerHour = 0;

  for (const b of state.buildings) {
    if (b.construction) continue;
    const def = BUILDINGS[b.type];
    const base = def.productionPerHour[resource];
    if (!base) continue;
    const adj = getAdjacencyBonusMultiplier(state, b);
    const levelMult = 1 + (b.level - 1) * 0.25;
    const workerMult = 0.35 + b.assignedWorkers * 0.15;
    const perHr = base * levelMult * workerMult * adj.multiplier * globalMultiplier;
    totalPerHour += perHr;
    sources.push({
      name: `${def.name} (${b.assignedWorkers}w)`,
      level: b.level,
      amountPerHour: perHr,
      synergyPct: Math.round((adj.multiplier - 1) * 100),
    });
  }

  return {
    resource,
    totalPerHour,
    sources,
    globalMultiplier,
    hearthLit: state.hearth.lit,
    bannerWar: state.banner === 'war',
  };
}

export function canAfford(bag: ResourceBag, cost: Partial<ResourceBag>): boolean {
  for (const [k, v] of Object.entries(cost)) {
    if (v !== undefined && bag[k as ResourceKey] < v) return false;
  }
  return true;
}

export function deductCost(bag: ResourceBag, cost: Partial<ResourceBag>): ResourceBag {
  const next = { ...bag };
  for (const [k, v] of Object.entries(cost)) {
    if (v !== undefined) {
      next[k as ResourceKey] = Math.max(0, next[k as ResourceKey] - v);
    }
  }
  return next;
}

export function simulateElapsed(state: RealmState, now: number): RealmState {
  const elapsedMs = Math.max(0, now - state.lastTickAt);
  if (elapsedMs < 250) return state;

  const elapsedHours = elapsedMs / MS_PER_HOUR;
  const { season } = getCurrentSeason(state, now);

  // 1. Hearth fuel burn (faster in Winter)
  const burnRatePerHour = season === 'winter' ? 6.5 : 2.5;
  const nextFuel = Math.max(0, state.hearth.fuel - burnRatePerHour * elapsedHours);
  const hearthWentCold = state.hearth.lit && nextFuel <= 0;
  const nextLit = nextFuel > 0;

  // 2. Morale & Winter Chills adjustment based on Hearth & Season
  let nextMorale = state.morale;
  let nextSick = state.sickVillagers ?? 0;
  if (!nextLit) {
    const chillPenalty = season === 'winter' ? 12 : 4;
    nextMorale = Math.max(35, nextMorale - chillPenalty * elapsedHours);
    if (season === 'winter' && elapsedHours >= 1) {
      nextSick = Math.min(Math.floor(state.population / 2), nextSick + Math.floor(elapsedHours));
    }
  } else {
    const buffActive = state.stewardReturnBuffUntil !== null && now < state.stewardReturnBuffUntil;
    nextMorale = Math.min(100, nextMorale + (buffActive ? 10 : 3) * elapsedHours);
  }

  const sickPenalty = Math.max(0.65, 1 - nextSick * 0.05);
  const productionMult =
    (nextLit ? 1 : season === 'winter' ? 0.6 : 0.85) *
    (state.banner === 'war' ? 1.2 : 1) *
    (0.7 + (nextMorale / 100) * 0.3) *
    sickPenalty;

  // 3. Complete finished building & husbandry upgrades
  const completedBuildings: string[] = [];
  const nextBuildings = state.buildings.map((b) => {
    if (b.construction && now >= b.construction.endsAt) {
      completedBuildings.push(BUILDINGS[b.type].name);
      return {
        ...b,
        level: b.construction.targetLevel,
        construction: null,
      };
    }
    return b;
  });

  const nextHusbandry = (state.husbandry ?? []).map((u) => {
    if (u.construction && now >= u.construction.endsAt) {
      const def = HUSBANDRY[u.defId];
      if (def) completedBuildings.push(def.name);
      return {
        ...u,
        level: u.construction.targetLevel,
        construction: null,
        lastCollectedAt: now,
      };
    }
    return u;
  });

  // Natural Wilderness Regrowth: if player cleared trees/rocks/bushes, new ones sprout slowly over hours!
  const nextNodes = [...(state.naturalNodes ?? [])];
  if (nextNodes.length < 12 && elapsedHours >= 1) {
    const keepLv = nextBuildings.find((b) => b.type === 'keep')?.level ?? 1;
    const bounds = getMapBoundsForKeepLevel(keepLv);
    const blocked = buildBlockedSet(nextBuildings, state.plots, nextNodes, nextHusbandry);
    const regrowCount = Math.min(12 - nextNodes.length, Math.floor(elapsedHours));
    const kinds: ('tree' | 'rock' | 'berry_bush')[] = ['tree', 'rock', 'berry_bush'];
    for (let r = 0; r < regrowCount; r++) {
      // Deterministic pseudo-random open outer tile inside unlocked bounds
      for (let attempt = 0; attempt < 18; attempt++) {
        const seed = Math.floor(now / 1000) + r * 31 + attempt * 17;
        const span = bounds.unlockedMax - bounds.unlockedMin + 1;
        const gx = bounds.unlockedMin + (Math.abs(seed * 7) % span);
        const gy = bounds.unlockedMin + (Math.abs(seed * 13 + 5) % span);
        const k = `${gx},${gy}`;
        if (!blocked.has(k)) {
          blocked.add(k);
          nextNodes.push({
            id: `n-regrow-${now}-${r}`,
            kind: kinds[(r + attempt) % kinds.length],
            gridX: gx,
            gridY: gy,
            variant: (r + attempt) % 2,
          });
          break;
        }
      }
    }
  }

  // 3b. Complete finished Artisanal Crafting jobs
  const nextArtisanal: Record<ArtisanalKey, number> = {
    bread: state.artisanal?.bread ?? 0,
    ale: state.artisanal?.ale ?? 0,
    salve: state.artisanal?.salve ?? 0,
  };
  const remainingCrafting = (state.craftingQueue ?? []).filter((job) => {
    if (now >= job.endsAt) {
      nextArtisanal[job.recipeId] = (nextArtisanal[job.recipeId] ?? 0) + 1;
      return false;
    }
    return true;
  });

  // 4. Passive resource production (scaled by level, assigned workers, synergy, hearth, morale)
  const nextResources: ResourceBag = { ...state.resources };
  const gained: Partial<ResourceBag> = {};
  for (const b of nextBuildings) {
    if (b.construction) continue; // Under construction pauses production
    const def = BUILDINGS[b.type];
    const adj = getAdjacencyBonusMultiplier({ ...state, buildings: nextBuildings }, b);
    const levelMult = 1 + (b.level - 1) * 0.25;
    const workerMult = 0.35 + b.assignedWorkers * 0.15;

    for (const [k, perHr] of Object.entries(def.productionPerHour)) {
      if (perHr === undefined) continue;
      const delta = perHr * levelMult * workerMult * adj.multiplier * productionMult * elapsedHours;
      const key = k as ResourceKey;
      nextResources[key] = nextResources[key] + delta;
      gained[key] = (gained[key] ?? 0) + delta;
    }
  }

  // 5. Update crop stages (growing -> ready -> overgrown after 24h)
  let overgrownPlots = 0;
  const nextPlots = state.plots.map((plot) => {
    if (!plot.cropId || !plot.maturesAt) return plot;
    if (now >= plot.maturesAt + OVERGROWTH_GRACE_MS) {
      if (plot.stage !== 'overgrown') overgrownPlots++;
      return { ...plot, stage: 'overgrown' as const };
    }
    if (now >= plot.maturesAt) {
      return { ...plot, stage: 'ready' as const };
    }
    return { ...plot, stage: 'growing' as const };
  });

  // 6. Living World Visitors: Petitioners walk up periodically & Merchant Caravans arrive for timed stays!
  let nextPetitioner = state.activePetitioner ?? null;
  let nextPetitionerAt = state.nextPetitionerAt ?? now + 12 * 60_000;
  if (nextPetitioner && now >= nextPetitioner.expiresAt) {
    nextPetitioner = null;
    nextPetitionerAt = now + 12 * 60_000;
  } else if (!nextPetitioner && now >= nextPetitionerAt) {
    nextPetitioner = {
      id: `pet-${now}`,
      encounterIdx: Math.floor(now / 1000) % 4,
      arrivedAt: now,
      expiresAt: now + 6 * 60_000,
    };
  }

  let nextCaravan = state.activeCaravan ?? null;
  let nextCaravanAt = state.nextCaravanAt ?? now + 20 * 60_000;
  if (nextCaravan && now >= nextCaravan.departsAt) {
    nextCaravan = null;
    nextCaravanAt = now + 20 * 60_000;
  } else if (!nextCaravan && now >= nextCaravanAt) {
    nextCaravan = {
      id: `caravan-${now}`,
      arrivedAt: now,
      departsAt: now + 6 * 60_000,
      offers: generateCaravanOffers(now),
    };
  }

  // Record an offline summary only if the player was away >= 5 minutes
  let offlineSummary: OfflineSummary | null = state.lastOfflineSummary;
  if (elapsedMs >= 5 * 60_000) {
    const readyCrops = nextPlots.filter((p) => p.stage === 'ready').length;
    const readyHusbandry = nextHusbandry.filter((u) => {
      if (u.construction) return false;
      const def = HUSBANDRY[u.defId];
      return def && (now - u.lastCollectedAt) / 1000 >= def.cycleSeconds;
    }).length;
    offlineSummary = {
      elapsedMs,
      gained,
      completedBuildings,
      hearthWentCold,
      overgrownPlots,
      readyCrops,
      readyHusbandry,
    };
  }

  const keepLevel = nextBuildings.find((b) => b.type === 'keep')?.level ?? state.age;
  const nextAge = Math.min(7, Math.max(state.age, keepLevel));
  const nextPopulation = getPopulationCap(nextBuildings);

  return {
    ...state,
    age: nextAge,
    population: nextPopulation,
    lastTickAt: now,
    resources: nextResources,
    hearth: {
      ...state.hearth,
      fuel: nextFuel,
      lit: nextLit,
    },
    morale: nextMorale,
    sickVillagers: nextSick,
    buildings: nextBuildings,
    plots: nextPlots,
    husbandry: nextHusbandry,
    artisanal: nextArtisanal,
    craftingQueue: remainingCrafting,
    activePetitioner: nextPetitioner,
    nextPetitionerAt,
    activeCaravan: nextCaravan,
    nextCaravanAt,
    naturalNodes: nextNodes,
    lastOfflineSummary: offlineSummary,
  };
}

export function getHusbandryPending(
  unit: { defId: string; level: number; lastCollectedAt: number; construction?: unknown },
  now: number,
): {
  pending: number;
  cap: number;
  cycles: number;
  maxCycles: number;
  ready: boolean;
  nextCycleMs: number;
  isFull: boolean;
} {
  const def = HUSBANDRY[unit.defId];
  if (!def || unit.construction) {
    return { pending: 0, cap: 0, cycles: 0, maxCycles: 4, ready: false, nextCycleMs: 0, isFull: false };
  }
  const maxCycles = 3 + unit.level; // Lv.1: 4 cycles -> Lv.5: 8 cycles
  const perCycle = Math.round(def.yieldAmount * (1 + (unit.level - 1) * 0.35));
  const cap = perCycle * maxCycles;
  const elapsedSec = Math.max(0, (now - unit.lastCollectedAt) / 1000);
  const cycles = Math.min(maxCycles, Math.floor(elapsedSec / def.cycleSeconds));
  const pending = perCycle * cycles;
  const isFull = cycles >= maxCycles;
  const nextCycleMs = isFull
    ? 0
    : Math.max(0, (def.cycleSeconds - (elapsedSec % def.cycleSeconds)) * 1000);
  return { pending, cap, cycles, maxCycles, ready: cycles >= 1, nextCycleMs, isFull };
}

export function applyCommand(state: RealmState, command: GameCommand): RealmState {
  switch (command.type) {
    case 'TICK':
      return simulateElapsed(state, command.now);

    case 'SIMULATE_OFFLINE_HOURS': {
      const shiftMs = Math.max(0, command.hours * MS_PER_HOUR);
      const shifted: RealmState = {
        ...state,
        lastTickAt: command.now - shiftMs,
        seasonConfig: {
          ...state.seasonConfig,
          epochStartAt: state.seasonConfig.epochStartAt - shiftMs,
        },
        buildings: state.buildings.map((b) =>
          b.construction
            ? {
                ...b,
                construction: {
                  ...b.construction,
                  startedAt: b.construction.startedAt - shiftMs,
                  endsAt: b.construction.endsAt - shiftMs,
                },
              }
            : b,
        ),
        plots: state.plots.map((p) =>
          p.plantedAt && p.maturesAt
            ? {
                ...p,
                plantedAt: p.plantedAt - shiftMs,
                maturesAt: p.maturesAt - shiftMs,
              }
            : p,
        ),
        husbandry: (state.husbandry ?? []).map((u) => ({
          ...u,
          lastCollectedAt: u.lastCollectedAt - shiftMs,
          construction: u.construction
            ? {
                ...u.construction,
                startedAt: u.construction.startedAt - shiftMs,
                endsAt: u.construction.endsAt - shiftMs,
              }
            : null,
        })),
        craftingQueue: (state.craftingQueue ?? []).map((j) => ({
          ...j,
          startedAt: j.startedAt - shiftMs,
          endsAt: j.endsAt - shiftMs,
        })),
        activePetitioner: state.activePetitioner
          ? {
              ...state.activePetitioner,
              arrivedAt: state.activePetitioner.arrivedAt - shiftMs,
              expiresAt: state.activePetitioner.expiresAt - shiftMs,
            }
          : null,
        nextPetitionerAt: (state.nextPetitionerAt ?? command.now) - shiftMs,
        activeCaravan: state.activeCaravan
          ? {
              ...state.activeCaravan,
              arrivedAt: state.activeCaravan.arrivedAt - shiftMs,
              departsAt: state.activeCaravan.departsAt - shiftMs,
            }
          : null,
        nextCaravanAt: (state.nextCaravanAt ?? command.now) - shiftMs,
      };
      return simulateElapsed(shifted, command.now);
    }

    case 'PLACE_BUILDING': {
      const def = BUILDINGS[command.buildingType];
      if (!def || !def.buildable) return state;
      const existingCount = state.buildings.filter((b) => b.type === command.buildingType).length;
      if (existingCount >= def.maxCount) return state;
      if (!canAfford(state.resources, def.baseUpgradeCost)) return state;

      const keepLv = state.buildings.find((b) => b.type === 'keep')?.level ?? 1;
      const bounds = getMapBoundsForKeepLevel(keepLv);
      if (!isInsideUnlocked(command.gridX, command.gridY, bounds)) return state;

      const blocked = buildBlockedSet(
        state.buildings,
        state.plots,
        state.naturalNodes ?? [],
        state.husbandry ?? [],
      );
      if (blocked.has(`${command.gridX},${command.gridY}`)) return state;

      const newBuilding: BuildingInstance = {
        id: `b-${command.buildingType}-${command.now}`,
        type: command.buildingType,
        gridX: command.gridX,
        gridY: command.gridY,
        level: 0,
        construction: {
          startedAt: command.now,
          endsAt: command.now + def.baseUpgradeSeconds * 1000,
          targetLevel: 1,
        },
        assignedWorkers: getAssignedWorkersTotal(state) < state.population ? 1 : 0,
      };
      const nextBuildings = [...state.buildings, newBuilding];
      return {
        ...state,
        resources: deductCost(state.resources, def.baseUpgradeCost),
        buildings: nextBuildings,
        population: getPopulationCap(nextBuildings),
      };
    }

    case 'START_UPGRADE': {
      const target = state.buildings.find((b) => b.id === command.buildingId);
      if (!target || target.construction) return state;
      const def = BUILDINGS[target.type];
      if (target.level >= def.maxLevel) return state;
      const cost = getUpgradeCost(target.type, target.level);
      if (!canAfford(state.resources, cost)) return state;
      const durationMs = getUpgradeDurationMs(target.type, target.level);

      return {
        ...state,
        resources: deductCost(state.resources, cost),
        buildings: state.buildings.map((b) =>
          b.id === target.id
            ? {
                ...b,
                construction: {
                  startedAt: command.now,
                  endsAt: command.now + durationMs,
                  targetLevel: b.level + 1,
                },
              }
            : b,
        ),
      };
    }

    case 'MOVE_BUILDING': {
      const keepLv = state.buildings.find((b) => b.type === 'keep')?.level ?? 1;
      const bounds = getMapBoundsForKeepLevel(keepLv);
      if (!isInsideUnlocked(command.gridX, command.gridY, bounds)) return state;
      const blocked = buildBlockedSet(
        state.buildings,
        state.plots,
        state.naturalNodes ?? [],
        state.husbandry ?? [],
        command.buildingId,
      );
      if (blocked.has(`${command.gridX},${command.gridY}`)) return state;
      return {
        ...state,
        buildings: state.buildings.map((b) =>
          b.id === command.buildingId ? { ...b, gridX: command.gridX, gridY: command.gridY } : b,
        ),
      };
    }

    case 'MOVE_PLOT': {
      const keepLv = state.buildings.find((b) => b.type === 'keep')?.level ?? 1;
      const bounds = getMapBoundsForKeepLevel(keepLv);
      if (!isInsideUnlocked(command.gridX, command.gridY, bounds)) return state;
      const blocked = buildBlockedSet(
        state.buildings,
        state.plots,
        state.naturalNodes ?? [],
        state.husbandry ?? [],
        command.plotId,
      );
      if (blocked.has(`${command.gridX},${command.gridY}`)) return state;
      return {
        ...state,
        plots: state.plots.map((p) =>
          p.id === command.plotId ? { ...p, gridX: command.gridX, gridY: command.gridY } : p,
        ),
      };
    }

    case 'ADD_PLOT': {
      const cost: Partial<ResourceBag> = { wood: 60, stone: 20, gold: 55 };
      if (!canAfford(state.resources, cost)) return state;
      const keepLv = state.buildings.find((b) => b.type === 'keep')?.level ?? 1;
      const bounds = getMapBoundsForKeepLevel(keepLv);
      if (!isInsideUnlocked(command.gridX, command.gridY, bounds)) return state;
      const blocked = buildBlockedSet(
        state.buildings,
        state.plots,
        state.naturalNodes ?? [],
        state.husbandry ?? [],
      );
      if (blocked.has(`${command.gridX},${command.gridY}`)) return state;
      const newPlot = {
        id: `p-${Date.now()}-${state.plots.length + 1}`,
        gridX: command.gridX,
        gridY: command.gridY,
        cropId: null,
        plantedAt: null,
        maturesAt: null,
        stage: 'empty' as const,
      };
      return {
        ...state,
        resources: deductCost(state.resources, cost),
        plots: [...state.plots, newPlot],
      };
    }

    case 'ASSIGN_WORKER': {
      const target = state.buildings.find((b) => b.id === command.buildingId);
      if (!target) return state;
      const maxForBuilding = getMaxWorkersForBuilding(target.level);
      const totalAssigned = getAssignedWorkersTotal(state);
      const nextCount = target.assignedWorkers + command.delta;
      if (nextCount < 0 || nextCount > maxForBuilding) return state;
      if (command.delta > 0 && totalAssigned >= state.population) return state;
      return {
        ...state,
        buildings: state.buildings.map((b) =>
          b.id === target.id ? { ...b, assignedWorkers: nextCount } : b,
        ),
      };
    }

    case 'GATHER_NODE': {
      const node = (state.naturalNodes ?? []).find((n) => n.id === command.nodeId);
      if (!node) return state;
      const cooldownMs = 180_000; // 3-minute active gather cooldown per natural node
      if (node.lastGatheredAt && command.now - node.lastGatheredAt < cooldownMs) return state;

      const rewardKey: ResourceKey =
        node.kind === 'tree' ? 'wood' : node.kind === 'rock' ? 'stone' : 'herbs';
      const rewardAmt = node.kind === 'tree' ? 2 : node.kind === 'rock' ? 2 : 1;

      return {
        ...state,
        resources: {
          ...state.resources,
          [rewardKey]: state.resources[rewardKey] + rewardAmt,
        },
        naturalNodes: state.naturalNodes.map((n) =>
          n.id === node.id ? { ...n, lastGatheredAt: command.now } : n,
        ),
      };
    }

    case 'CLEAR_NODE': {
      const node = (state.naturalNodes ?? []).find((n) => n.id === command.nodeId);
      if (!node) return state;
      const rewardKey: ResourceKey =
        node.kind === 'tree' ? 'wood' : node.kind === 'rock' ? 'stone' : 'herbs';
      const rewardAmt = node.kind === 'tree' ? 8 : node.kind === 'rock' ? 6 : 4;
      return {
        ...state,
        resources: {
          ...state.resources,
          [rewardKey]: state.resources[rewardKey] + rewardAmt,
        },
        naturalNodes: state.naturalNodes.filter((n) => n.id !== node.id),
      };
    }

    case 'STOKE_HEARTH': {
      if (state.resources.firewood < 10) return state;
      const wasCold = !state.hearth.lit;
      return {
        ...state,
        resources: { ...state.resources, firewood: state.resources.firewood - 10 },
        hearth: {
          fuel: Math.min(100, state.hearth.fuel + 35),
          lit: true,
          lastStokedAt: command.now,
        },
        morale: Math.min(100, state.morale + (wasCold ? 15 : 4)),
        stewardReturnBuffUntil: wasCold ? command.now + 15 * 60_000 : state.stewardReturnBuffUntil,
      };
    }

    case 'PLANT_CROP': {
      const crop = CROPS[command.cropId];
      if (!crop) return state;
      const plot = state.plots.find((p) => p.id === command.plotId);
      if (!plot || plot.stage !== 'empty') return state;
      if (state.resources.gold < crop.seedCostGold) return state;
      const { season } = getCurrentSeason(state, command.now);
      const speedMult = getSeasonCropSpeedMultiplier(season, crop.preferredSeason);
      const adjustedGrowMs = Math.round((crop.growSeconds * 1000) / speedMult);

      return {
        ...state,
        resources: { ...state.resources, gold: state.resources.gold - crop.seedCostGold },
        plots: state.plots.map((p) =>
          p.id === plot.id
            ? {
                ...p,
                cropId: crop.id,
                plantedAt: command.now,
                maturesAt: command.now + adjustedGrowMs,
                stage: 'growing',
              }
            : p,
        ),
      };
    }

    case 'HARVEST_PLOT': {
      const plot = state.plots.find((p) => p.id === command.plotId);
      if (!plot || !plot.cropId || (plot.stage !== 'ready' && plot.stage !== 'overgrown')) {
        return state;
      }
      const crop = CROPS[plot.cropId];
      const { season } = getCurrentSeason(state, command.now);
      const seasonBonus = crop.preferredSeason === season ? 1.25 : 1;
      const weedPenalty = plot.stage === 'overgrown' ? 0.7 : 1;
      const amount = Math.round(crop.yieldAmount * seasonBonus * weedPenalty);

      const nextResources = {
        ...state.resources,
        [crop.yieldResource]: state.resources[crop.yieldResource] + amount,
        // Overgrown plots drop a bonus wild herb when cleared
        herbs: state.resources.herbs + (plot.stage === 'overgrown' ? 2 : 0),
      };

      return {
        ...state,
        resources: nextResources,
        plots: state.plots.map((p) =>
          p.id === plot.id
            ? { ...p, cropId: null, plantedAt: null, maturesAt: null, stage: 'empty' }
            : p,
        ),
      };
    }

    case 'FORGE_SPEEDUP': {
      const shaveMs = Math.max(0, command.secondsShaved * 1000);
      const nextBuildings = state.buildings.map((b) => {
        if (b.id !== command.buildingId || !b.construction) return b;
        const nextEndsAt = b.construction.endsAt - shaveMs;
        if (nextEndsAt <= command.now) {
          return { ...b, level: b.construction.targetLevel, construction: null };
        }
        return { ...b, construction: { ...b.construction, endsAt: nextEndsAt } };
      });
      const nextHusbandry = (state.husbandry ?? []).map((u) => {
        if (u.id !== command.buildingId || !u.construction) return u;
        const nextEndsAt = u.construction.endsAt - shaveMs;
        if (nextEndsAt <= command.now) {
          return {
            ...u,
            level: u.construction.targetLevel,
            construction: null,
            lastCollectedAt: command.now,
          };
        }
        return { ...u, construction: { ...u.construction, endsAt: nextEndsAt } };
      });
      const keepLv = nextBuildings.find((b) => b.type === 'keep')?.level ?? state.age;
      return {
        ...state,
        age: Math.min(7, Math.max(state.age, keepLv)),
        population: getPopulationCap(nextBuildings),
        buildings: nextBuildings,
        husbandry: nextHusbandry,
      };
    }

    case 'COMPLETE_FORGE': {
      const bp = FORGE_BLUEPRINTS.find((x) => x.id === command.blueprintId);
      if (!bp || !canAfford(state.resources, bp.cost)) return state;
      const clampedScore = Math.max(0, Math.min(100, command.score));
      const quality: ForgeQuality =
        clampedScore >= 94
          ? 'mythic'
          : clampedScore >= 82
            ? 'masterwork'
            : clampedScore >= 65
              ? 'fine'
              : clampedScore >= 45
                ? 'solid'
                : 'rough';
      const qualityMult: Record<ForgeQuality, number> = {
        rough: 0.75,
        solid: 1.0,
        fine: 1.2,
        masterwork: 1.45,
        mythic: 1.75,
      };
      const mult = qualityMult[quality];
      const nextResources = deductCost(state.resources, bp.cost);
      const xpGain = Math.round(12 * mult);

      // Reinforced Beams directly shave active construction time (or pay Gold if no build is active!)
      if (bp.category === 'beam') {
        const shaveSec = Math.round((bp.baseShaveSeconds ?? 45) * mult);
        const requestedTarget = command.targetBuildingId
          ? state.buildings.find(
              (b) => b.id === command.targetBuildingId && b.construction !== null,
            )
          : undefined;
        const targetId =
          requestedTarget?.id ?? state.buildings.find((b) => b.construction !== null)?.id;
        let nextState: RealmState = {
          ...state,
          resources: targetId
            ? nextResources
            : { ...nextResources, gold: nextResources.gold + Math.round(bp.baseGold * mult) },
          forgeXp: (state.forgeXp ?? 0) + xpGain,
        };
        if (targetId) {
          nextState = applyCommand(nextState, {
            type: 'FORGE_SPEEDUP',
            buildingId: targetId,
            secondsShaved: shaveSec,
            now: command.now,
          });
        }
        return nextState;
      }

      const quenchPowerBonus = command.quench === 'water' ? 1.12 : 1.0;
      const quenchGoldBonus = command.quench === 'oil' ? 1.15 : 1.0;
      const item = {
        id: `itm-${command.now}-${Math.floor(Math.random() * 9999)}`,
        blueprintId: bp.id,
        name: bp.name,
        category: bp.category,
        quality,
        quench: command.quench,
        power: Math.round(bp.basePower * mult * quenchPowerBonus),
        sellGold: Math.round(bp.baseGold * mult * quenchGoldBonus),
        forgedAt: command.now,
      };

      return {
        ...state,
        resources: nextResources,
        inventory: [item, ...(state.inventory ?? [])].slice(0, 60),
        forgeXp: (state.forgeXp ?? 0) + xpGain,
      };
    }

    case 'SELL_FORGED_ITEM': {
      const inv = state.inventory ?? [];
      const item = inv.find((i) => i.id === command.itemId);
      if (!item) return state;
      return {
        ...state,
        resources: { ...state.resources, gold: state.resources.gold + item.sellGold },
        inventory: inv.filter((i) => i.id !== item.id),
      };
    }

    case 'PLACE_HUSBANDRY': {
      const def = HUSBANDRY[command.defId];
      if (!def || !canAfford(state.resources, def.buyCost)) return state;
      const keepLv = state.buildings.find((b) => b.type === 'keep')?.level ?? 1;
      const bounds = getMapBoundsForKeepLevel(keepLv);
      if (!isInsideUnlocked(command.gridX, command.gridY, bounds)) return state;
      const blocked = buildBlockedSet(
        state.buildings,
        state.plots,
        state.naturalNodes ?? [],
        state.husbandry ?? [],
      );
      if (blocked.has(`${command.gridX},${command.gridY}`)) return state;

      const current = state.husbandry ?? [];
      const buildDurationMs = Math.max(45_000, Math.round(def.cycleSeconds * 250));
      return {
        ...state,
        resources: deductCost(state.resources, def.buyCost),
        husbandry: [
          ...current,
          {
            id: `h-${def.id}-${command.now}`,
            defId: def.id,
            gridX: command.gridX,
            gridY: command.gridY,
            level: 0,
            construction: {
              startedAt: command.now,
              endsAt: command.now + buildDurationMs,
              targetLevel: 1,
            },
            lastCollectedAt: command.now,
          },
        ],
      };
    }

    case 'MOVE_HUSBANDRY': {
      const keepLv = state.buildings.find((b) => b.type === 'keep')?.level ?? 1;
      const bounds = getMapBoundsForKeepLevel(keepLv);
      if (!isInsideUnlocked(command.gridX, command.gridY, bounds)) return state;
      const blocked = buildBlockedSet(
        state.buildings,
        state.plots,
        state.naturalNodes ?? [],
        state.husbandry ?? [],
        command.unitId,
      );
      if (blocked.has(`${command.gridX},${command.gridY}`)) return state;
      return {
        ...state,
        husbandry: (state.husbandry ?? []).map((u) =>
          u.id === command.unitId ? { ...u, gridX: command.gridX, gridY: command.gridY } : u,
        ),
      };
    }

    case 'UPGRADE_HUSBANDRY': {
      const unit = (state.husbandry ?? []).find((u) => u.id === command.unitId);
      if (!unit || unit.construction || unit.level >= 5) return state;
      const def = HUSBANDRY[unit.defId];
      if (!def) return state;
      const scale = Math.pow(1.9, unit.level);
      const cost: Partial<ResourceBag> = {};
      for (const [k, v] of Object.entries(def.buyCost)) {
        if (v !== undefined) cost[k as ResourceKey] = Math.round(v * scale);
      }
      if (!canAfford(state.resources, cost)) return state;
      const durationMs = Math.round(90 * Math.pow(2.0, unit.level)) * 1000;
      return {
        ...state,
        resources: deductCost(state.resources, cost),
        husbandry: (state.husbandry ?? []).map((u) =>
          u.id === unit.id
            ? {
                ...u,
                construction: {
                  startedAt: command.now,
                  endsAt: command.now + durationMs,
                  targetLevel: u.level + 1,
                },
              }
            : u,
        ),
      };
    }

    case 'COLLECT_HUSBANDRY': {
      const current = state.husbandry ?? [];
      const unit = current.find((u) => u.id === command.unitId);
      if (!unit || unit.construction) return state;
      const def = HUSBANDRY[unit.defId];
      if (!def) return state;
      const info = getHusbandryPending(unit, command.now);
      if (!info.ready || info.pending <= 0) return state;
      return {
        ...state,
        resources: {
          ...state.resources,
          [def.yieldResource]: state.resources[def.yieldResource] + info.pending,
        },
        husbandry: current.map((u) =>
          u.id === unit.id ? { ...u, lastCollectedAt: command.now } : u,
        ),
      };
    }

    case 'HEAL_VILLAGERS': {
      const sick = state.sickVillagers ?? 0;
      if (sick <= 0) return state;
      const salves = state.artisanal?.salve ?? 0;
      if (salves > 0) {
        return {
          ...state,
          sickVillagers: 0,
          morale: Math.min(100, state.morale + 8),
          artisanal: { ...state.artisanal, salve: salves - 1 },
        };
      }
      const healable = Math.min(sick, Math.floor(state.resources.herbs / 4));
      if (healable <= 0) return state;
      return {
        ...state,
        sickVillagers: sick - healable,
        morale: Math.min(100, state.morale + healable * 2),
        resources: { ...state.resources, herbs: state.resources.herbs - healable * 4 },
      };
    }

    case 'START_CRAFT_ARTISANAL': {
      const recipe = ARTISANAL_RECIPES[command.recipeId];
      if (!recipe || !canAfford(state.resources, recipe.cost)) return state;
      const queue = state.craftingQueue ?? [];
      if (queue.length >= 3) return state;
      return {
        ...state,
        resources: deductCost(state.resources, recipe.cost),
        craftingQueue: [
          ...queue,
          {
            id: `craft-${command.recipeId}-${command.now}-${queue.length}`,
            recipeId: command.recipeId,
            startedAt: command.now,
            endsAt: command.now + recipe.craftSeconds * 1000,
          },
        ],
      };
    }

    case 'HAGGLE_SELL': {
      const mult = Math.max(0.5, Math.min(1.35, command.multiplier));
      if (command.kind === 'forged') {
        const inv = state.inventory ?? [];
        const item = inv.find((i) => i.id === command.id);
        if (!item) return state;
        const payout = Math.round(item.sellGold * mult);
        return {
          ...state,
          resources: { ...state.resources, gold: state.resources.gold + payout },
          inventory: inv.filter((i) => i.id !== item.id),
        };
      }
      const key = command.id as ArtisanalKey;
      const qty = state.artisanal?.[key] ?? 0;
      const recipe = ARTISANAL_RECIPES[key];
      if (qty <= 0 || !recipe) return state;
      const payout = Math.round(recipe.baseSellGold * mult);
      return {
        ...state,
        resources: { ...state.resources, gold: state.resources.gold + payout },
        artisanal: { ...state.artisanal, [key]: qty - 1 },
      };
    }

    case 'RESOLVE_COURT_OUTCOME': {
      // Prevent double-claim or resolving an expired petitioner
      if (!state.activePetitioner) return state;
      // Reject unaffordable negative resource costs (no free-gamble exploit!)
      if (command.resourceDelta) {
        for (const [k, delta] of Object.entries(command.resourceDelta)) {
          if (delta !== undefined && delta < 0) {
            const rk = k as ResourceKey;
            if (state.resources[rk] < Math.abs(delta)) return state;
          }
        }
      }
      const nextResources = { ...state.resources };
      if (command.resourceDelta) {
        for (const [k, delta] of Object.entries(command.resourceDelta)) {
          if (delta === undefined) continue;
          const rk = k as ResourceKey;
          nextResources[rk] = Math.max(0, nextResources[rk] + delta);
        }
      }
      let nextInv = [...(state.inventory ?? [])];
      if (command.removeItemId) {
        nextInv = nextInv.filter((i) => i.id !== command.removeItemId);
      }
      if (command.awardItem) {
        nextInv = [command.awardItem, ...nextInv].slice(0, 60);
      }
      const nextMorale = Math.max(
        10,
        Math.min(100, state.morale + (command.moraleDelta ?? 0)),
      );
      return {
        ...state,
        resources: nextResources,
        morale: nextMorale,
        inventory: nextInv,
        activePetitioner: null,
        nextPetitionerAt: command.now + 12 * 60_000, // Next visitor arrives in ~12 min
      };
    }

    case 'TAVERN_DICE_SETTLE':
      return {
        ...state,
        resources: {
          ...state.resources,
          gold: Math.max(0, state.resources.gold + command.goldDelta),
        },
      };

    case 'UPGRADE_FISHING_ROD': {
      const fg = state.fishingGear ?? { rodLevel: 1, worms: 0, lures: 0 };
      if (fg.rodLevel >= 4) return state;
      const mult = Math.pow(2.2, fg.rodLevel - 1);
      const cost: Partial<ResourceBag> = {
        gold: Math.round(110 * mult),
        wood: Math.round(75 * mult),
        iron: Math.round(12 * mult),
      };
      if (!canAfford(state.resources, cost)) return state;
      return {
        ...state,
        resources: deductCost(state.resources, cost),
        fishingGear: { ...fg, rodLevel: fg.rodLevel + 1 },
      };
    }

    case 'BUY_BAIT': {
      const fg = state.fishingGear ?? { rodLevel: 1, worms: 0, lures: 0 };
      const rawQty =
        typeof command.amount === 'number' && Number.isFinite(command.amount)
          ? command.amount
          : command.kind === 'worm'
            ? 5
            : 2;
      const qty = Math.max(1, Math.min(99, Math.floor(rawQty)));
      const unitGold = command.kind === 'worm' ? 6 : 32;
      const goldCost = unitGold * qty;
      if (state.resources.gold < goldCost) return state;
      return {
        ...state,
        resources: { ...state.resources, gold: state.resources.gold - goldCost },
        fishingGear:
          command.kind === 'worm'
            ? { ...fg, worms: fg.worms + qty }
            : { ...fg, lures: fg.lures + qty },
      };
    }

    case 'CONSUME_BAIT': {
      const fg = state.fishingGear ?? { rodLevel: 1, worms: 0, lures: 0 };
      if (command.kind === 'worm') {
        if (fg.worms <= 0) return state;
        return { ...state, fishingGear: { ...fg, worms: fg.worms - 1 } };
      }
      if (fg.lures <= 0) return state;
      return { ...state, fishingGear: { ...fg, lures: fg.lures - 1 } };
    }

    case 'UPGRADE_HUNTING_BOW': {
      const hg = state.huntingGear ?? { bowLevel: 1, arrows: 0 };
      if (hg.bowLevel >= 4) return state;
      const mult = Math.pow(2.2, hg.bowLevel - 1);
      const cost: Partial<ResourceBag> = {
        gold: Math.round(125 * mult),
        wood: Math.round(85 * mult),
        iron: Math.round(18 * mult),
      };
      if (!canAfford(state.resources, cost)) return state;
      return {
        ...state,
        resources: deductCost(state.resources, cost),
        huntingGear: { ...hg, bowLevel: hg.bowLevel + 1 },
      };
    }

    case 'BUY_ARROWS': {
      const hg = state.huntingGear ?? { bowLevel: 1, arrows: 0 };
      const rawQty =
        typeof command.amount === 'number' && Number.isFinite(command.amount) ? command.amount : 6;
      const qty = Math.max(1, Math.min(99, Math.floor(rawQty)));
      const goldCost = 8 * qty;
      const woodCost = 2 * qty;
      if (state.resources.gold < goldCost || state.resources.wood < woodCost) return state;
      return {
        ...state,
        resources: {
          ...state.resources,
          gold: state.resources.gold - goldCost,
          wood: state.resources.wood - woodCost,
        },
        huntingGear: { ...hg, arrows: hg.arrows + qty },
      };
    }

    case 'BUY_CARAVAN_OFFER': {
      const car = state.activeCaravan;
      if (!car) return state;
      const offer = (car.offers ?? []).find((o) => o.id === command.offerId);
      if (!offer || offer.stock <= 0 || state.resources.gold < offer.priceGold) return state;
      const nextResources = {
        ...state.resources,
        gold: state.resources.gold - offer.priceGold,
      };
      let nextFg = state.fishingGear ?? { rodLevel: 1, worms: 0, lures: 0 };
      let nextHg = state.huntingGear ?? { bowLevel: 1, arrows: 0 };

      if (offer.kind === 'resource' && offer.resource) {
        nextResources[offer.resource] = nextResources[offer.resource] + offer.amount;
      } else if (offer.kind === 'worm') {
        nextFg = { ...nextFg, worms: nextFg.worms + offer.amount };
      } else if (offer.kind === 'lure') {
        nextFg = { ...nextFg, lures: nextFg.lures + offer.amount };
      } else if (offer.kind === 'arrows') {
        nextHg = { ...nextHg, arrows: nextHg.arrows + offer.amount };
      }

      return {
        ...state,
        resources: nextResources,
        fishingGear: nextFg,
        huntingGear: nextHg,
        activeCaravan: {
          ...car,
          offers: car.offers.map((o) =>
            o.id === offer.id ? { ...o, stock: o.stock - 1 } : o,
          ),
        },
      };
    }

    case 'CONSUME_ARROW': {
      const hg = state.huntingGear ?? { bowLevel: 1, arrows: 0 };
      if (hg.arrows <= 0) return state;
      return { ...state, huntingGear: { ...hg, arrows: hg.arrows - 1 } };
    }

    case 'CLAIM_WILDS_CATCH': {
      const trophies = [...(state.trophiesCaught ?? [])];
      if (command.trophyName && !trophies.includes(command.trophyName)) {
        trophies.push(command.trophyName);
      }
      return {
        ...state,
        resources: {
          ...state.resources,
          [command.resource]: state.resources[command.resource] + command.amount,
          gold: state.resources.gold + (command.bonusGold ?? 0),
        },
        trophiesCaught: trophies,
      };
    }

    case 'SET_SEASON_OVERRIDE':
      return {
        ...state,
        seasonConfig: { ...state.seasonConfig, seasonOverride: command.season },
      };

    case 'DISMISS_OFFLINE_SUMMARY':
      return { ...state, lastOfflineSummary: null };

    case 'TOGGLE_BANNER':
      return { ...state, banner: state.banner === 'truce' ? 'war' : 'truce' };

    default:
      return state;
  }
}
