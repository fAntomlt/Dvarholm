import type { ArtisanalKey, BuildingTier, BuildingType, ResourceBag, Season } from './types';

export interface BuildingDef {
  type: BuildingType;
  name: string;
  subtitle: string;
  buildCategory: 'settlement' | 'farming' | 'workshop';
  buildable: boolean;
  maxCount: number;
  housingBonus?: number;
  spriteKey: string;
  maxLevel: number;
  baseUpgradeCost: Partial<ResourceBag>;
  baseUpgradeSeconds: number;
  productionPerHour: Partial<ResourceBag>;
  adjacencyTag: string;
  adjacencyBonusDesc: string;
  boostedBy: BuildingType[];
  adjacencyBonusPct: number;
}

export interface CropDef {
  id: string;
  name: string;
  category: 'quick' | 'staple' | 'rare' | 'herb';
  growSeconds: number;
  seedCostGold: number;
  yieldResource: 'food' | 'gold' | 'herbs';
  yieldAmount: number;
  preferredSeason: Season;
  colorHex: string;
}

export interface AgeDef {
  age: number;
  name: string;
  description: string;
}

export const AGES: AgeDef[] = [
  { age: 1, name: 'Campfire Clearing', description: 'Relight the ruined hearth and claim the valley.' },
  { age: 2, name: 'Timber Hamlet', description: 'Raise mills, livestock pens, and the Master\'s Forge.' },
  { age: 3, name: 'Stone Barony', description: 'Fortify with stone, summon heroes, and hold court.' },
  { age: 4, name: 'Market Earldom', description: 'Orchards, artisanal chains, and caravan trade.' },
  { age: 5, name: 'Walled Duchy', description: 'Alchemy, siegecraft, and regional expeditions.' },
  { age: 6, name: 'Sovereign Kingdom', description: 'Great Wonders, catacomb raids, and royal decrees.' },
  { age: 7, name: 'Golden Empire', description: 'Launch Imperial Wars and conquer new territories.' },
];

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  keep: {
    type: 'keep',
    name: 'Great Keep & Hearth',
    subtitle: 'Heart of Dvarholm — expands territory on upgrade',
    buildCategory: 'settlement',
    buildable: false,
    maxCount: 1,
    housingBonus: 6,
    spriteKey: 'keep',
    maxLevel: 7,
    baseUpgradeCost: { wood: 220, stone: 160, gold: 140 },
    baseUpgradeSeconds: 300,
    productionPerHour: { gold: 12, firewood: 4 },
    adjacencyTag: 'hearth',
    adjacencyBonusDesc: '+15% morale & gold when near Farmhouse, Cottage, or Forge',
    boostedBy: ['farmhouse', 'forge', 'cottage'],
    adjacencyBonusPct: 15,
  },
  forge: {
    type: 'forge',
    name: "Master's Forge",
    subtitle: 'Active Blacksmithing & Ironworks',
    buildCategory: 'workshop',
    buildable: true,
    maxCount: 2,
    spriteKey: 'forge',
    maxLevel: 7,
    baseUpgradeCost: { wood: 140, stone: 160, iron: 45, gold: 80 },
    baseUpgradeSeconds: 180,
    productionPerHour: { iron: 8, gold: 5 },
    adjacencyTag: 'craft',
    adjacencyBonusDesc: '+20% iron output when adjacent to Great Keep or Quarry',
    boostedBy: ['keep', 'quarry'],
    adjacencyBonusPct: 20,
  },
  windmill: {
    type: 'windmill',
    name: 'Stone Windmill',
    subtitle: 'Milling & Grain Multiplier',
    buildCategory: 'farming',
    buildable: true,
    maxCount: 3,
    spriteKey: 'granary',
    maxLevel: 7,
    baseUpgradeCost: { wood: 160, stone: 120, gold: 90 },
    baseUpgradeSeconds: 210,
    productionPerHour: { food: 16 },
    adjacencyTag: 'mill',
    adjacencyBonusDesc: '+25% flour & food yield when adjacent to Farmhouse or Granary',
    boostedBy: ['farmhouse', 'granary'],
    adjacencyBonusPct: 25,
  },
  farmhouse: {
    type: 'farmhouse',
    name: 'Manor Farmhouse',
    subtitle: 'Crops, Provisions & Field Labor',
    buildCategory: 'farming',
    buildable: true,
    maxCount: 3,
    spriteKey: 'farmhouse',
    maxLevel: 7,
    baseUpgradeCost: { wood: 110, stone: 70, gold: 65 },
    baseUpgradeSeconds: 120,
    productionPerHour: { food: 14, wood: 6, firewood: 4 },
    adjacencyTag: 'farm',
    adjacencyBonusDesc: '+20% harvest yield when adjacent to Windmill or Granary',
    boostedBy: ['windmill', 'granary'],
    adjacencyBonusPct: 20,
  },
  cottage: {
    type: 'cottage',
    name: 'Timber Cottage',
    subtitle: 'Villager Housing (+4 Population per level)',
    buildCategory: 'settlement',
    buildable: true,
    maxCount: 8,
    housingBonus: 4,
    spriteKey: 'cottage',
    maxLevel: 5,
    baseUpgradeCost: { wood: 90, stone: 45, gold: 55 },
    baseUpgradeSeconds: 90,
    productionPerHour: { gold: 5 },
    adjacencyTag: 'housing',
    adjacencyBonusDesc: '+15% tax gold when near Great Keep',
    boostedBy: ['keep'],
    adjacencyBonusPct: 15,
  },
  lumber_camp: {
    type: 'lumber_camp',
    name: "Woodcutter's Lodge",
    subtitle: 'Fells Valley Timber & Splits Firewood',
    buildCategory: 'workshop',
    buildable: true,
    maxCount: 4,
    spriteKey: 'lumber_camp',
    maxLevel: 5,
    baseUpgradeCost: { wood: 105, stone: 55, gold: 60 },
    baseUpgradeSeconds: 120,
    productionPerHour: { wood: 16, firewood: 9 },
    adjacencyTag: 'lumber',
    adjacencyBonusDesc: '+20% timber when near Great Keep or Forge',
    boostedBy: ['keep', 'forge'],
    adjacencyBonusPct: 20,
  },
  quarry: {
    type: 'quarry',
    name: 'Stone Quarry',
    subtitle: 'Extracts Cut Stone & Raw Iron Ore',
    buildCategory: 'workshop',
    buildable: true,
    maxCount: 4,
    spriteKey: 'quarry',
    maxLevel: 5,
    baseUpgradeCost: { wood: 125, stone: 85, gold: 75 },
    baseUpgradeSeconds: 150,
    productionPerHour: { stone: 15, iron: 4 },
    adjacencyTag: 'quarry',
    adjacencyBonusDesc: '+20% stone & ore when near Master\'s Forge',
    boostedBy: ['forge'],
    adjacencyBonusPct: 20,
  },
  granary: {
    type: 'granary',
    name: 'Stone Granary',
    subtitle: 'Stores Harvests & Boosts Nearby Farms',
    buildCategory: 'farming',
    buildable: true,
    maxCount: 3,
    spriteKey: 'granary',
    maxLevel: 5,
    baseUpgradeCost: { wood: 135, stone: 100, gold: 75 },
    baseUpgradeSeconds: 150,
    productionPerHour: { food: 12, gold: 4 },
    adjacencyTag: 'granary',
    adjacencyBonusDesc: '+25% yield when near Farmhouse or Windmill',
    boostedBy: ['farmhouse', 'windmill'],
    adjacencyBonusPct: 25,
  },
};

