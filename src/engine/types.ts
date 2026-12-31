export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export type ResourceKey =
  | 'wood'
  | 'stone'
  | 'food'
  | 'gold'
  | 'iron'
  | 'firewood'
  | 'herbs';

export type ResourceBag = Record<ResourceKey, number>;

export type BuildingType =
  | 'keep'
  | 'forge'
  | 'windmill'
  | 'farmhouse'
  | 'cottage'
  | 'lumber_camp'
  | 'quarry'
  | 'granary'
  | 'watchtower';

export type BuildingTier = 'timber' | 'stone' | 'gilded';

export interface ConstructionJob {
  startedAt: number;
  endsAt: number;
  targetLevel: number;
}

export interface BuildingInstance {
  id: string;
  type: BuildingType;
  gridX: number;
  gridY: number;
  level: number;
  construction: ConstructionJob | null;
  assignedWorkers: number;
}

export type CropStage = 'empty' | 'growing' | 'ready' | 'overgrown';

export interface CropPlot {
  id: string;
  gridX: number;
  gridY: number;
  cropId: string | null;
  plantedAt: number | null;
  maturesAt: number | null;
  stage: CropStage;
}

export interface HearthState {
  fuel: number; // 0..100
  lit: boolean;
  lastStokedAt: number;
}

export interface SeasonConfig {
  daysPerSeason: number; // Real-world days per season (default: 4)
  epochStartAt: number;
  seasonOverride: Season | null; // Optional preview override
}

/** Shared schema for AI Bandit Raids (Phases 1-4) and Player Raids (Phase 5) */
export interface RaidPayload {
  id: string;
  attackerType: 'bandit' | 'player';
  attackerName: string;
  launchedAt: number;
  arrivesAt: number;
  strength: number;
  resolved: boolean;
  phase?: 'approaching' | 'fighting';
  battleEndsAt?: number;
  scouted?: boolean;
  defenderHeroIds?: string[];
}

export interface NaturalNode {
  id: string;
  kind: 'tree' | 'rock' | 'berry_bush';
  gridX: number;
  gridY: number;
  variant: number;
  lastGatheredAt?: number;
}

export type ForgeQuality = 'rough' | 'solid' | 'fine' | 'masterwork' | 'mythic';
export type QuenchType = 'water' | 'oil';
export type HeroRole = 'Vanguard' | 'Ranger' | 'Berserker' | 'Herbalist';

export interface ForgedItem {
  id: string;
  blueprintId: string;
  name: string;
  category: 'weapon' | 'shield' | 'tool';
  allowedRoles?: HeroRole[];
  quality: ForgeQuality;
  quench: QuenchType;
  power: number;
  sellGold: number;
  forgedAt: number;
}

export interface HusbandryUnit {
  id: string;
  defId: string;
  gridX: number;
  gridY: number;
  level: number;
  construction: ConstructionJob | null;
  lastCollectedAt: number;
}

export type ArtisanalKey = 'bread' | 'ale' | 'salve';

export interface CraftingJob {
  id: string;
  recipeId: ArtisanalKey;
  startedAt: number;
  endsAt: number;
}

export interface ActivePetitioner {
  id: string;
  encounterIdx: number;
  arrivedAt: number;
  expiresAt: number;
}

export interface ActiveSettler {
  id: string;
  familyIdx: number;
  settlersCount: number;
  arrivedAt: number;
  expiresAt: number;
}

export interface CaravanOffer {
  id: string;
  kind: 'resource' | 'worm' | 'lure' | 'arrows';
  resource?: ResourceKey;
  label: string;
  amount: number;
  priceGold: number;
  stock: number;
}

export interface ActiveCaravan {
  id: string;
  arrivedAt: number;
  departsAt: number;
  offers: CaravanOffer[];
}

export interface FishingGear {
  rodLevel: number; // 1..4
  worms: number;
  lures: number;
}

export interface HuntingGear {
  bowLevel: number; // 1..4
  arrows: number;
}

export type GearSlot = 'weapon' | 'shield' | 'tool';

