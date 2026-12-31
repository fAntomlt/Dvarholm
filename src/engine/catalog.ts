import type {
  ArtisanalKey,
  BuildingTier,
  BuildingType,
  HeroRole,
  ResourceBag,
  Season,
  SoldierClass,
} from './types';

export interface BuildingDef {
  type: BuildingType;
  name: string;
  subtitle: string;
  buildCategory: 'settlement' | 'farming' | 'workshop' | 'military';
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
  watchtower: {
    type: 'watchtower',
    name: 'Border Watchtower',
    subtitle: 'Fortifies Defense (+24 Power/Lv) against Bandit Raids',
    buildCategory: 'military',
    buildable: true,
    maxCount: 3,
    spriteKey: 'watchtower',
    maxLevel: 5,
    baseUpgradeCost: { wood: 115, stone: 95, gold: 70 },
    baseUpgradeSeconds: 150,
    productionPerHour: { gold: 4 },
    adjacencyTag: 'defense',
    adjacencyBonusDesc: '+20% garrison watch bonus near Great Keep or Forge',
    boostedBy: ['keep', 'forge'],
    adjacencyBonusPct: 20,
  },
  barracks: {
    type: 'barracks',
    name: 'Royal Barracks',
    subtitle: 'Houses Soldiers (+25 cap/class at Lv.1, +10/Lv across all 5 tiers)',
    buildCategory: 'military',
    buildable: true,
    maxCount: 2,
    spriteKey: 'keep_lv1',
    maxLevel: 5,
    baseUpgradeCost: { wood: 165, stone: 135, iron: 35, gold: 110 },
    baseUpgradeSeconds: 240,
    productionPerHour: {},
    adjacencyTag: 'military',
    adjacencyBonusDesc: '+15% troop readiness near Training Grounds or Forge',
    boostedBy: ['training_grounds', 'forge'],
    adjacencyBonusPct: 15,
  },
  training_grounds: {
    type: 'training_grounds',
    name: 'Training Grounds',
    subtitle: 'Unlocks Soldier Tiers 1–5 & hosts Morale Drills/Attractions',
    buildCategory: 'military',
    buildable: true,
    maxCount: 1,
    spriteKey: 'forge',
    maxLevel: 5,
    baseUpgradeCost: { wood: 190, stone: 140, iron: 50, gold: 135 },
    baseUpgradeSeconds: 300,
    productionPerHour: {},
    adjacencyTag: 'training',
    adjacencyBonusDesc: '+15% drill morale near Barracks or Great Keep',
    boostedBy: ['barracks', 'keep'],
    adjacencyBonusPct: 15,
  },
  infirmary: {
    type: 'infirmary',
    name: 'Field Infirmary',
    subtitle: 'Passively heals wounded soldiers (+6 +4/Lv per hr) & herbal care',
    buildCategory: 'military',
    buildable: true,
    maxCount: 1,
    spriteKey: 'farmhouse',
    maxLevel: 5,
    baseUpgradeCost: { wood: 150, stone: 110, herbs: 24, gold: 115 },
    baseUpgradeSeconds: 240,
    productionPerHour: {},
    adjacencyTag: 'medical',
    adjacencyBonusDesc: '+20% healing pace near Farmhouse or Barracks',
    boostedBy: ['farmhouse', 'barracks'],
    adjacencyBonusPct: 20,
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
  allowedRoles?: HeroRole[];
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
    description: 'Shaves build time immediately or stocks up in your yard for later builds (never sold).',
    cost: { wood: 28, iron: 12 },
    basePower: 0,
    baseGold: 0,
    baseShaveSeconds: 60,
    strikesRequired: 5,
  },
  {
    id: 'iron_shortsword',
    name: 'Iron Shortsword',
    category: 'weapon',
    allowedRoles: ['Vanguard'],
    description: 'Vanguard knight blade — balanced steel for frontline defense.',
    cost: { iron: 18, wood: 12 },
    basePower: 18,
    baseGold: 45,
    strikesRequired: 6,
  },
  {
    id: 'bearded_axe',
    name: 'Nordic Bearded Axe',
    category: 'weapon',
    allowedRoles: ['Berserker'],
    description: 'Berserker cleaving axe forged for devastating blows.',
    cost: { iron: 28, wood: 22 },
    basePower: 28,
    baseGold: 74,
    strikesRequired: 7,
  },
  {
    id: 'ashwood_longbow',
    name: 'Ashwood Warbow',
    category: 'weapon',
    allowedRoles: ['Ranger'],
    description: 'Ranger warbow with iron-tipped limbs for long-range precision.',
    cost: { wood: 30, iron: 14 },
    basePower: 24,
    baseGold: 62,
    strikesRequired: 6,
  },
  {
    id: 'elder_staff',
    name: 'Runed Elder Staff',
    category: 'weapon',
    allowedRoles: ['Herbalist'],
    description: 'Herbalist iron-shod staff channeling restorative battle chants.',
    cost: { wood: 24, herbs: 12, iron: 10 },
    basePower: 22,
    baseGold: 64,
    strikesRequired: 6,
  },
  {
    id: 'heater_shield',
    name: 'Steel-Rimmed Heater Shield',
    category: 'shield',
    allowedRoles: ['Vanguard'],
    description: 'Heavy Vanguard shield built to absorb bandit volleys.',
    cost: { iron: 24, wood: 26 },
    basePower: 26,
    baseGold: 68,
    strikesRequired: 6,
  },
  {
    id: 'buckler_bracer',
    name: 'Ironwood Buckler',
    category: 'shield',
    allowedRoles: ['Ranger', 'Berserker'],
    description: 'Light strapped guard favored by agile Rangers and Berserkers.',
    cost: { iron: 18, wood: 22 },
    basePower: 20,
    baseGold: 54,
    strikesRequired: 5,
  },
  {
    id: 'runic_ward',
    name: 'Apothecary Ward Talisman',
    category: 'shield',
    allowedRoles: ['Herbalist'],
    description: 'Herbalist bronze-and-herb ward protecting the squad.',
    cost: { iron: 14, herbs: 14, wood: 12 },
    basePower: 21,
    baseGold: 58,
    strikesRequired: 5,
  },
  {
    id: 'master_plowshare',
    name: 'Tempered Plowshare',
    category: 'tool',
    description: 'Universal artisanal charm — equips on any Hero or trades at Caravans.',
    cost: { iron: 22, wood: 18 },
    basePower: 20,
    baseGold: 60,
    strikesRequired: 5,
  },
  {
    id: 'war_horn_charm',
    name: 'Brass Warhorn',
    category: 'tool',
    allowedRoles: ['Vanguard', 'Berserker'],
    description: 'Frontline battle horn boosting Vanguard & Berserker warband power.',
    cost: { iron: 20, gold: 18, wood: 14 },
    basePower: 25,
    baseGold: 72,
    strikesRequired: 6,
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

export interface SettlerFamilyDef {
  id: string;
  name: string;
  role: string;
  portrait: string;
  story: string;
  welcomeGift: Partial<ResourceBag>;
  feastCost: Partial<ResourceBag>;
  feastGift: Partial<ResourceBag>;
}

export const SETTLER_FAMILIES: SettlerFamilyDef[] = [
  {
    id: 'timber_kin',
    name: 'Aldric & Kin',
    role: 'Forest Woodcutters',
    portrait: '/assets/portraits/hunter.jpg',
    story:
      '"Word of your warm hearth reached the timber ridges. Grant us shelter in Dvarholm and we will lend our axes!"',
    welcomeGift: { wood: 8 },
    feastCost: { food: 12, firewood: 4 },
    feastGift: { wood: 18, firewood: 6 },
  },
  {
    id: 'herb_gatherers',
    name: 'Maren’s Hearth',
    role: 'Meadow Herbalists',
    portrait: '/assets/portraits/herbalist.jpg',
    story:
      '"We walked three days from the frost-bitten valley. Let us settle by your fields and share our dried remedies."',
    welcomeGift: { herbs: 4 },
    feastCost: { food: 12, firewood: 4 },
    feastGift: { herbs: 9, food: 10 },
  },
  {
    id: 'stone_masons',
    name: 'Bram’s Crew',
    role: 'Highland Masons',
    portrait: '/assets/portraits/blacksmith.jpg',
    story:
      '"Good stonework is rare in these parts, my lord. Give us a roof and we will haul cut stone to your yard."',
    welcomeGift: { stone: 7 },
    feastCost: { food: 12, firewood: 4 },
    feastGift: { stone: 15, iron: 4 },
  },
  {
    id: 'homestead_bakers',
    name: 'Edda & Family',
    role: 'Traveling Homesteaders',
    portrait: '/assets/portraits/cook.jpg',
    story:
      '"Our old mill burned last winter. Open your gates to us and we will bring our trade coin and kitchen craft!"',
    welcomeGift: { gold: 10 },
    feastCost: { food: 12, firewood: 4 },
    feastGift: { gold: 22, wood: 8 },
  },
];

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  role: 'Vanguard' | 'Ranger' | 'Berserker' | 'Herbalist';
  portrait: string;
  basePower: number;
  baseHp: number;
  baseAtk: number;
  ultimateName: string;
  ultimateDesc: string;
  recruitCost: Partial<ResourceBag>;
}

export const HERO_DEFS: Record<string, HeroDef> = {
  sir_aldous: {
    id: 'sir_aldous',
    name: 'Sir Aldous',
    title: 'Sworn Shield of Dvarholm',
    role: 'Vanguard',
    portrait: '/assets/portraits/knight.jpg',
    basePower: 28,
    baseHp: 140,
    baseAtk: 16,
    ultimateName: 'Aegis Bulwark',
    ultimateDesc: 'Shields the squad and delivers a heavy counter-strike.',
    recruitCost: {},
  },
  brynja_tracker: {
    id: 'brynja_tracker',
    name: 'Brynja',
    title: 'Pinewood Ranger',
    role: 'Ranger',
    portrait: '/assets/portraits/hunter.jpg',
    basePower: 32,
    baseHp: 105,
    baseAtk: 22,
    ultimateName: 'Volley of Ash',
    ultimateDesc: 'Piercing arrow barrage striking all frontier foes.',
    recruitCost: { gold: 120, food: 45 },
  },
  torsten_ironhand: {
    id: 'torsten_ironhand',
    name: 'Torsten',
    title: 'Runesmith Berserker',
    role: 'Berserker',
    portrait: '/assets/portraits/blacksmith.jpg',
    basePower: 36,
    baseHp: 130,
    baseAtk: 25,
    ultimateName: 'Anvil Cleave',
    ultimateDesc: 'Shatters enemy guard with a thunderous hammer blow.',
    recruitCost: { gold: 185, iron: 28 },
  },
  ysolde_fen: {
    id: 'ysolde_fen',
    name: 'Ysolde',
    title: 'Battle Herbalist',
    role: 'Herbalist',
    portrait: '/assets/portraits/herbalist.jpg',
    basePower: 30,
    baseHp: 115,
    baseAtk: 15,
    ultimateName: 'Verdant Mend',
    ultimateDesc: 'Restores squad vitality and empowers their next strikes.',
    recruitCost: { gold: 165, herbs: 20 },
  },
};

export interface DelveDef {
  id: string;
  name: string;
  subtitle: string;
  recommendedPower: number;
  foodCost: number;
  cooldownSeconds: number;
  enemyName: string;
  enemyHp: number;
  enemyAtk: number;
  rewards: Partial<ResourceBag>;
  xpReward: number;
  badgeTitle?: string;
}

export const DELVE_DEFS: DelveDef[] = [
  {
    id: 'pine_den',
    name: 'Whispering Pine Den',
    subtitle: 'Ferocious Forest Pack Alpha',
    recommendedPower: 35,
    foodCost: 22,
    cooldownSeconds: 1080, // 18m hero rest
    enemyName: 'Dire Timber Alpha',
    enemyHp: 380,
    enemyAtk: 18,
    rewards: { wood: 22, iron: 7, gold: 18 },
    xpReward: 45,
    badgeTitle: 'Wolfbane',
  },
  {
    id: 'sunken_mine',
    name: 'Sunken Iron Mine',
    subtitle: 'Ancient Ore-Veined Guardian',
    recommendedPower: 80,
    foodCost: 34,
    cooldownSeconds: 1680, // 28m hero rest
    enemyName: 'Runed Stone Golem',
    enemyHp: 720,
    enemyAtk: 30,
    rewards: { iron: 16, stone: 28, gold: 40 },
    xpReward: 80,
    badgeTitle: 'Deepdelver',
  },
  {
    id: 'frostfang_ruins',
    name: 'Frostfang Ruins',
    subtitle: 'Rime-Armored Chieftain',
    recommendedPower: 135,
    foodCost: 50,
    cooldownSeconds: 2400, // 40m hero rest
    enemyName: 'Frostfang Warlord',
    enemyHp: 1180,
    enemyAtk: 44,
    rewards: { gold: 68, iron: 22, herbs: 14 },
    xpReward: 140,
    badgeTitle: 'Frostbreaker',
  },
];

export interface ExpeditionRegionDef {
  id: string;
  name: string;
  subtitle: string;
  xPct: number;
  yPct: number;
  durationSeconds: number;
  foodCost: number;
  minPower: number;
  rewards: Partial<ResourceBag>;
  xpReward: number;
}

export const EXPEDITION_REGIONS: ExpeditionRegionDef[] = [
  {
    id: 'timber_ridge',
    name: 'Timber Ridge',
    subtitle: 'Ancient pine groves beyond the northern river',
    xPct: 24,
    yPct: 30,
    durationSeconds: 180,
    foodCost: 12,
    minPower: 25,
    rewards: { wood: 38, firewood: 22, gold: 18 },
    xpReward: 35,
  },
  {
    id: 'highland_quarry',
    name: 'Highland Crags',
    subtitle: 'Iron-veined granite cliffs held by stray bandits',
    xPct: 72,
    yPct: 28,
    durationSeconds: 480,
    foodCost: 20,
    minPower: 50,
    rewards: { stone: 44, iron: 20, gold: 34 },
    xpReward: 65,
  },
  {
    id: 'old_kingsroad',
    name: 'Old Kingsroad',
    subtitle: 'Escort merchant wagons across the mist-shrouded pass',
    xPct: 32,
    yPct: 70,
    durationSeconds: 1080,
    foodCost: 28,
    minPower: 85,
    rewards: { gold: 82, herbs: 18, wood: 24 },
    xpReward: 110,
  },
  {
    id: 'cinderpeak_vault',
    name: 'Cinderpeak Ruins',
    subtitle: 'Sunken barony vault brimming with war-spoils',
    xPct: 76,
    yPct: 68,
    durationSeconds: 2100,
    foodCost: 40,
    minPower: 125,
    rewards: { gold: 145, iron: 36, stone: 40 },
    xpReward: 185,
  },
];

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

// =========================================================
// MILESTONE 1: 6-CLASS × 5-TIER MEDIEVAL ARMY & BARRACKS CATALOG
// =========================================================

export interface SoldierTierSpec {
  tier: number; // 1..5
  name: string;
  attack: number;
  defense: number;
  siegePower: number;
  recruitCost: Partial<ResourceBag>;
  recruitSeconds: number;
  foodUpkeepPerHr: number;
  goldUpkeepPerHr: number;
}

export interface SoldierClassDef {
  id: SoldierClass;
  name: string;
  roleTag: string;
  counters: SoldierClass[];
  counteredBy: SoldierClass[];
  icon: string;
  accent: string;
  researchCosts: Partial<ResourceBag>[]; // indices 0..3 = unlocking Tiers 2, 3, 4, 5
  researchSeconds: number[];
  tiers: [SoldierTierSpec, SoldierTierSpec, SoldierTierSpec, SoldierTierSpec, SoldierTierSpec];
}

export const SOLDIER_CLASS_ORDER: SoldierClass[] = [
  'footmen',
  'pikemen',
  'archers',
  'crossbowmen',
  'cavalry',
  'siege',
];

export const SOLDIER_CLASSES: Record<SoldierClass, SoldierClassDef> = {
  footmen: {
    id: 'footmen',
    name: 'Footmen',
    roleTag: 'Frontline Shieldwall',
    counters: ['pikemen'],
    counteredBy: ['crossbowmen', 'archers'],
    icon: '/assets/icons/bp_shortsword.png',
    accent: '#7aa8d4',
    researchCosts: [
      { gold: 140, iron: 40, wood: 60 },
      { gold: 280, iron: 85, wood: 90 },
      { gold: 520, iron: 160, stone: 80 },
      { gold: 920, iron: 290, stone: 140 },
    ],
    researchSeconds: [300, 600, 1200, 2400],
    tiers: [
      { tier: 1, name: 'Levy Footman', attack: 8, defense: 12, siegePower: 2, recruitCost: { food: 12, wood: 6, gold: 8 }, recruitSeconds: 35, foodUpkeepPerHr: 0.12, goldUpkeepPerHr: 0.08 },
      { tier: 2, name: 'Shielded Swordsman', attack: 13, defense: 19, siegePower: 3, recruitCost: { food: 18, iron: 5, gold: 15 }, recruitSeconds: 55, foodUpkeepPerHr: 0.16, goldUpkeepPerHr: 0.14 },
      { tier: 3, name: 'Mail Man-at-Arms', attack: 20, defense: 29, siegePower: 5, recruitCost: { food: 26, iron: 11, gold: 26 }, recruitSeconds: 85, foodUpkeepPerHr: 0.22, goldUpkeepPerHr: 0.22 },
      { tier: 4, name: 'Plate Vanguard', attack: 31, defense: 44, siegePower: 7, recruitCost: { food: 38, iron: 20, gold: 44 }, recruitSeconds: 130, foodUpkeepPerHr: 0.28, goldUpkeepPerHr: 0.34 },
      { tier: 5, name: 'Royal Housecarl', attack: 46, defense: 66, siegePower: 10, recruitCost: { food: 54, iron: 34, gold: 72 }, recruitSeconds: 190, foodUpkeepPerHr: 0.36, goldUpkeepPerHr: 0.5 },
    ],
  },
  pikemen: {
    id: 'pikemen',
    name: 'Pikemen',
    roleTag: 'Anti-Cavalry Wall',
    counters: ['cavalry'],
    counteredBy: ['footmen', 'archers'],
    icon: '/assets/icons/bp_shield.png',
    accent: '#6db59c',
    researchCosts: [
      { gold: 135, wood: 85, iron: 35 },
      { gold: 265, wood: 140, iron: 75 },
      { gold: 490, wood: 210, iron: 145 },
      { gold: 880, wood: 320, iron: 260 },
    ],
    researchSeconds: [300, 600, 1200, 2400],
    tiers: [
      { tier: 1, name: 'Militia Spearman', attack: 9, defense: 10, siegePower: 1, recruitCost: { food: 11, wood: 10, gold: 7 }, recruitSeconds: 32, foodUpkeepPerHr: 0.11, goldUpkeepPerHr: 0.07 },
      { tier: 2, name: 'Ashwood Pikeman', attack: 14, defense: 16, siegePower: 2, recruitCost: { food: 16, wood: 14, iron: 4, gold: 13 }, recruitSeconds: 50, foodUpkeepPerHr: 0.15, goldUpkeepPerHr: 0.12 },
      { tier: 3, name: 'Iron Halberdier', attack: 22, defense: 25, siegePower: 3, recruitCost: { food: 24, wood: 18, iron: 10, gold: 24 }, recruitSeconds: 80, foodUpkeepPerHr: 0.2, goldUpkeepPerHr: 0.2 },
      { tier: 4, name: 'Bastion Glaivier', attack: 34, defense: 38, siegePower: 5, recruitCost: { food: 35, wood: 24, iron: 18, gold: 40 }, recruitSeconds: 120, foodUpkeepPerHr: 0.26, goldUpkeepPerHr: 0.3 },
      { tier: 5, name: 'Crown Polearm Guard', attack: 50, defense: 56, siegePower: 7, recruitCost: { food: 50, wood: 34, iron: 30, gold: 66 }, recruitSeconds: 180, foodUpkeepPerHr: 0.34, goldUpkeepPerHr: 0.45 },
    ],
  },
  archers: {
    id: 'archers',
    name: 'Archers',
    roleTag: 'Ranged Volley',
    counters: ['footmen', 'pikemen'],
    counteredBy: ['cavalry'],
    icon: '/assets/icons/bp_warbow.png',
    accent: '#78b87a',
    researchCosts: [
      { gold: 145, wood: 110, iron: 25 },
      { gold: 290, wood: 190, iron: 55 },
      { gold: 540, wood: 290, iron: 110 },
      { gold: 950, wood: 440, iron: 190 },
    ],
    researchSeconds: [300, 600, 1200, 2400],
    tiers: [
      { tier: 1, name: 'Hunting Bowman', attack: 11, defense: 6, siegePower: 1, recruitCost: { food: 11, wood: 12, gold: 9 }, recruitSeconds: 35, foodUpkeepPerHr: 0.11, goldUpkeepPerHr: 0.09 },
      { tier: 2, name: 'Yew Longbowman', attack: 17, defense: 10, siegePower: 2, recruitCost: { food: 16, wood: 18, iron: 3, gold: 16 }, recruitSeconds: 55, foodUpkeepPerHr: 0.15, goldUpkeepPerHr: 0.15 },
      { tier: 3, name: 'Ranger Marksman', attack: 26, defense: 15, siegePower: 3, recruitCost: { food: 24, wood: 26, iron: 7, gold: 28 }, recruitSeconds: 85, foodUpkeepPerHr: 0.2, goldUpkeepPerHr: 0.24 },
      { tier: 4, name: 'Bodkin Sharpshooter', attack: 39, defense: 22, siegePower: 4, recruitCost: { food: 35, wood: 36, iron: 13, gold: 46 }, recruitSeconds: 125, foodUpkeepPerHr: 0.26, goldUpkeepPerHr: 0.35 },
      { tier: 5, name: 'Royal Falcon Archer', attack: 58, defense: 32, siegePower: 6, recruitCost: { food: 48, wood: 50, iron: 22, gold: 74 }, recruitSeconds: 185, foodUpkeepPerHr: 0.34, goldUpkeepPerHr: 0.5 },
    ],
  },
  crossbowmen: {
    id: 'crossbowmen',
    name: 'Crossbowmen',
    roleTag: 'Armor-Piercing Bolts',
    counters: ['footmen', 'siege'],
    counteredBy: ['cavalry'],
    icon: '/assets/icons/icon_arrow.png',
    accent: '#c9a66b',
    researchCosts: [
      { gold: 160, wood: 90, iron: 50 },
      { gold: 320, wood: 150, iron: 95 },
      { gold: 580, wood: 220, iron: 175 },
      { gold: 1020, wood: 340, iron: 310 },
    ],
    researchSeconds: [330, 660, 1320, 2500],
    tiers: [
      { tier: 1, name: 'Light Crossbowman', attack: 13, defense: 8, siegePower: 2, recruitCost: { food: 12, wood: 10, iron: 5, gold: 11 }, recruitSeconds: 40, foodUpkeepPerHr: 0.12, goldUpkeepPerHr: 0.11 },
      { tier: 2, name: 'Pavise Crossbowman', attack: 20, defense: 14, siegePower: 3, recruitCost: { food: 18, wood: 15, iron: 9, gold: 19 }, recruitSeconds: 60, foodUpkeepPerHr: 0.16, goldUpkeepPerHr: 0.18 },
      { tier: 3, name: 'Steel Arbalest', attack: 30, defense: 21, siegePower: 4, recruitCost: { food: 26, wood: 20, iron: 15, gold: 32 }, recruitSeconds: 92, foodUpkeepPerHr: 0.22, goldUpkeepPerHr: 0.28 },
      { tier: 4, name: 'Windlass Marksman', attack: 44, defense: 30, siegePower: 6, recruitCost: { food: 38, wood: 28, iron: 24, gold: 52 }, recruitSeconds: 135, foodUpkeepPerHr: 0.28, goldUpkeepPerHr: 0.4 },
      { tier: 5, name: 'Imperial Siege Arbalest', attack: 65, defense: 44, siegePower: 9, recruitCost: { food: 54, wood: 40, iron: 38, gold: 82 }, recruitSeconds: 200, foodUpkeepPerHr: 0.36, goldUpkeepPerHr: 0.56 },
    ],
  },
  cavalry: {
    id: 'cavalry',
    name: 'Cavalry',
    roleTag: 'Flanking Shock Charge',
    counters: ['archers', 'crossbowmen', 'siege'],
    counteredBy: ['pikemen'],
    icon: '/assets/icons/bp_axe.png',
    accent: '#d47c64',
    researchCosts: [
      { gold: 180, food: 120, iron: 55 },
      { gold: 360, food: 220, iron: 110 },
      { gold: 660, food: 360, iron: 200 },
      { gold: 1150, food: 540, iron: 350 },
    ],
    researchSeconds: [360, 720, 1440, 2700],
    tiers: [
      { tier: 1, name: 'Mounted Scout', attack: 14, defense: 11, siegePower: 2, recruitCost: { food: 22, wood: 8, gold: 16 }, recruitSeconds: 50, foodUpkeepPerHr: 0.22, goldUpkeepPerHr: 0.16 },
      { tier: 2, name: 'Light Lancer', attack: 22, defense: 18, siegePower: 3, recruitCost: { food: 32, iron: 8, gold: 28 }, recruitSeconds: 75, foodUpkeepPerHr: 0.28, goldUpkeepPerHr: 0.26 },
      { tier: 3, name: 'Armored Outrider', attack: 34, defense: 28, siegePower: 5, recruitCost: { food: 46, iron: 16, gold: 46 }, recruitSeconds: 110, foodUpkeepPerHr: 0.36, goldUpkeepPerHr: 0.38 },
      { tier: 4, name: 'Heavy Knight', attack: 51, defense: 42, siegePower: 7, recruitCost: { food: 64, iron: 28, gold: 74 }, recruitSeconds: 160, foodUpkeepPerHr: 0.46, goldUpkeepPerHr: 0.54 },
      { tier: 5, name: 'Royal Cataphract', attack: 75, defense: 62, siegePower: 10, recruitCost: { food: 88, iron: 46, gold: 112 }, recruitSeconds: 230, foodUpkeepPerHr: 0.6, goldUpkeepPerHr: 0.76 },
    ],
  },
  siege: {
    id: 'siege',
    name: 'Siege Engineers',
    roleTag: 'Wall & Fortification Breakers',
    counters: ['footmen'],
    counteredBy: ['cavalry', 'crossbowmen'],
    icon: '/assets/icons/bp_beams.png',
    accent: '#b68cd4',
    researchCosts: [
      { gold: 200, wood: 160, stone: 110, iron: 60 },
      { gold: 400, wood: 260, stone: 190, iron: 120 },
      { gold: 720, wood: 400, stone: 310, iron: 220 },
      { gold: 1280, wood: 600, stone: 480, iron: 380 },
    ],
    researchSeconds: [420, 840, 1680, 3000],
    tiers: [
      { tier: 1, name: 'Battering Ram Crew', attack: 10, defense: 14, siegePower: 22, recruitCost: { wood: 34, stone: 12, iron: 6, gold: 22 }, recruitSeconds: 70, foodUpkeepPerHr: 0.2, goldUpkeepPerHr: 0.22 },
      { tier: 2, name: 'Siege Onager', attack: 16, defense: 20, siegePower: 36, recruitCost: { wood: 52, stone: 22, iron: 12, gold: 38 }, recruitSeconds: 105, foodUpkeepPerHr: 0.26, goldUpkeepPerHr: 0.34 },
      { tier: 3, name: 'Iron Mangonel', attack: 24, defense: 30, siegePower: 56, recruitCost: { wood: 74, stone: 36, iron: 22, gold: 62 }, recruitSeconds: 150, foodUpkeepPerHr: 0.34, goldUpkeepPerHr: 0.48 },
      { tier: 4, name: 'Counterweight Trebuchet', attack: 36, defense: 42, siegePower: 84, recruitCost: { wood: 105, stone: 54, iron: 36, gold: 98 }, recruitSeconds: 210, foodUpkeepPerHr: 0.42, goldUpkeepPerHr: 0.68 },
      { tier: 5, name: 'Royal Bombard Battery', attack: 54, defense: 58, siegePower: 126, recruitCost: { wood: 145, stone: 80, iron: 58, gold: 148 }, recruitSeconds: 280, foodUpkeepPerHr: 0.54, goldUpkeepPerHr: 0.94 },
    ],
  },
};