export const CROPS: Record<string, CropDef> = {
  // Quick Field Crops (3m - 15m)
  radish: {
    id: 'radish',
    name: 'Crimson Radish',
    category: 'quick',
    growSeconds: 180,
    seedCostGold: 5,
    yieldResource: 'food',
    yieldAmount: 8,
    preferredSeason: 'spring',
    colorHex: '#d9534f',
  },
  turnip: {
    id: 'turnip',
    name: 'Frost Turnip',
    category: 'quick',
    growSeconds: 300,
    seedCostGold: 7,
    yieldResource: 'food',
    yieldAmount: 13,
    preferredSeason: 'winter',
    colorHex: '#d9c6a5',
  },
  carrot: {
    id: 'carrot',
    name: 'Meadow Carrot',
    category: 'quick',
    growSeconds: 420,
    seedCostGold: 9,
    yieldResource: 'food',
    yieldAmount: 18,
    preferredSeason: 'spring',
    colorHex: '#e67e22',
  },
  barley: {
    id: 'barley',
    name: 'Golden Barley',
    category: 'quick',
    growSeconds: 600,
    seedCostGold: 12,
    yieldResource: 'food',
    yieldAmount: 24,
    preferredSeason: 'summer',
    colorHex: '#e6b84c',
  },
  garlic: {
    id: 'garlic',
    name: 'Wild Garlic',
    category: 'quick',
    growSeconds: 900,
    seedCostGold: 14,
    yieldResource: 'herbs',
    yieldAmount: 6,
    preferredSeason: 'autumn',
    colorHex: '#e0d7c3',
  },

  // Staple & Cash Crops (30m - 1.5h)
  wheat: {
    id: 'wheat',
    name: 'Manor Wheat',
    category: 'staple',
    growSeconds: 1800,
    seedCostGold: 18,
    yieldResource: 'food',
    yieldAmount: 48,
    preferredSeason: 'autumn',
    colorHex: '#f0c451',
  },
  rye: {
    id: 'rye',
    name: 'Hardy Rye',
    category: 'staple',
    growSeconds: 2700,
    seedCostGold: 22,
    yieldResource: 'food',
    yieldAmount: 68,
    preferredSeason: 'winter',
    colorHex: '#c9a66b',
  },
  flax: {
    id: 'flax',
    name: 'Linen Flax',
    category: 'staple',
    growSeconds: 2700,
    seedCostGold: 25,
    yieldResource: 'gold',
    yieldAmount: 48,
    preferredSeason: 'summer',
    colorHex: '#7da7d9',
  },
  hops: {
    id: 'hops',
    name: "Brewer's Hops",
    category: 'staple',
    growSeconds: 3600,
    seedCostGold: 35,
    yieldResource: 'gold',
    yieldAmount: 66,
    preferredSeason: 'summer',
    colorHex: '#84b85e',
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Harvest Pumpkin',
    category: 'staple',
    growSeconds: 5400,
    seedCostGold: 32,
    yieldResource: 'food',
    yieldAmount: 115,
    preferredSeason: 'autumn',
    colorHex: '#e07a2f',
  },

  // Apothecary Herbs
  chamomile: {
    id: 'chamomile',
    name: 'Chamomile',
    category: 'herb',
    growSeconds: 1200,
    seedCostGold: 16,
    yieldResource: 'herbs',
    yieldAmount: 8,
    preferredSeason: 'spring',
    colorHex: '#9fd17b',
  },
  sage: {
    id: 'sage',
    name: 'Silver Sage',
    category: 'herb',
    growSeconds: 2400,
    seedCostGold: 24,
    yieldResource: 'herbs',
    yieldAmount: 15,
    preferredSeason: 'autumn',
    colorHex: '#8eb89d',
  },
  lavender: {
    id: 'lavender',
    name: 'Night Lavender',
    category: 'herb',
    growSeconds: 4800,
    seedCostGold: 36,
    yieldResource: 'herbs',
    yieldAmount: 28,
    preferredSeason: 'summer',
    colorHex: '#a48bd6',
  },

  // Rare & Dye Crops (3h - 6h)
  woad: {
    id: 'woad',
    name: 'Royal Woad Dye',
    category: 'rare',
    growSeconds: 10800,
    seedCostGold: 65,
    yieldResource: 'gold',
    yieldAmount: 125,
    preferredSeason: 'spring',
    colorHex: '#4d7cb8',
  },
  saffron: {
    id: 'saffron',
    name: 'Royal Saffron',
    category: 'rare',
    growSeconds: 21600,
    seedCostGold: 110,
    yieldResource: 'gold',
    yieldAmount: 225,
    preferredSeason: 'autumn',
    colorHex: '#e09f3e',
  },
};

