import {
  createEmptyArmyState,
  getArmyUpkeepPerHour,
  getBarracksCapPerClass,
  getClassUsedSpots,
  getInfirmaryHealRatePerHour,
  getInfirmaryLevel,
  getTotalWoundedSoldiers,
  getTrainingGroundsLevel,
} from './army';
import {
  ARTISANAL_RECIPES,
  BUILDINGS,
  CROPS,
  DELVE_DEFS,
  EXPEDITION_REGIONS,
  FORGE_BLUEPRINTS,
  HERO_DEFS,
  HUSBANDRY,
  SETTLER_FAMILIES,
  SOLDIER_CLASSES,
  SOLDIER_CLASS_ORDER,
  getUpgradeCost,
  getUpgradeDurationMs,
} from './catalog';
import { buildBlockedSet, getMapBoundsForKeepLevel, isInsideUnlocked } from './pathfinding';
import type {
  ArtisanalKey,
  BuildingInstance,
  CaravanOffer,
  ExpeditionBiome,
  ExpeditionOffer,
  ForgeQuality,
  ForgedItem,
  GameCommand,
  HeroCandidate,
  HeroInstance,
  OfflineSummary,
  RaidLogEntry,
  RaidPayload,
  RealmState,
  ResourceBag,
  ResourceKey,
  Season,
} from './types';

const SEASONS_ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const OVERGROWTH_GRACE_MS = 24 * MS_PER_HOUR; // 24h after maturity before weeds appear
export const FOOD_UPKEEP_PER_VILLAGER_HR = 0.35;
const BANDIT_CLANS = [
  'Frostfang Marauders',
  'Blackpine Brigands',
  'Ashvale Reavers',
  'Ironjaw Outlaws',
];
const RECRUIT_NAMES = [
  'Garrick',
  'Freya',
  'Rowan',
  'Soren',
  'Astrid',
  'Kael',
  'Sigrid',
  'Oswin',
  'Tove',
  'Halvard',
];

export function generateExpeditionOffers(seed: number, avgHeroLv = 1, count = 4): ExpeditionOffer[] {
  let s = Math.abs(Math.floor(seed)) || 4242;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const pick = <T,>(arr: T[]): T => arr[Math.floor(nextRand() * arr.length)];
  const randInt = (min: number, max: number) => min + Math.floor(nextRand() * (max - min + 1));

  const templates: Array<{
    biome: ExpeditionBiome;
    names: string[];
    xRange: [number, number];
    yRange: [number, number];
    durRange: [number, number];
    buildRewards: (scale: number) => Partial<ResourceBag>;
  }> = [
    {
      biome: 'forest',
      names: ['Mistveil Pine Run', 'Alderbrook Timber Haul', 'Wolfwood Foraging', 'Deepglen Lumber Trek'],
      xRange: [14, 34],
      yRange: [20, 40],
      durRange: [480, 720], // 8-12m
      buildRewards: (sc) => ({
        wood: Math.round(randInt(28, 42) * sc),
        firewood: Math.round(randInt(16, 26) * sc),
        gold: Math.round(randInt(14, 24) * sc),
      }),
    },
    {
      biome: 'crags',
      names: ['Ironcrag Vein Survey', 'Highland Slate Quarry', 'Shatterpeak Ore Run', 'Granite Ridge Patrol'],
      xRange: [64, 84],
      yRange: [20, 40],
      durRange: [900, 1320], // 15-22m
      buildRewards: (sc) => ({
        stone: Math.round(randInt(32, 48) * sc),
        iron: Math.round(randInt(14, 24) * sc),
        gold: Math.round(randInt(24, 38) * sc),
      }),
    },
    {
      biome: 'road',
      names: ['Old Kingsroad Escort', 'Amber Pass Caravan Guard', 'Riverford Toll Patrol', 'Sunhill Spice Run'],
      xRange: [18, 38],
      yRange: [62, 82],
      durRange: [1500, 2100], // 25-35m
      buildRewards: (sc) => ({
        gold: Math.round(randInt(54, 82) * sc),
        herbs: Math.round(randInt(12, 20) * sc),
        wood: Math.round(randInt(16, 26) * sc),
      }),
    },
    {
      biome: 'ruins',
      names: ['Cinderpeak Reliquary', 'Ashen Keep Vault', 'Frostfang Barrow Dig', 'Sunken Barony Salvage'],
      xRange: [64, 84],
      yRange: [62, 82],
      durRange: [2400, 3300], // 40-55m
      buildRewards: (sc) => ({
        gold: Math.round(randInt(85, 130) * sc),
        iron: Math.round(randInt(22, 34) * sc),
        stone: Math.round(randInt(26, 40) * sc),
      }),
    },
  ];

  const scale = 1 + Math.max(0, avgHeroLv - 1) * 0.22;
  const offers: ExpeditionOffer[] = [];
  for (let i = 0; i < count; i++) {
    const tpl = templates[i % templates.length];
    const dur = randInt(tpl.durRange[0], tpl.durRange[1]);
    const minPow = Math.round((24 + i * 24) * (1 + Math.max(0, avgHeroLv - 1) * 0.25));
    offers.push({
      id: `offer-${tpl.biome}-${seed}-${i}`,
      name: pick(tpl.names),
      biome: tpl.biome,
      xPct: randInt(tpl.xRange[0], tpl.xRange[1]),
      yPct: randInt(tpl.yRange[0], tpl.yRange[1]),
      durationSeconds: dur,
      foodCost: Math.round((12 + i * 8) * (1 + Math.max(0, avgHeroLv - 1) * 0.12)),
      minPower: minPow,
      rewards: tpl.buildRewards(scale),
      xpReward: Math.round((36 + i * 32) * scale),
    });
  }
  return offers;
}

export function generateRecruitCandidate(seed: number, avgHeroLv = 1): HeroCandidate {
  const defKeys = Object.keys(HERO_DEFS);
  const s = Math.abs(Math.floor(seed)) || 77;
  const defId = defKeys[s % defKeys.length];
  const customName = RECRUIT_NAMES[(s * 7 + 3) % RECRUIT_NAMES.length];
  const level = Math.max(1, Math.min(5, Math.floor(avgHeroLv)));
  return {
    id: `cand-${seed}`,
    defId,
    customName,
    level,
    cost: {
      gold: Math.round(135 + (level - 1) * 45),
      food: Math.round(45 + (level - 1) * 15),
    },
  };
}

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
    population: 16,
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
    activeSettler: {
      id: `settler-${now}`,
      familyIdx: 0,
      settlersCount: 2,
      arrivedAt: now,
      expiresAt: now + 8 * 60_000,
    },
    nextSettlerAt: now + 16 * 60_000,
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
    storedBeams: 0,
    heroes: [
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
    ],
    recruitPool: [generateRecruitCandidate(now, 1)],
    expeditions: [],
    availableExpeditions: generateExpeditionOffers(now, 1, 4),
    nextExpeditionSpawnAt: now + 18 * 60_000,
    availableDelveIds: ['pine_den', 'sunken_mine'],
    nextDelveSpawnAt: now + 30 * 60_000,
    pendingRaids: [],
    nextRaidAt: now + 48 * 60_000,
    lastRaidReport: null,
    raidHistory: [],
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
  upkeepPerHour?: number;
  sources: { name: string; level: number; amountPerHour: number; synergyPct: number }[];
  globalMultiplier: number;
  hearthLit: boolean;
  bannerWar: boolean;
}