export interface HeroInstance {
  id: string;
  defId: string;
  customName?: string;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  cooldownUntil?: number;
  equipment: Partial<Record<GearSlot, ForgedItem>>;
  titles: string[];
}

export interface HeroCandidate {
  id: string;
  defId: string;
  customName: string;
  level: number;
  cost: Partial<ResourceBag>;
}

export type ExpeditionBiome = 'forest' | 'crags' | 'road' | 'ruins';

export interface ExpeditionOffer {
  id: string;
  name: string;
  biome: ExpeditionBiome;
  xPct: number;
  yPct: number;
  durationSeconds: number;
  foodCost: number;
  minPower: number;
  rewards: Partial<ResourceBag>;
  xpReward: number;
}

export interface ExpeditionJob {
  id: string;
  regionId: string;
  name: string;
  biome: ExpeditionBiome;
  xPct: number;
  yPct: number;
  minPower: number;
  rewards: Partial<ResourceBag>;
  xpReward: number;
  heroIds: string[];
  startedAt: number;
  endsAt: number;
  claimed: boolean;
}

export interface RaidLogEntry {
  id: string;
  attackerName: string;
  victory: boolean;
  defensePower: number;
  raidStrength: number;
  lootGained?: Partial<ResourceBag>;
  lootLost?: Partial<ResourceBag>;
  fallenHeroes?: string[];
  resolvedAt: number;
}

export interface RealmState {
  version: number;
  realmName: string;
  age: number; // 1..7
  createdAt: number;
  lastTickAt: number;
  resources: ResourceBag;
  hearth: HearthState;
  morale: number; // 0..100
  population: number;
  sickVillagers: number;
  banner: 'truce' | 'war';
  seasonConfig: SeasonConfig;
  buildings: BuildingInstance[];
  plots: CropPlot[];
  naturalNodes: NaturalNode[];
  husbandry: HusbandryUnit[];
  inventory: ForgedItem[];
  artisanal: Record<ArtisanalKey, number>;
  craftingQueue: CraftingJob[];
  trophiesCaught: string[];
  activePetitioner: ActivePetitioner | null;
  nextPetitionerAt: number;
  activeSettler: ActiveSettler | null;
  nextSettlerAt: number;
  activeCaravan: ActiveCaravan | null;
  nextCaravanAt: number;
  fishingGear: FishingGear;
  huntingGear: HuntingGear;
  forgeXp: number;
  storedBeams?: number;
  heroes: HeroInstance[];
  recruitPool?: HeroCandidate[];
  expeditions: ExpeditionJob[];
  availableExpeditions?: ExpeditionOffer[];
  nextExpeditionSpawnAt?: number;
  availableDelveIds?: string[];
  nextDelveSpawnAt?: number;
  nextDelveAt?: number;
  pendingRaids: RaidPayload[];
  nextRaidAt: number;
  lastRaidReport: RaidLogEntry | null;
  raidHistory?: RaidLogEntry[];
  stewardReturnBuffUntil: number | null;
  lastOfflineSummary: OfflineSummary | null;
}

export interface OfflineSummary {
  elapsedMs: number;
  gained: Partial<ResourceBag>;
  completedBuildings: string[];
  hearthWentCold: boolean;
  ranOutOfFood?: boolean;
  overgrownPlots: number;
  readyCrops: number;
  readyHusbandry: number;
}