export interface HusbandryDef {
  id: string;
  name: string;
  kind: 'orchard' | 'livestock';
  description: string;
  buyCost: Partial<ResourceBag>;
  cycleSeconds: number;
  yieldResource: 'food' | 'gold' | 'wood' | 'herbs';
  yieldAmount: number;
}

export const HUSBANDRY: Record<string, HusbandryDef> = {
  chicken_coop: {
    id: 'chicken_coop',
    name: 'Chicken Coop',
    kind: 'livestock',
    description: 'Lays fresh eggs steadily for tavern breakfasts and provisions.',
    buyCost: { wood: 110, gold: 95 },
    cycleSeconds: 900,
    yieldResource: 'food',
    yieldAmount: 10,
  },
  apiary: {
    id: 'apiary',
    name: 'Meadow Apiary',
    kind: 'livestock',
    description: 'Produces golden honey & beeswax for apothecary salves and trade.',
    buyCost: { wood: 135, gold: 130 },
    cycleSeconds: 1500,
    yieldResource: 'herbs',
    yieldAmount: 6,
  },
  sheep_pasture: {
    id: 'sheep_pasture',
    name: 'Sheep Pasture',
    kind: 'livestock',
    description: 'Sheared fleece spun into fine woolen cloaks and market cloth.',
    buyCost: { wood: 180, gold: 185 },
    cycleSeconds: 2400,
    yieldResource: 'gold',
    yieldAmount: 18,
  },
  apple_orchard: {
    id: 'apple_orchard',
    name: 'Apple Orchard',
    kind: 'orchard',
    description: 'Perennial orchard yielding crisp cider apples every harvest cycle.',
    buyCost: { wood: 150, gold: 145 },
    cycleSeconds: 1800,
    yieldResource: 'food',
    yieldAmount: 22,
  },
  vineyard: {
    id: 'vineyard',
    name: 'Sunlit Vineyard',
    kind: 'orchard',
    description: 'Cultivates reserve wine grapes prized by traveling noble caravans.',
    buyCost: { wood: 240, stone: 120, gold: 280 },
    cycleSeconds: 3600,
    yieldResource: 'gold',
    yieldAmount: 34,
  },
};