export function getFoodUpkeepPerHour(population: number): number {
  return Math.max(0, population) * FOOD_UPKEEP_PER_VILLAGER_HR;
}

export function getHeroXpToNextLevel(level: number): number {
  return Math.round(80 * Math.pow(1.45, Math.max(0, level - 1)));
}

export function getHeroPower(hero: HeroInstance): number {
  const def = HERO_DEFS[hero.defId];
  if (!def) return 10;
  const weaponPow = hero.equipment.weapon?.power ?? 0;
  const shieldPow = hero.equipment.shield?.power ?? 0;
  const toolPow = hero.equipment.tool?.power ?? 0;
  return def.basePower + (hero.level - 1) * 10 + weaponPow + shieldPow + toolPow;
}

export function getHeroMaxHp(hero: HeroInstance): number {
  const def = HERO_DEFS[hero.defId];
  const shieldBonus = (hero.equipment?.shield?.power ?? 0) * 3;
  return (def?.baseHp ?? 100) + (hero.level - 1) * 18 + shieldBonus;
}

export function getHeroDisplayName(hero: HeroInstance): string {
  return hero.customName || HERO_DEFS[hero.defId]?.name || 'Champion';
}

export function getBusyHeroIds(state: RealmState): Set<string> {
  const busy = new Set<string>();
  for (const job of state.expeditions ?? []) {
    if (!job.claimed) {
      for (const hid of job.heroIds) busy.add(hid);
    }
  }
  return busy;
}

export function getRealmDefensePower(
  state: RealmState,
  defenderHeroIds?: string[],
): {
  total: number;
  keepPower: number;
  towerPower: number;
  heroPower: number;
} {
  const keep = state.buildings.find((b) => b.type === 'keep');
  const keepPower = (keep?.level ?? 1) * 14;
  let towerPower = 0;
  for (const b of state.buildings) {
    if (b.type === 'watchtower' && !b.construction) {
      const adj = getAdjacencyBonusMultiplier(state, b);
      towerPower += Math.round(b.level * 24 * adj.multiplier);
    }
  }
  const busy = getBusyHeroIds(state);
  let heroPower = 0;
  for (const h of state.heroes ?? []) {
    if (busy.has(h.id)) continue;
    if (defenderHeroIds !== undefined && !defenderHeroIds.includes(h.id)) continue;
    const hpRatio = Math.max(0.25, (h.hp ?? getHeroMaxHp(h)) / Math.max(1, getHeroMaxHp(h)));
    heroPower += Math.round(getHeroPower(h) * (0.55 + 0.45 * hpRatio));
  }
  return {
    total: keepPower + towerPower + heroPower,
    keepPower,
    towerPower,
    heroPower,
  };
}

function grantHeroXp(hero: HeroInstance, xpGain: number, badgeTitle?: string): HeroInstance {
  let level = hero.level;
  let xp = hero.xp + Math.max(0, Math.round(xpGain));
  let req = getHeroXpToNextLevel(level);
  const oldMax = getHeroMaxHp(hero);
  while (xp >= req && level < 30) {
    xp -= req;
    level += 1;
    req = getHeroXpToNextLevel(level);
  }
  const titles = [...(hero.titles ?? [])];
  if (badgeTitle && !titles.includes(badgeTitle)) {
    titles.push(badgeTitle);
  }
  const nextHero: HeroInstance = { ...hero, level, xp, titles };
  const newMax = getHeroMaxHp(nextHero);
  const curHp = hero.hp ?? oldMax;
  nextHero.maxHp = newMax;
  nextHero.hp = Math.min(newMax, curHp + Math.max(0, newMax - oldMax));
  return nextHero;
}