export type GameCommand =
  | { type: 'TICK'; now: number }
  | { type: 'SIMULATE_OFFLINE_HOURS'; hours: number; now: number }
  | { type: 'PLACE_BUILDING'; buildingType: BuildingType; gridX: number; gridY: number; now: number }
  | { type: 'START_UPGRADE'; buildingId: string; now: number }
  | { type: 'MOVE_BUILDING'; buildingId: string; gridX: number; gridY: number }
  | { type: 'MOVE_PLOT'; plotId: string; gridX: number; gridY: number }
  | { type: 'ADD_PLOT'; gridX: number; gridY: number }
  | { type: 'ASSIGN_WORKER'; buildingId: string; delta: 1 | -1 }
  | { type: 'GATHER_NODE'; nodeId: string; now: number }
  | { type: 'CLEAR_NODE'; nodeId: string }
  | { type: 'STOKE_HEARTH'; now: number }
  | { type: 'PLANT_CROP'; plotId: string; cropId: string; now: number }
  | { type: 'HARVEST_PLOT'; plotId: string; now: number }
  | { type: 'FORGE_SPEEDUP'; buildingId: string; secondsShaved: number; now: number }
  | {
      type: 'COMPLETE_FORGE';
      blueprintId: string;
      score: number; // 0..100
      quench: QuenchType;
      targetBuildingId?: string;
      now: number;
    }
  | { type: 'SELL_FORGED_ITEM'; itemId: string }
  | { type: 'PLACE_HUSBANDRY'; defId: string; gridX: number; gridY: number; now: number }
  | { type: 'MOVE_HUSBANDRY'; unitId: string; gridX: number; gridY: number }
  | { type: 'UPGRADE_HUSBANDRY'; unitId: string; now: number }
  | { type: 'COLLECT_HUSBANDRY'; unitId: string; now: number }
  | { type: 'HEAL_VILLAGERS' }
  | { type: 'START_CRAFT_ARTISANAL'; recipeId: ArtisanalKey; now: number }
  | { type: 'CLAIM_CRAFT_ARTISANAL'; jobId: string; now: number }
  | { type: 'USE_STORED_BEAM'; buildingId: string; now: number }
  | { type: 'HAGGLE_SELL'; kind: 'forged' | 'artisanal'; id: string; multiplier: number }
  | {
      type: 'RESOLVE_COURT_OUTCOME';
      resourceDelta?: Partial<ResourceBag>;
      moraleDelta?: number;
      awardItem?: ForgedItem;
      removeItemId?: string;
      now: number;
    }
  | {
      type: 'RESOLVE_SETTLER_ARRIVAL';
      action: 'welcome' | 'feast' | 'decline';
      now: number;
    }
  | { type: 'TAVERN_DICE_SETTLE'; goldDelta: number }
  | { type: 'UPGRADE_FISHING_ROD' }
  | { type: 'BUY_BAIT'; kind: 'worm' | 'lure'; amount?: number }
  | { type: 'CONSUME_BAIT'; kind: 'worm' | 'lure' }
  | { type: 'UPGRADE_HUNTING_BOW' }
  | { type: 'BUY_ARROWS'; amount?: number }
  | { type: 'CONSUME_ARROW' }
  | { type: 'BUY_CARAVAN_OFFER'; offerId: string }
  | {
      type: 'CLAIM_WILDS_CATCH';
      resource: ResourceKey;
      amount: number;
      bonusGold?: number;
      trophyName?: string;
    }
  | { type: 'SET_SEASON_OVERRIDE'; season: Season | null }
  | { type: 'DISMISS_OFFLINE_SUMMARY' }
  | { type: 'TOGGLE_BANNER' }
  | { type: 'RECRUIT_HERO'; heroDefId: string }
  | { type: 'RECRUIT_CANDIDATE'; candidateId: string }
  | { type: 'HEAL_HERO'; heroId: string }
  | { type: 'EQUIP_ITEM'; heroId: string; itemId: string }
  | { type: 'UNEQUIP_ITEM'; heroId: string; slot: GearSlot }
  | { type: 'START_DELVE'; delveId: string; heroIds: string[]; now: number }
  | {
      type: 'COMPLETE_DELVE';
      delveId: string;
      heroIds: string[];
      victory: boolean;
      hpRemainingRatio?: number;
      now: number;
    }
  | { type: 'START_EXPEDITION'; regionId: string; heroIds: string[]; now: number }
  | { type: 'CLAIM_EXPEDITION'; jobId: string; now: number }
  | { type: 'SCOUT_RAID'; raidId: string }
  | { type: 'ENGAGE_RAID'; raidId: string; heroIds?: string[]; now: number }
  | { type: 'RESOLVE_RAID'; raidId: string; now: number }
  | { type: 'DISMISS_RAID_REPORT' };