export interface ForgeBlueprint {
  id: string;
  name: string;
  category: 'beam' | 'weapon' | 'shield' | 'tool';
  description: string;
  cost: Partial<ResourceBag>;
  basePower: number;
  baseGold: number;
  baseShaveSeconds?: number;
  strikesRequired: number;
}

export const FORGE_BLUEPRINTS: ForgeBlueprint[] = [
  {
    id: 'reinforced_beams',
    name: 'Reinforced Ironwork & Beams',
    category: 'beam',
    description: 'Shaves real construction time off an active building upgrade!',
    cost: { wood: 28, iron: 12 },
    basePower: 0,
    baseGold: 22,
    baseShaveSeconds: 60,
    strikesRequired: 5,
  },
  {
    id: 'iron_shortsword',
    name: 'Iron Shortsword',
    category: 'weapon',
    description: 'Balanced militia blade — sell for gold or arm your future heroes.',
    cost: { iron: 18, wood: 12 },
    basePower: 18,
    baseGold: 45,
    strikesRequired: 6,
  },
  {
    id: 'bearded_axe',
    name: 'Nordic Bearded Axe',
    category: 'weapon',
    description: 'Heavy-cleaving frontier axe prized by raiders and guards alike.',
    cost: { iron: 28, wood: 22 },
    basePower: 28,
    baseGold: 74,
    strikesRequired: 7,
  },
  {
    id: 'heater_shield',
    name: 'Steel-Rimmed Heater Shield',
    category: 'shield',
    description: 'Sturdy oak-and-iron shield built to withstand bandit arrows.',
    cost: { iron: 24, wood: 26 },
    basePower: 26,
    baseGold: 68,
    strikesRequired: 6,
  },
  {
    id: 'master_plowshare',
    name: 'Tempered Plowshare',
    category: 'tool',
    description: 'Fine artisanal farm ironwork sought by neighboring baronies.',
    cost: { iron: 22, wood: 18 },
    basePower: 20,
    baseGold: 60,
    strikesRequired: 5,
  },
];

export interface ArtisanalRecipe {
  id: ArtisanalKey;
  name: string;
  description: string;
  cost: Partial<ResourceBag>;
  craftSeconds: number;
  baseSellGold: number;
}

export const ARTISANAL_RECIPES: Record<ArtisanalKey, ArtisanalRecipe> = {
  bread: {
    id: 'bread',
    name: 'Spiced Hearth Bread',
    description: 'Freshly baked manor loaves — boosts morale or sells well to caravans.',
    cost: { food: 45, firewood: 6 },
    craftSeconds: 180,
    baseSellGold: 24,
  },
  ale: {
    id: 'ale',
    name: 'Golden Tavern Ale',
    description: 'Rich medieval brew prized by traveling merchants and nobles.',
    cost: { food: 60, herbs: 10 },
    craftSeconds: 300,
    baseSellGold: 42,
  },
  salve: {
    id: 'salve',
    name: 'Apothecary Salve',
    description: 'Potent herbal balm to cure Winter chills or trade at high margins.',
    cost: { herbs: 18, firewood: 5 },
    craftSeconds: 240,
    baseSellGold: 38,
  },
};

export function getBuildingTier(level: number): BuildingTier {
  if (level >= 5) return 'gilded';
  if (level >= 3) return 'stone';
  return 'timber';
}

export function getUpgradeCost(type: BuildingType, currentLevel: number): Partial<ResourceBag> {
  const def = BUILDINGS[type];
  const scale = Math.pow(1.95, currentLevel - 1);
  const result: Partial<ResourceBag> = {};
  for (const [k, v] of Object.entries(def.baseUpgradeCost)) {
    if (v !== undefined) {
      result[k as keyof ResourceBag] = Math.round(v * scale);
    }
  }
  return result;
}

export function getUpgradeDurationMs(type: BuildingType, currentLevel: number): number {
  const def = BUILDINGS[type];
  const scale = Math.pow(2.1, currentLevel - 1);
  return Math.round(def.baseUpgradeSeconds * scale) * 1000;
}