function resolveRaidOutcome(
  state: RealmState,
  raid: RaidPayload,
  now: number,
): {
  resources: ResourceBag;
  morale: number;
  heroes: HeroInstance[];
  inventory: ForgedItem[];
  recruitPool: HeroCandidate[];
  report: RaidLogEntry;
} {
  const def = getRealmDefensePower(state, raid.defenderHeroIds);
  const victory = def.total >= raid.strength;
  const nextResources = { ...state.resources };
  let nextMorale = state.morale;
  const nextInventory = [...(state.inventory ?? [])];
  const busy = getBusyHeroIds(state);
  const fallenHeroes: string[] = [];
  const survivingHeroes: HeroInstance[] = [];

  for (const h of state.heroes ?? []) {
    const isDefender =
      !busy.has(h.id) &&
      (raid.defenderHeroIds === undefined || raid.defenderHeroIds.includes(h.id));
    if (!isDefender) {
      survivingHeroes.push(h);
      continue;
    }
    const maxHp = getHeroMaxHp(h);
    const curHp = h.hp ?? maxHp;
    // Healthy defenders survive victorious wars cleanly; wounded defenders or losing wars risk permanent death!
    const dmgPct = victory ? 0.18 : 0.62;
    const dmg = Math.round(maxHp * dmgPct);
    const remHp = curHp - dmg;
    if (remHp <= 0) {
      fallenHeroes.push(getHeroDisplayName(h));
      // Recover forged gear from fallen hero back into Armory Rack
      for (const eq of Object.values(h.equipment ?? {})) {
        if (eq) nextInventory.push(eq);
      }
    } else {
      const updated = grantHeroXp({ ...h, hp: remHp, maxHp }, victory ? 35 : 14);
      survivingHeroes.push(updated);
    }
  }

  let nextRecruitPool = [...(state.recruitPool ?? [])];
  if (fallenHeroes.length > 0 && nextRecruitPool.length < 3) {
    const avgLv =
      survivingHeroes.length > 0
        ? survivingHeroes.reduce((s, h) => s + h.level, 0) / survivingHeroes.length
        : 1;
    nextRecruitPool.push(generateRecruitCandidate(now + fallenHeroes.length * 13, avgLv));
  }

  if (victory) {
    const warBonus = state.banner === 'war' ? 1.25 : 1;
    const lootGained: Partial<ResourceBag> = {
      gold: Math.round((22 + raid.strength * 0.45) * warBonus),
      iron: Math.round((6 + raid.strength * 0.14) * warBonus),
      wood: Math.round((14 + raid.strength * 0.25) * warBonus),
    };
    nextResources.gold += lootGained.gold ?? 0;
    nextResources.iron += lootGained.iron ?? 0;
    nextResources.wood += lootGained.wood ?? 0;
    nextMorale = Math.min(100, nextMorale + 5);
    return {
      resources: nextResources,
      morale: nextMorale,
      heroes: survivingHeroes,
      inventory: nextInventory,
      recruitPool: nextRecruitPool,
      report: {
        id: raid.id,
        attackerName: raid.attackerName,
        victory: true,
        defensePower: def.total,
        raidStrength: raid.strength,
        lootGained,
        fallenHeroes: fallenHeroes.length > 0 ? fallenHeroes : undefined,
        resolvedAt: now,
      },
    };
  }

  // Defeat: Bandits pillage 16% of provisions/gold/wood & drop Morale
  const lootLost: Partial<ResourceBag> = {
    gold: Math.min(Math.floor(nextResources.gold), Math.max(8, Math.round(nextResources.gold * 0.16))),
    food: Math.min(Math.floor(nextResources.food), Math.max(8, Math.round(nextResources.food * 0.16))),
    wood: Math.min(Math.floor(nextResources.wood), Math.max(8, Math.round(nextResources.wood * 0.16))),
  };
  nextResources.gold = Math.max(0, nextResources.gold - (lootLost.gold ?? 0));
  nextResources.food = Math.max(0, nextResources.food - (lootLost.food ?? 0));
  nextResources.wood = Math.max(0, nextResources.wood - (lootLost.wood ?? 0));
  nextMorale = Math.max(35, nextMorale - 10);
  return {
    resources: nextResources,
    morale: nextMorale,
    heroes: survivingHeroes,
    inventory: nextInventory,
    recruitPool: nextRecruitPool,
    report: {
      id: raid.id,
      attackerName: raid.attackerName,
      victory: false,
      defensePower: def.total,
      raidStrength: raid.strength,
      lootLost,
      fallenHeroes: fallenHeroes.length > 0 ? fallenHeroes : undefined,
      resolvedAt: now,
    },
  };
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

  const armyUpkeep = state.army ? getArmyUpkeepPerHour(state.army) : { food: 0, gold: 0 };
  const upkeepPerHour =
    resource === 'food'
      ? getFoodUpkeepPerHour(state.population) + armyUpkeep.food
      : resource === 'gold'
        ? armyUpkeep.gold
        : 0;

  return {
    resource,
    totalPerHour: totalPerHour - upkeepPerHour,
    upkeepPerHour: upkeepPerHour > 0 ? upkeepPerHour : undefined,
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
  let cottageCompleted = false;
  const nextBuildings = state.buildings.map((b) => {
    if (b.construction && now >= b.construction.endsAt) {
      completedBuildings.push(BUILDINGS[b.type].name);
      if (b.type === 'cottage') cottageCompleted = true;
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

  // 3b. Artisanal Crafting jobs stay in craftingQueue when finished until manually claimed in Kitchen!
  const nextArtisanal: Record<ArtisanalKey, number> = {
    bread: state.artisanal?.bread ?? 0,
    ale: state.artisanal?.ale ?? 0,
    salve: state.artisanal?.salve ?? 0,
  };
  const remainingCrafting = [...(state.craftingQueue ?? [])];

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

  // 4a. Army Queue Completion, Tier Research, Field Infirmary Passive Healing & Upkeep
  const curArmy = state.army ?? createEmptyArmyState();
  const nextGarrison = {
    footmen: [...curArmy.garrison.footmen] as [number, number, number, number, number],
    pikemen: [...curArmy.garrison.pikemen] as [number, number, number, number, number],
    archers: [...curArmy.garrison.archers] as [number, number, number, number, number],
    crossbowmen: [...curArmy.garrison.crossbowmen] as [number, number, number, number, number],
    cavalry: [...curArmy.garrison.cavalry] as [number, number, number, number, number],
    siege: [...curArmy.garrison.siege] as [number, number, number, number, number],
  };
  const nextWounded = {
    footmen: [...curArmy.wounded.footmen] as [number, number, number, number, number],
    pikemen: [...curArmy.wounded.pikemen] as [number, number, number, number, number],
    archers: [...curArmy.wounded.archers] as [number, number, number, number, number],
    crossbowmen: [...curArmy.wounded.crossbowmen] as [number, number, number, number, number],
    cavalry: [...curArmy.wounded.cavalry] as [number, number, number, number, number],
    siege: [...curArmy.wounded.siege] as [number, number, number, number, number],
  };
  const remainingRecruitQueue = [];
  for (const job of curArmy.recruitQueue) {
    if (now >= job.endsAt) {
      const tIdx = Math.max(0, Math.min(4, job.tier - 1));
      nextGarrison[job.soldierClass][tIdx] += job.count;
    } else {
      remainingRecruitQueue.push(job);
    }
  }
  const nextUnlockedTiers = { ...curArmy.unlockedTiers };
  let nextResearch = curArmy.tierResearch;
  if (nextResearch && now >= nextResearch.endsAt) {
    nextUnlockedTiers[nextResearch.soldierClass] = Math.min(5, nextResearch.targetTier);
    nextResearch = null;
  }

  // Field Infirmary passive healing of wounded survivors
  const healRateHr = getInfirmaryHealRatePerHour(nextBuildings);
  let healAcc = (curArmy.infirmaryHealProgress ?? 0) + healRateHr * elapsedHours;
  let toHeal = Math.floor(healAcc);
  if (toHeal > 0) {
    healAcc -= toHeal;
    outerHeal: for (const cls of SOLDIER_CLASS_ORDER) {
      for (let t = 4; t >= 0; t--) {
        if (nextWounded[cls][t] > 0) {
          const moved = Math.min(toHeal, nextWounded[cls][t]);
          nextWounded[cls][t] -= moved;
          nextGarrison[cls][t] += moved;
          toHeal -= moved;
          if (toHeal <= 0) break outerHeal;
        }
      }
    }
  }

  // Gentle army morale drift toward Training Grounds baseline (55 + lv * 8)
  const tgLv = getTrainingGroundsLevel(nextBuildings);
  const targetArmyMorale = Math.min(100, 55 + tgLv * 8);
  const nextArmyMorale =
    curArmy.morale > targetArmyMorale
      ? Math.max(targetArmyMorale, curArmy.morale - 2.5 * elapsedHours)
      : Math.min(targetArmyMorale, curArmy.morale + 3.0 * elapsedHours);

  const nextArmy = {
    ...curArmy,
    garrison: nextGarrison,
    wounded: nextWounded,
    unlockedTiers: nextUnlockedTiers,
    recruitQueue: remainingRecruitQueue,
    tierResearch: nextResearch,
    morale: nextArmyMorale,
    infirmaryHealProgress: Math.min(1, healAcc),
  };

  // 4b. Passive Villager & Army Food/Gold Upkeep
  const armyUpkeep = getArmyUpkeepPerHour(nextArmy);
  const foodDrain = (getFoodUpkeepPerHour(state.population) + armyUpkeep.food) * elapsedHours;
  const goldDrain = armyUpkeep.gold * elapsedHours;
  nextResources.gold = Math.max(0, nextResources.gold - goldDrain);
  const foodAfterDrain = nextResources.food - foodDrain;
  const ranOutOfFood = foodAfterDrain <= 0 && foodDrain > 0;
  nextResources.food = Math.max(0, foodAfterDrain);
  if (gained.food !== undefined) {
    gained.food = Math.max(0, gained.food - foodDrain);
  }
  if (ranOutOfFood) {
    nextMorale = Math.max(35, nextMorale - 3 * elapsedHours);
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

  // 6c. AI Bandit War Lifecycle (unannounced random arrival -> approaching prep -> 45s live active fighting -> battle report)
  let nextRaids = [...(state.pendingRaids ?? [])];
  let nextRaidAt = state.nextRaidAt ?? now + 24 * 60_000;
  let nextLastRaidReport = state.lastRaidReport ?? null;
  let nextRaidHistory = [...(state.raidHistory ?? [])];
  let nextHeroes = state.heroes ?? [];
  let nextInventory = [...(state.inventory ?? [])];
  let nextRecruitPool = [...(state.recruitPool ?? [])];
  const activeUnresolved = nextRaids.filter((r) => !r.resolved);

  if (activeUnresolved.length > 0) {
    const updatedRaids: RaidPayload[] = [];
    for (const raid of nextRaids) {
      if (raid.resolved) {
        updatedRaids.push(raid);
        continue;
      }
      const phase = raid.phase ?? 'approaching';
      if (phase === 'approaching' && now >= raid.arrivesAt) {
        const battleEndsAt = raid.arrivesAt + 45_000;
        if (now >= battleEndsAt) {
          // Offline time jumped past the 45s battle -> resolve cleanly
          const tempState: RealmState = {
            ...state,
            resources: nextResources,
            morale: nextMorale,
            buildings: nextBuildings,
            heroes: nextHeroes,
            inventory: nextInventory,
            recruitPool: nextRecruitPool,
          };
          const res = resolveRaidOutcome(tempState, raid, now);
          Object.assign(nextResources, res.resources);
          nextMorale = res.morale;
          nextHeroes = res.heroes;
          nextInventory = res.inventory;
          nextRecruitPool = res.recruitPool;
          nextLastRaidReport = res.report;
          nextRaidHistory = [res.report, ...nextRaidHistory].slice(0, 12);
          const randGapMin = 45 + (Math.floor(now / 1000) % 30); // unpredictable 45-74 min
          nextRaidAt = now + randGapMin * 60_000;
          updatedRaids.push({ ...raid, phase: 'fighting', battleEndsAt, resolved: true });
        } else {
          // Transition into active 45s fighting phase!
          updatedRaids.push({ ...raid, phase: 'fighting', battleEndsAt });
        }
      } else if (phase === 'fighting' && raid.battleEndsAt && now >= raid.battleEndsAt) {
        const tempState: RealmState = {
          ...state,
          resources: nextResources,
          morale: nextMorale,
          buildings: nextBuildings,
          heroes: nextHeroes,
          inventory: nextInventory,
          recruitPool: nextRecruitPool,
        };
        const res = resolveRaidOutcome(tempState, raid, now);
        Object.assign(nextResources, res.resources);
        nextMorale = res.morale;
        nextHeroes = res.heroes;
        nextInventory = res.inventory;
        nextRecruitPool = res.recruitPool;
        nextLastRaidReport = res.report;
        nextRaidHistory = [res.report, ...nextRaidHistory].slice(0, 12);
        const randGapMin = 45 + (Math.floor(now / 1000) % 30);
        nextRaidAt = now + randGapMin * 60_000;
        updatedRaids.push({ ...raid, resolved: true });
      } else {
        updatedRaids.push(raid);
      }
    }
    nextRaids = updatedRaids.slice(-6);
  } else if (now >= nextRaidAt) {
    const keepLv = nextBuildings.find((b) => b.type === 'keep')?.level ?? 1;
    const baseStr = 26 + keepLv * 18 + Math.max(0, nextHeroes.length - 1) * 14;
    const bannerMult = state.banner === 'truce' ? 0.78 : 1.15;
    const randGapMin = 45 + (Math.floor(now / 1000) % 30);
    nextRaids = [
      ...nextRaids.slice(-5),
      {
        id: `raid-${now}`,
        attackerType: 'bandit',
        attackerName: BANDIT_CLANS[Math.floor(now / 1000) % BANDIT_CLANS.length],
        launchedAt: now,
        arrivesAt: now + 4 * 60_000, // 4 min prep & scouting window!
        strength: Math.round(baseStr * bannerMult),
        resolved: false,
        phase: 'approaching',
        scouted: false,
      },
    ];
    nextRaidAt = now + randGapMin * 60_000;
  }

  // 6d. Rotating Randomized Expeditions: replenish 1 new contract every 18m in a FREE (non-overlapping!) biome
  let nextAvailableExpeditions = [...(state.availableExpeditions ?? [])];
  let nextExpeditionSpawnAt = state.nextExpeditionSpawnAt ?? now + 18 * 60_000;
  const occupiedBiomes = new Set<string>([
    ...nextAvailableExpeditions.map((o) => o.biome),
    ...(state.expeditions ?? []).map((j) => j.biome),
  ]);
  const avgHeroLv =
    nextHeroes.length > 0
      ? nextHeroes.reduce((s, h) => s + h.level, 0) / nextHeroes.length
      : 1;
  if (occupiedBiomes.size < 4 && now >= nextExpeditionSpawnAt) {
    const fresh = generateExpeditionOffers(now + nextAvailableExpeditions.length * 97, avgHeroLv, 4);
    const pickNew = fresh.find((o) => !occupiedBiomes.has(o.biome));
    if (pickNew) {
      nextAvailableExpeditions.push(pickNew);
    }
    nextExpeditionSpawnAt = now + 18 * 60_000;
  }

  // 6e. Rare Frontier Delves / Boss Raids: max 2 active on board, replenish 1 every 30m!
  let nextAvailableDelveIds = [...(state.availableDelveIds ?? ['pine_den', 'sunken_mine'])];
  let nextDelveSpawnAt = state.nextDelveSpawnAt ?? now + 30 * 60_000;
  if (nextAvailableDelveIds.length < 2 && now >= nextDelveSpawnAt) {
    const allDelveIds = DELVE_DEFS.map((d) => d.id);
    const missing = allDelveIds.filter((id) => !nextAvailableDelveIds.includes(id));
    if (missing.length > 0) {
      const pickIdx = Math.floor(now / 1000) % missing.length;
      nextAvailableDelveIds.push(missing[pickIdx]);
    }
    nextDelveSpawnAt = now + 30 * 60_000;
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
      ranOutOfFood,
      overgrownPlots,
      readyCrops,
      readyHusbandry,
    };
  }

  const keepLevel = nextBuildings.find((b) => b.type === 'keep')?.level ?? state.age;
  const nextAge = Math.min(7, Math.max(state.age, keepLevel));
  const housingCap = getPopulationCap(nextBuildings);
  const nextPopulation = cottageCompleted
    ? Math.min(housingCap, state.population + 2)
    : Math.min(housingCap, Math.max(1, state.population));

  // 6b. Settler Arrivals: Completing a Cottage immediately draws a wandering settler family,
  // and open housing beds periodically attract new homesteaders along the valley road!
  let nextSettler = state.activeSettler ?? null;
  let nextSettlerAt = state.nextSettlerAt ?? now + 16 * 60_000;
  if (cottageCompleted && !nextSettler) {
    const openBeds = Math.max(1, housingCap - nextPopulation);
    nextSettler = {
      id: `settler-${now}`,
      familyIdx: Math.floor(now / 1000) % SETTLER_FAMILIES.length,
      settlersCount: Math.min(2, openBeds),
      arrivedAt: now,
      expiresAt: now + 8 * 60_000,
    };
  } else if (nextSettler && now >= nextSettler.expiresAt) {
    nextSettler = null;
    nextSettlerAt = now + 16 * 60_000;
  } else if (!nextSettler && nextPopulation < housingCap && now >= nextSettlerAt) {
    const openBeds = Math.max(1, housingCap - nextPopulation);
    nextSettler = {
      id: `settler-${now}`,
      familyIdx: Math.floor(now / 1000) % SETTLER_FAMILIES.length,
      settlersCount: Math.min(2, openBeds),
      arrivedAt: now,
      expiresAt: now + 8 * 60_000,
    };
  }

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
    army: nextArmy,
    plots: nextPlots,
    husbandry: nextHusbandry,
    artisanal: nextArtisanal,
    craftingQueue: remainingCrafting,
    activePetitioner: nextPetitioner,
    nextPetitionerAt,
    activeSettler: nextSettler,
    nextSettlerAt,
    activeCaravan: nextCaravan,
    nextCaravanAt,
    heroes: nextHeroes,
    inventory: nextInventory,
    recruitPool: nextRecruitPool,
    availableExpeditions: nextAvailableExpeditions,
    nextExpeditionSpawnAt,
    availableDelveIds: nextAvailableDelveIds,
    nextDelveSpawnAt,
    pendingRaids: nextRaids,
    nextRaidAt,
    lastRaidReport: nextLastRaidReport,
    raidHistory: nextRaidHistory,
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
        activeSettler: state.activeSettler
          ? {
              ...state.activeSettler,
              arrivedAt: state.activeSettler.arrivedAt - shiftMs,
              expiresAt: state.activeSettler.expiresAt - shiftMs,
            }
          : null,
        nextSettlerAt: (state.nextSettlerAt ?? command.now) - shiftMs,
        expeditions: (state.expeditions ?? []).map((e) => ({
          ...e,
          startedAt: e.startedAt - shiftMs,
          endsAt: e.endsAt - shiftMs,
        })),
        pendingRaids: (state.pendingRaids ?? []).map((r) => ({
          ...r,
          launchedAt: r.launchedAt - shiftMs,
          arrivesAt: r.arrivesAt - shiftMs,
        })),
        nextRaidAt: (state.nextRaidAt ?? command.now) - shiftMs,
        nextDelveAt: state.nextDelveAt ? state.nextDelveAt - shiftMs : undefined,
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

      // Reinforced Beams directly shave active construction time OR stock up into storedBeams (NEVER sold!)
      if (bp.category === 'beam') {
        const shaveSec = Math.round((bp.baseShaveSeconds ?? 60) * mult);
        const requestedTarget = command.targetBuildingId
          ? state.buildings.find(
              (b) => b.id === command.targetBuildingId && b.construction !== null,
            ) ??
            (state.husbandry ?? []).find(
              (u) => u.id === command.targetBuildingId && Boolean(u.construction),
            )
          : undefined;
        const targetId =
          requestedTarget?.id ??
          state.buildings.find((b) => b.construction !== null)?.id ??
          (state.husbandry ?? []).find((u) => Boolean(u.construction))?.id;
        let nextState: RealmState = {
          ...state,
          resources: nextResources,
          storedBeams: targetId ? (state.storedBeams ?? 0) : (state.storedBeams ?? 0) + 1,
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
        allowedRoles: bp.allowedRoles,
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

    case 'RESOLVE_SETTLER_ARRIVAL': {
      const settler = state.activeSettler;
      if (!settler) return state;
      if (command.action === 'decline') {
        return {
          ...state,
          activeSettler: null,
          nextSettlerAt: command.now + 16 * 60_000,
        };
      }
      const family = SETTLER_FAMILIES[settler.familyIdx % SETTLER_FAMILIES.length];
      let nextResources = { ...state.resources };
      if (command.action === 'feast') {
        if (!canAfford(nextResources, family.feastCost)) return state;
        nextResources = deductCost(nextResources, family.feastCost);
      }
      const gift = command.action === 'feast' ? family.feastGift : family.welcomeGift;
      for (const [k, v] of Object.entries(gift)) {
        if (v !== undefined) {
          const rk = k as ResourceKey;
          nextResources[rk] = Math.max(0, nextResources[rk] + v);
        }
      }
      const housingCap = getPopulationCap(state.buildings);
      const nextPopulation = Math.min(housingCap, state.population + settler.settlersCount);
      const moraleGain = command.action === 'feast' ? 6 : 2;
      return {
        ...state,
        resources: nextResources,
        population: nextPopulation,
        morale: Math.min(100, state.morale + moraleGain),
        activeSettler: null,
        nextSettlerAt: command.now + 16 * 60_000,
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

    case 'RECRUIT_HERO': {
      const def = HERO_DEFS[command.heroDefId];
      if (!def) return state;
      const current = state.heroes ?? [];
      if (current.some((h) => h.defId === def.id && !h.customName)) return state;
      if (!canAfford(state.resources, def.recruitCost)) return state;
      const newHero: HeroInstance = {
        id: `hero-${def.id}`,
        defId: def.id,
        level: 1,
        xp: 0,
        hp: def.baseHp,
        maxHp: def.baseHp,
        equipment: {},
        titles: [def.title],
      };
      return {
        ...state,
        resources: deductCost(state.resources, def.recruitCost),
        heroes: [...current, newHero],
      };
    }

    case 'RECRUIT_CANDIDATE': {
      const pool = state.recruitPool ?? [];
      const cand = pool.find((c) => c.id === command.candidateId);
      if (!cand) return state;
      if ((state.heroes ?? []).length >= 6) return state;
      if (!canAfford(state.resources, cand.cost)) return state;
      const def = HERO_DEFS[cand.defId];
      if (!def) return state;
      const maxHp = def.baseHp + (cand.level - 1) * 18;
      const newHero: HeroInstance = {
        id: `hero-${cand.id}`,
        defId: cand.defId,
        customName: cand.customName,
        level: cand.level,
        xp: 0,
        hp: maxHp,
        maxHp,
        equipment: {},
        titles: [def.title],
      };
      return {
        ...state,
        resources: deductCost(state.resources, cand.cost),
        heroes: [...(state.heroes ?? []), newHero],
        recruitPool: pool.filter((c) => c.id !== cand.id),
      };
    }

    case 'HEAL_HERO': {
      const hero = (state.heroes ?? []).find((h) => h.id === command.heroId);
      if (!hero) return state;
      const maxHp = getHeroMaxHp(hero);
      const curHp = hero.hp ?? maxHp;
      if (curHp >= maxHp) return state;
      const salves = state.artisanal?.salve ?? 0;
      if (salves > 0) {
        return {
          ...state,
          artisanal: { ...state.artisanal, salve: salves - 1 },
          heroes: state.heroes.map((h) => (h.id === hero.id ? { ...h, hp: maxHp, maxHp } : h)),
        };
      }
      const healCost: Partial<ResourceBag> = { herbs: 6, food: 12 };
      if (!canAfford(state.resources, healCost)) return state;
      return {
        ...state,
        resources: deductCost(state.resources, healCost),
        heroes: state.heroes.map((h) => (h.id === hero.id ? { ...h, hp: maxHp, maxHp } : h)),
      };
    }

    case 'USE_STORED_BEAM': {
      const beams = state.storedBeams ?? 0;
      if (beams <= 0) return state;
      const target =
        state.buildings.find((b) => b.id === command.buildingId && b.construction !== null) ??
        (state.husbandry ?? []).find((u) => u.id === command.buildingId && Boolean(u.construction));
      if (!target) return state;
      const spentState: RealmState = { ...state, storedBeams: beams - 1 };
      return applyCommand(spentState, {
        type: 'FORGE_SPEEDUP',
        buildingId: target.id,
        secondsShaved: 60,
        now: command.now,
      });
    }

    case 'CLAIM_CRAFT_ARTISANAL': {
      const queue = state.craftingQueue ?? [];
      const job = queue.find((j) => j.id === command.jobId);
      if (!job || command.now < job.endsAt) return state;
      const curArt = state.artisanal ?? { bread: 0, ale: 0, salve: 0 };
      return {
        ...state,
        artisanal: {
          ...curArt,
          [job.recipeId]: (curArt[job.recipeId] ?? 0) + 1,
        },
        craftingQueue: queue.filter((j) => j.id !== job.id),
      };
    }

    case 'EQUIP_ITEM': {
      const busy = getBusyHeroIds(state);
      if (busy.has(command.heroId)) return state;
      const hero = (state.heroes ?? []).find((h) => h.id === command.heroId);
      const item = (state.inventory ?? []).find((i) => i.id === command.itemId);
      if (!hero || !item) return state;
      const heroDef = HERO_DEFS[hero.defId];
      if (
        item.allowedRoles &&
        item.allowedRoles.length > 0 &&
        heroDef &&
        !item.allowedRoles.includes(heroDef.role)
      ) {
        return state;
      }
      const prevEquipped = hero.equipment[item.category];
      const nextInventory = state.inventory.filter((i) => i.id !== item.id);
      if (prevEquipped) nextInventory.push(prevEquipped);
      return {
        ...state,
        inventory: nextInventory,
        heroes: state.heroes.map((h) => {
          if (h.id !== hero.id) return h;
          const updated = { ...h, equipment: { ...h.equipment, [item.category]: item } };
          const nextMax = getHeroMaxHp(updated);
          return { ...updated, maxHp: nextMax, hp: Math.min(nextMax, h.hp ?? nextMax) };
        }),
      };
    }

    case 'UNEQUIP_ITEM': {
      const busy = getBusyHeroIds(state);
      if (busy.has(command.heroId)) return state;
      const hero = (state.heroes ?? []).find((h) => h.id === command.heroId);
      const equipped = hero?.equipment[command.slot];
      if (!hero || !equipped) return state;
      const nextEq = { ...hero.equipment };
      delete nextEq[command.slot];
      return {
        ...state,
        inventory: [...(state.inventory ?? []), equipped],
        heroes: state.heroes.map((h) => {
          if (h.id !== hero.id) return h;
          const updated = { ...h, equipment: nextEq };
          const nextMax = getHeroMaxHp(updated);
          return { ...updated, maxHp: nextMax, hp: Math.min(nextMax, h.hp ?? nextMax) };
        }),
      };
    }

    case 'START_DELVE': {
      const delve = DELVE_DEFS.find((d) => d.id === command.delveId);
      if (!delve) return state;
      const avail = state.availableDelveIds ?? DELVE_DEFS.map((d) => d.id);
      if (!avail.includes(delve.id)) return state;
      if (state.resources.food < delve.foodCost) return state;
      const busy = getBusyHeroIds(state);
      const chosenIds = Array.from(new Set(command.heroIds ?? [])).slice(0, 4);
      const chosen = (state.heroes ?? []).filter(
        (h) =>
          chosenIds.includes(h.id) &&
          !busy.has(h.id) &&
          (h.cooldownUntil ?? 0) <= command.now &&
          (h.hp ?? getHeroMaxHp(h)) > 0,
      );
      if (chosen.length === 0 || chosen.length !== chosenIds.length) return state;
      const cdUntil = command.now + delve.cooldownSeconds * 1000;
      return {
        ...state,
        resources: {
          ...state.resources,
          food: Math.max(0, state.resources.food - delve.foodCost),
        },
        availableDelveIds: avail.filter((id) => id !== delve.id),
        nextDelveSpawnAt: command.now + 30 * 60_000,
        heroes: state.heroes.map((h) =>
          chosenIds.includes(h.id) ? { ...h, cooldownUntil: cdUntil } : h,
        ),
      };
    }

    case 'COMPLETE_DELVE': {
      const delve = DELVE_DEFS.find((d) => d.id === command.delveId);
      if (!delve) return state;
      const chosenIds = Array.from(new Set(command.heroIds ?? []));
      if (chosenIds.length === 0) return state;

      const nextResources: ResourceBag = { ...state.resources };
      if (command.victory) {
        for (const [k, v] of Object.entries(delve.rewards)) {
          if (v !== undefined) {
            nextResources[k as ResourceKey] += v;
          }
        }
      }
      const xpAward = command.victory ? delve.xpReward : Math.round(delve.xpReward * 0.25);
      const hpRatio = Math.max(
        0.12,
        Math.min(1, command.hpRemainingRatio ?? (command.victory ? 0.72 : 0.25)),
      );
      const nextHeroes = (state.heroes ?? []).map((h) => {
        if (!chosenIds.includes(h.id)) return h;
        const maxHp = getHeroMaxHp(h);
        const nextHp = Math.max(10, Math.round(maxHp * hpRatio));
        return grantHeroXp(
          { ...h, hp: nextHp, maxHp },
          xpAward,
          command.victory ? delve.badgeTitle : undefined,
        );
      });
      return {
        ...state,
        resources: nextResources,
        heroes: nextHeroes,
      };
    }

    case 'START_EXPEDITION': {
      const offers = state.availableExpeditions ?? [];
      const offer = offers.find((o) => o.id === command.regionId);
      const fallbackRegion = EXPEDITION_REGIONS.find((r) => r.id === command.regionId);
      const target = offer ?? (fallbackRegion
        ? {
            id: fallbackRegion.id,
            name: fallbackRegion.name,
            biome: 'forest' as ExpeditionBiome,
            xPct: fallbackRegion.xPct,
            yPct: fallbackRegion.yPct,
            durationSeconds: fallbackRegion.durationSeconds,
            foodCost: fallbackRegion.foodCost,
            minPower: fallbackRegion.minPower,
            rewards: fallbackRegion.rewards,
            xpReward: fallbackRegion.xpReward,
          }
        : null);
      if (!target) return state;
      if (state.resources.food < target.foodCost) return state;
      const uniqueIds = Array.from(new Set(command.heroIds)).slice(0, 2);
      if (uniqueIds.length === 0) return state;
      const busy = getBusyHeroIds(state);
      const chosen = (state.heroes ?? []).filter(
        (h) =>
          uniqueIds.includes(h.id) &&
          !busy.has(h.id) &&
          (h.cooldownUntil ?? 0) <= command.now &&
          (h.hp ?? getHeroMaxHp(h)) > 0,
      );
      if (chosen.length !== uniqueIds.length) return state;
      const totalPower = chosen.reduce((sum, h) => sum + getHeroPower(h), 0);
      if (totalPower < target.minPower) return state;

      const job = {
        id: `exp-${target.id}-${command.now}`,
        regionId: target.id,
        name: target.name,
        biome: target.biome,
        xPct: target.xPct,
        yPct: target.yPct,
        minPower: target.minPower,
        rewards: target.rewards,
        xpReward: target.xpReward,
        heroIds: uniqueIds,
        startedAt: command.now,
        endsAt: command.now + target.durationSeconds * 1000,
        claimed: false,
      };
      return {
        ...state,
        resources: { ...state.resources, food: state.resources.food - target.foodCost },
        expeditions: [...(state.expeditions ?? []), job],
        availableExpeditions: offers.filter((o) => o.id !== target.id),
        nextExpeditionSpawnAt: command.now + 18 * 60_000,
      };
    }

    case 'CLAIM_EXPEDITION': {
      const job = (state.expeditions ?? []).find((j) => j.id === command.jobId);
      if (!job || job.claimed || command.now < job.endsAt) return state;
      const party = (state.heroes ?? []).filter((h) => job.heroIds.includes(h.id));
      const partyPower = party.reduce((sum, h) => sum + getHeroPower(h), 0);
      const bonusMult = partyPower >= job.minPower * 1.4 ? 1.15 : 1.0;

      const nextResources = { ...state.resources };
      for (const [k, v] of Object.entries(job.rewards)) {
        if (v !== undefined) {
          nextResources[k as ResourceKey] += Math.round(v * bonusMult);
        }
      }
      const restUntil = command.now + 12 * 60_000; // 12m post-expedition rest cooldown
      const nextHeroes = (state.heroes ?? []).map((h) => {
        if (!job.heroIds.includes(h.id)) return h;
        const maxHp = getHeroMaxHp(h);
        const curHp = h.hp ?? maxHp;
        const nextHp = Math.max(10, curHp - Math.round(maxHp * 0.14));
        return grantHeroXp({ ...h, hp: nextHp, maxHp, cooldownUntil: restUntil }, job.xpReward);
      });
      return {
        ...state,
        resources: nextResources,
        heroes: nextHeroes,
        expeditions: state.expeditions.filter((j) => j.id !== job.id),
      };
    }

    case 'SCOUT_RAID': {
      const raid = (state.pendingRaids ?? []).find((r) => r.id === command.raidId && !r.resolved);
      if (!raid || raid.scouted) return state;
      const scoutCost: Partial<ResourceBag> = { gold: 15, food: 5 };
      if (!canAfford(state.resources, scoutCost)) return state;
      return {
        ...state,
        resources: deductCost(state.resources, scoutCost),
        pendingRaids: state.pendingRaids.map((r) =>
          r.id === raid.id ? { ...r, scouted: true } : r,
        ),
      };
    }

    case 'ENGAGE_RAID': {
      const raid = (state.pendingRaids ?? []).find(
        (r) => r.id === command.raidId && !r.resolved && (r.phase ?? 'approaching') === 'approaching',
      );
      if (!raid) return state;
      return {
        ...state,
        pendingRaids: state.pendingRaids.map((r) =>
          r.id === raid.id
            ? {
                ...r,
                phase: 'fighting',
                defenderHeroIds: command.heroIds,
                battleEndsAt: command.now + 45_000,
              }
            : r,
        ),
      };
    }

    case 'RESOLVE_RAID': {
      const raid = (state.pendingRaids ?? []).find((r) => r.id === command.raidId && !r.resolved);
      if (!raid) return state;
      const res = resolveRaidOutcome(state, raid, command.now);
      const randGapMin = 45 + (Math.floor(command.now / 1000) % 30);
      return {
        ...state,
        resources: res.resources,
        morale: res.morale,
        heroes: res.heroes,
        inventory: res.inventory,
        recruitPool: res.recruitPool,
        lastRaidReport: res.report,
        raidHistory: [res.report, ...(state.raidHistory ?? [])].slice(0, 12),
        pendingRaids: state.pendingRaids.map((r) =>
          r.id === raid.id ? { ...r, resolved: true } : r,
        ),
        nextRaidAt: command.now + randGapMin * 60_000,
      };
    }

    case 'DISMISS_RAID_REPORT':
      return { ...state, lastRaidReport: null };


    // =========================================================
    // MILESTONE 1: ARMY, BARRACKS, TRAINING GROUNDS & INFIRMARY
    // =========================================================
    case 'RECRUIT_SOLDIERS': {
      const def = SOLDIER_CLASSES[command.soldierClass];
      if (!def) return state;
      const count = Math.max(1, Math.min(25, Math.floor(command.count)));
      const army = state.army ?? createEmptyArmyState();
      const maxUnlocked = army.unlockedTiers[command.soldierClass] ?? 1;
      if (command.tier < 1 || command.tier > maxUnlocked) return state;

      const cap = getBarracksCapPerClass(state.buildings);
      const used = getClassUsedSpots(army, command.soldierClass);
      if (cap <= 0 || used + count > cap) return state;

      const tierSpec = def.tiers[command.tier - 1];
      const totalCost: Partial<ResourceBag> = {};
      for (const [k, v] of Object.entries(tierSpec.recruitCost)) {
        if (v !== undefined) totalCost[k as ResourceKey] = v * count;
      }
      if (!canAfford(state.resources, totalCost)) return state;

      const job = {
        id: `rec-${command.now}-${Math.floor(Math.random() * 9999)}`,
        soldierClass: command.soldierClass,
        tier: command.tier,
        count,
        startedAt: command.now,
        endsAt: command.now + tierSpec.recruitSeconds * count * 1000,
      };
      return {
        ...state,
        resources: deductCost(state.resources, totalCost),
        army: {
          ...army,
          recruitQueue: [...army.recruitQueue, job],
        },
      };
    }

    case 'START_SOLDIER_RESEARCH': {
      const def = SOLDIER_CLASSES[command.soldierClass];
      if (!def) return state;
      const army = state.army ?? createEmptyArmyState();
      if (army.tierResearch) return state;
      const curTier = army.unlockedTiers[command.soldierClass] ?? 1;
      if (curTier >= 5) return state;
      const targetTier = curTier + 1;
      const tgLv = getTrainingGroundsLevel(state.buildings);
      if (tgLv < targetTier) return state; // Training Grounds Lv.2 unlocks Tier 2, Lv.5 unlocks Tier 5!

      const cost = def.researchCosts[targetTier - 2];
      const durSec = def.researchSeconds[targetTier - 2];
      if (!cost || !canAfford(state.resources, cost)) return state;

      return {
        ...state,
        resources: deductCost(state.resources, cost),
        army: {
          ...army,
          tierResearch: {
            soldierClass: command.soldierClass,
            targetTier,
            startedAt: command.now,
            endsAt: command.now + durSec * 1000,
          },
        },
      };
    }

    case 'HOLD_ARMY_ATTRACTION': {
      const tgLv = getTrainingGroundsLevel(state.buildings);
      const army = state.army ?? createEmptyArmyState();
      if (tgLv <= 0) return state;
      if (command.now - army.lastAttractionAt < 15 * 60_000) return state;
      const cost: Partial<ResourceBag> = { food: 25, gold: 20 };
      if (!canAfford(state.resources, cost)) return state;
      return {
        ...state,
        resources: deductCost(state.resources, cost),
        army: {
          ...army,
          morale: Math.min(100, army.morale + 18),
          lastAttractionAt: command.now,
        },
      };
    }

    case 'TREAT_WOUNDED_SOLDIERS': {
      const infLv = getInfirmaryLevel(state.buildings);
      const army = state.army ?? createEmptyArmyState();
      if (infLv <= 0 || getTotalWoundedSoldiers(army) <= 0) return state;

      const hasSalve = (state.artisanal?.salve ?? 0) > 0;
      if (!hasSalve && state.resources.herbs < 10) return state;

      let toHeal = 8 + infLv * 4;
      const nextGarrison = {
        footmen: [...army.garrison.footmen] as [number, number, number, number, number],
        pikemen: [...army.garrison.pikemen] as [number, number, number, number, number],
        archers: [...army.garrison.archers] as [number, number, number, number, number],
        crossbowmen: [...army.garrison.crossbowmen] as [number, number, number, number, number],
        cavalry: [...army.garrison.cavalry] as [number, number, number, number, number],
        siege: [...army.garrison.siege] as [number, number, number, number, number],
      };
      const nextWounded = {
        footmen: [...army.wounded.footmen] as [number, number, number, number, number],
        pikemen: [...army.wounded.pikemen] as [number, number, number, number, number],
        archers: [...army.wounded.archers] as [number, number, number, number, number],
        crossbowmen: [...army.wounded.crossbowmen] as [number, number, number, number, number],
        cavalry: [...army.wounded.cavalry] as [number, number, number, number, number],
        siege: [...army.wounded.siege] as [number, number, number, number, number],
      };

      outer: for (const cls of SOLDIER_CLASS_ORDER) {
        for (let t = 4; t >= 0; t--) {
          if (nextWounded[cls][t] > 0) {
            const moved = Math.min(toHeal, nextWounded[cls][t]);
            nextWounded[cls][t] -= moved;
            nextGarrison[cls][t] += moved;
            toHeal -= moved;
            if (toHeal <= 0) break outer;
          }
        }
      }

      return {
        ...state,
        resources: hasSalve
          ? state.resources
          : { ...state.resources, herbs: state.resources.herbs - 10 },
        artisanal: hasSalve
          ? { ...state.artisanal, salve: (state.artisanal?.salve ?? 1) - 1 }
          : state.artisanal,
        army: {
          ...army,
          garrison: nextGarrison,
          wounded: nextWounded,
        },
      };
    }

    case 'GRANT_TEST_RESOURCES': {
      const amt = Math.max(0, Math.floor(command.amount));
      return {
        ...state,
        resources: {
          wood: state.resources.wood + amt,
          stone: state.resources.stone + amt,
          food: state.resources.food + amt,
          gold: state.resources.gold + amt,
          iron: state.resources.iron + amt,
          firewood: state.resources.firewood + amt,
          herbs: state.resources.herbs + amt,
        },
      };
    }

    default:
      return state;
  }
}
