import { createEmptyArmyState } from './army';
import type {
  ActiveScoutMission,
  BuildingInstance,
  CitySnapshot,
  ConquestState,
  ConquestTerritory,
  CropPlot,
  NaturalNode,
  RealmState,
  ResourceKey,
  SoldierClass,
  TerritoryBiome,
  TierCounts,
} from './types';

export const ATLAS_VIEWBOX_W = 1000;
export const ATLAS_VIEWBOX_H = 562;

export function getEffectiveWarDurationMs(territory: ConquestTerritory): number {
  return territory.warDurationMs;
}

interface Pt {
  x: number;
  y: number;
}

interface TerritorySeed {
  id: string;
  name: string;
  siteX: number;
  siteY: number;
  size: 'small' | 'medium' | 'large';
  rulerName: string;
  rulerTitle: string;
  rulerPortrait: string;
  biome: TerritoryBiome;
  tradeGoods: ResourceKey[];
  specialty: string;
}

/**
 * 15 dramatically uneven province sites inspired by Europe's varied territory sizes.
 * Shared Voronoi edges are subdivided with deterministic organic midpoint displacement
 * so borders look hand-drawn & natural while mathematically interlocking with ZERO gaps!
 */
const PROVINCE_SEEDS: TerritorySeed[] = [
  { id: 't1', name: 'Frostmere Reach', siteX: 88, siteY: 94, size: 'medium', rulerName: 'Jarl Halvar', rulerTitle: 'Lord of the North March', rulerPortrait: '/assets/portraits/hunter.jpg', biome: 'highlands', tradeGoods: ['iron', 'food', 'wood'], specialty: 'Hardened timber & northern hunting packs' },
  { id: 't2', name: 'Pinecrest Vale', siteX: 282, siteY: 74, size: 'large', rulerName: 'Baroness Astrid', rulerTitle: 'Warden of the Pines', rulerPortrait: '/assets/portraits/herbalist.jpg', biome: 'forest', tradeGoods: ['wood', 'herbs', 'food'], specialty: 'Skilled bowyers & medicinal herb gardens' },
  { id: 't3', name: 'Ironcrag Uplands', siteX: 558, siteY: 82, size: 'large', rulerName: 'Duke Torin', rulerTitle: 'Hammer of the Crags', rulerPortrait: '/assets/portraits/blacksmith.jpg', biome: 'mountains', tradeGoods: ['iron', 'stone', 'gold'], specialty: 'Deep iron veins & heavy armor smithies' },
  { id: 't4', name: 'Stormwatch Ridge', siteX: 786, siteY: 92, size: 'medium', rulerName: 'Margrave Orin', rulerTitle: 'Keeper of the High Watch', rulerPortrait: '/assets/portraits/knight.jpg', biome: 'highlands', tradeGoods: ['stone', 'iron', 'firewood'], specialty: 'Elevated stone ramparts & veteran infantry' },
  { id: 't5', name: 'Bleakshore Heath', siteX: 938, siteY: 162, size: 'small', rulerName: 'Bailiff Maren', rulerTitle: 'Reeve of the Heath', rulerPortrait: '/assets/portraits/fisher.jpg', biome: 'plains', tradeGoods: ['food', 'gold', 'wood'], specialty: 'Fast river barges & nimble skirmishers' },
  { id: 't6', name: 'Amberwood Shire', siteX: 146, siteY: 274, size: 'large', rulerName: 'Earl Bram', rulerTitle: 'Master of Amberwood', rulerPortrait: '/assets/portraits/peddler.jpg', biome: 'forest', tradeGoods: ['wood', 'firewood', 'herbs'], specialty: 'Dense oak groves & seasoned charcoal kilns' },
  { id: 't7', name: 'Heartland Keep', siteX: 342, siteY: 238, size: 'small', rulerName: 'High Lord Kael', rulerTitle: 'Warden of the Crossroads', rulerPortrait: '/assets/portraits/knight.jpg', biome: 'plains', tradeGoods: ['food', 'gold', 'wood'], specialty: 'Central trade roads & balanced levy garrisons' },
  { id: 't8', name: 'Silverbrook Fields', siteX: 468, siteY: 292, size: 'small', rulerName: 'Steward Osric', rulerTitle: 'Master of the Granaries', rulerPortrait: '/assets/portraits/cook.jpg', biome: 'plains', tradeGoods: ['food', 'gold', 'herbs'], specialty: 'Fertile river mills & abundant grain stores' },
  { id: 't9', name: 'Ashenfell March', siteX: 676, siteY: 248, size: 'large', rulerName: 'Count Vaelen', rulerTitle: 'Warden of the Ash', rulerPortrait: '/assets/portraits/smuggler.jpg', biome: 'highlands', tradeGoods: ['iron', 'stone', 'firewood'], specialty: 'Ambushes, border scouts & iron crossbows' },
  { id: 't10', name: 'Sunspire Terrace', siteX: 888, siteY: 326, size: 'medium', rulerName: 'Archon Soren', rulerTitle: 'Voice of Sunspire', rulerPortrait: '/assets/portraits/merchant.jpg', biome: 'plains', tradeGoods: ['gold', 'food', 'herbs'], specialty: 'Wealthy toll houses & hired pike companies' },
  { id: 't11', name: 'Mistfen Basin', siteX: 98, siteY: 468, size: 'small', rulerName: 'Matron Fenn', rulerTitle: 'Speaker of the Fens', rulerPortrait: '/assets/portraits/herbalist.jpg', biome: 'marsh', tradeGoods: ['herbs', 'wood', 'food'], specialty: 'Boggy approaches that slow heavy cavalry' },
  { id: 't12', name: 'Oakhaven Barony', siteX: 294, siteY: 422, size: 'large', rulerName: 'Baron Cedric', rulerTitle: 'Lord of the Great Oak', rulerPortrait: '/assets/portraits/merchant.jpg', biome: 'forest', tradeGoods: ['wood', 'food', 'gold'], specialty: 'Prosperous sawmills & sturdy shieldwalls' },
  { id: 't13', name: 'Goldcrest Valley', siteX: 544, siteY: 462, size: 'large', rulerName: 'Prince Aldric', rulerTitle: 'Heir of Goldcrest', rulerPortrait: '/assets/portraits/croupier.jpg', biome: 'plains', tradeGoods: ['gold', 'food', 'iron'], specialty: 'Rich toll treasuries & mounted lancers' },
  { id: 't14', name: 'Redstone Keep', siteX: 738, siteY: 428, size: 'medium', rulerName: 'Warlord Garrick', rulerTitle: 'Scourge of Redstone', rulerPortrait: '/assets/portraits/blacksmith.jpg', biome: 'mountains', tradeGoods: ['stone', 'iron', 'gold'], specialty: 'Heavy siege workshops & quarried walls' },
  { id: 't15', name: 'Crownfall Bastion', siteX: 912, siteY: 492, size: 'small', rulerName: 'Grand Duke Vane', rulerTitle: 'Sovereign of Crownfall', rulerPortrait: '/assets/portraits/knight.jpg', biome: 'mountains', tradeGoods: ['gold', 'iron', 'stone'], specialty: 'Elite citadel guard & layered fortifications' },
];

function clipPolygonHalfPlane(poly: Pt[], a: Pt, b: Pt): { clipped: Pt[]; touched: boolean } {
  // Keep points p where (p - mid) · (a - b) >= 0 (closer to a than b)
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const nx = a.x - b.x;
  const ny = a.y - b.y;
  const dist = (p: Pt) => (p.x - mx) * nx + (p.y - my) * ny;

  const out: Pt[] = [];
  let touched = false;
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % poly.length];
    const dc = dist(cur);
    const dn = dist(nxt);
    const curIn = dc >= -1e-4;
    const nxtIn = dn >= -1e-4;
    if (curIn && nxtIn) {
      out.push(nxt);
    } else if (curIn && !nxtIn) {
      const t = dc / (dc - dn || 1);
      out.push({ x: cur.x + (nxt.x - cur.x) * t, y: cur.y + (nxt.y - cur.y) * t });
      touched = true;
    } else if (!curIn && nxtIn) {
      const t = dc / (dc - dn || 1);
      out.push({ x: cur.x + (nxt.x - cur.x) * t, y: cur.y + (nxt.y - cur.y) * t });
      out.push(nxt);
      touched = true;
    }
  }
  return { clipped: out, touched };
}

function polygonCentroid(poly: Pt[]): Pt {
  if (poly.length === 0) return { x: 500, y: 281 };
  let sx = 0;
  let sy = 0;
  for (const p of poly) {
    sx += p.x;
    sy += p.y;
  }
  return { x: Math.round(sx / poly.length), y: Math.round(sy / poly.length) };
}

interface ComputedProvince {
  seed: TerritorySeed;
  polygon: string;
  pts: Pt[];
  labelX: number;
  labelY: number;
  neighbors: string[];
}

/** Deterministically subdivides a straight Voronoi edge into organic hand-drawn border vertices.
 * Using canonical endpoint ordering guarantees BOTH neighboring provinces get the EXACT same edge! */
function wavyEdgePoints(a: Pt, b: Pt): Pt[] {
  const isBorderEdge =
    (a.x <= 1 && b.x <= 1) ||
    (a.x >= ATLAS_VIEWBOX_W - 1 && b.x >= ATLAS_VIEWBOX_W - 1) ||
    (a.y <= 1 && b.y <= 1) ||
    (a.y >= ATLAS_VIEWBOX_H - 1 && b.y >= ATLAS_VIEWBOX_H - 1);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (isBorderEdge || len < 26) return [a];

  // Canonical orientation so both adjacent cells displace the edge identically
  const forward = a.x < b.x || (Math.abs(a.x - b.x) < 0.1 && a.y < b.y);
  const p0 = forward ? a : b;
  const p1 = forward ? b : a;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const nx = -dy / len;
  const ny = dx / len;
  const seed = Math.round(p0.x * 13 + p0.y * 37 + p1.x * 7 + p1.y * 23);
  const rand = seededRand(Math.abs(seed) + 17);

  const steps = Math.max(2, Math.min(5, Math.floor(len / 44)));
  const amp = Math.min(18, len * 0.11);
  const midPts: Pt[] = [];
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const envelope = Math.sin(t * Math.PI); // 0 at vertices, max at middle
    const offset = (rand() - 0.5) * 2 * amp * envelope;
    midPts.push({
      x: Math.round(p0.x + dx * t + nx * offset),
      y: Math.round(p0.y + dy * t + ny * offset),
    });
  }
  const ordered = forward ? midPts : midPts.reverse();
  return [a, ...ordered];
}

function buildVoronoiProvinces(): ComputedProvince[] {
  const baseRect: Pt[] = [
    { x: 0, y: 0 },
    { x: ATLAS_VIEWBOX_W, y: 0 },
    { x: ATLAS_VIEWBOX_W, y: ATLAS_VIEWBOX_H },
    { x: 0, y: ATLAS_VIEWBOX_H },
  ];

  // Exact polygon per seed
  const cells: Pt[][] = PROVINCE_SEEDS.map((a, i) => {
    let poly = [...baseRect];
    for (let j = 0; j < PROVINCE_SEEDS.length; j++) {
      if (i === j) continue;
      const b = PROVINCE_SEEDS[j];
      poly = clipPolygonHalfPlane(poly, { x: a.siteX, y: a.siteY }, { x: b.siteX, y: b.siteY }).clipped;
    }
    return poly;
  });

  // Compute exact shared-edge adjacency (two cells are neighbors iff they share >= 2 nearly identical vertices!)
  const neighborSets: Set<string>[] = PROVINCE_SEEDS.map(() => new Set<string>());
  const eq = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y) < 3.5;

  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      let shared = 0;
      for (const p of cells[i]) {
        if (cells[j].some((q) => eq(p, q))) shared++;
      }
      if (shared >= 2) {
        neighborSets[i].add(PROVINCE_SEEDS[j].id);
        neighborSets[j].add(PROVINCE_SEEDS[i].id);
      }
    }
  }

  return PROVINCE_SEEDS.map((seed, i) => {
    const rawPts = cells[i];
    const wavyPts: Pt[] = [];
    for (let k = 0; k < rawPts.length; k++) {
      const a = rawPts[k];
      const b = rawPts[(k + 1) % rawPts.length];
      wavyPts.push(...wavyEdgePoints(a, b));
    }
    const c = polygonCentroid(rawPts);
    const polygon = wavyPts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
    return {
      seed,
      polygon,
      pts: wavyPts,
      labelX: c.x,
      labelY: c.y,
      neighbors: Array.from(neighborSets[i]),
    };
  });
}

const COMPUTED_PROVINCES = buildVoronoiProvinces();

const ACTIVITY_POOL = [
  'Bustling Market',
  'Border Patrols',
  'Harvest Festival',
  'Fortifying Walls',
  'Timber Convoy',
  'Quiet Watch',
  'Tax Caravan',
  'Militia Drill',
  'Foundry Smoke',
  'Road Repairs',
];

const WEALTH_LEVELS: Array<'Modest' | 'Prosperous' | 'Wealthy' | 'Opulent'> = [
  'Modest',
  'Prosperous',
  'Wealthy',
  'Opulent',
];

function seededRand(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getComputedProvince(id: string): ComputedProvince | undefined {
  return COMPUTED_PROVINCES.find((p) => p.seed.id === id);
}

/** Hydrates exact Voronoi borders, matching NPC portrait & living-world data (safe for old saves!). */
export function getTerritoryDisplayData(t: ConquestTerritory): {
  polygon: string;
  labelX: number;
  labelY: number;
  neighbors: string[];
  rulerName: string;
  rulerTitle: string;
  rulerPortrait: string;
  biome: TerritoryBiome;
  populationEstimate: number;
  wealthLevel: 'Modest' | 'Prosperous' | 'Wealthy' | 'Opulent';
  tradeGoods: ResourceKey[];
  activityStatus: string;
  specialty: string;
  scouted: boolean;
} {
  const prov = getComputedProvince(t.id);
  const s = prov?.seed;
  const rand = seededRand(hashId(t.id) + (t.difficultyRank || 1) * 97);
  const sizeBase = t.size === 'large' ? 1900 : t.size === 'medium' ? 1250 : 720;
  const popEst = t.populationEstimate ?? Math.round(sizeBase + rand() * sizeBase * 0.65);
  const wealthIdx = Math.min(3, Math.floor(rand() * 4));
  const actIdx = Math.floor(rand() * ACTIVITY_POOL.length);
  const isOurs = t.status === 'owned' || t.status === 'ruins';

  return {
    polygon: prov?.polygon ?? t.polygon,
    labelX: prov?.labelX ?? t.labelX,
    labelY: prov?.labelY ?? t.labelY,
    neighbors: prov?.neighbors ?? t.neighbors,
    // Conquered or ruins territories show US as the ruler & mirror our realm attributes (population stays per-territory!)
    rulerName: isOurs ? 'You (Steward)' : (s?.rulerName ?? t.rulerName ?? 'Lord Regent'),
    rulerTitle: isOurs ? 'Ruler of Dvarholm' : (s?.rulerTitle ?? t.rulerTitle ?? 'Warden of the Realm'),
    rulerPortrait: isOurs ? '/assets/portraits/knight.jpg' : (s?.rulerPortrait ?? t.rulerPortrait ?? '/assets/portraits/knight.jpg'),
    biome: s?.biome ?? t.biome ?? 'plains',
    populationEstimate: popEst,
    wealthLevel: isOurs ? 'Prosperous' : (t.wealthLevel ?? WEALTH_LEVELS[wealthIdx]),
    tradeGoods: s?.tradeGoods ?? t.tradeGoods ?? ['food', 'wood'],
    activityStatus: isOurs
      ? (t.status === 'ruins' ? 'Restoring Ruins' : 'Under Your Rule')
      : (t.activityStatus ?? ACTIVITY_POOL[actIdx]),
    specialty: isOurs
      ? 'Royal administration, trade roads & realm militia'
      : (s?.specialty ?? 'Local timber, wheat fields, and militia patrols'),
    scouted: isOurs || Boolean(t.scouted),
  };
}

/** Ensures existing saved ConquestState territories align with exact Voronoi borders & neighbor graph. */
export function upgradeConquestToAtlas(conquest: ConquestState): ConquestState {
  return {
    ...conquest,
    activeScoutMission: conquest.activeScoutMission ?? null,
    territories: conquest.territories.map((t) => {
      const d = getTerritoryDisplayData(t);
      return {
        ...t,
        polygon: d.polygon,
        labelX: d.labelX,
        labelY: d.labelY,
        neighbors: d.neighbors,
        rulerName: d.rulerName,
        rulerTitle: d.rulerTitle,
        rulerPortrait: d.rulerPortrait,
        biome: d.biome,
        populationEstimate: d.populationEstimate,
        wealthLevel: d.wealthLevel,
        tradeGoods: d.tradeGoods,
        activityStatus: d.activityStatus,
        scouted: d.scouted,
      };
    }),
  };
}

/** Builds a balanced enemy garrison matching a territory's hidden difficulty rank (1..14). */
export function buildEnemyGarrisonForRank(
  rank: number,
  rand: () => number,
): Record<SoldierClass, TierCounts> {
  const g = createEmptyArmyState().garrison;
  const clamped = Math.max(1, Math.min(14, rank));
  const tier = Math.min(5, Math.max(1, Math.ceil(clamped / 3)));
  const tIdx = tier - 1;
  const prevIdx = Math.max(0, tIdx - 1);
  const baseCount = Math.round(14 + clamped * 6 + rand() * 8);

  g.footmen[tIdx] = Math.round(baseCount * 0.28);
  g.pikemen[tIdx] = Math.round(baseCount * 0.2);
  g.archers[tIdx] = Math.round(baseCount * 0.22);
  g.crossbowmen[prevIdx] = Math.round(baseCount * 0.14);
  g.cavalry[tIdx] = Math.round(baseCount * 0.16);
  if (clamped >= 4) {
    g.siege[prevIdx] = Math.max(2, Math.round(clamped * 0.7));
  }
  return g;
}

/** Generates a fresh 15-province Conquest Map with exact Voronoi shared-edge adjacency. */
export function createInitialConquestState(
  seed: number,
  initialHomeSnapshot: Omit<CitySnapshot, 'territoryId' | 'name'>,
): ConquestState {
  const rand = seededRand(seed);
  const startIdx = Math.floor(rand() * COMPUTED_PROVINCES.length);
  const homeProv = COMPUTED_PROVINCES[startIdx];

  const visitedOrder: string[] = [];
  const visited = new Set<string>([homeProv.seed.id]);
  const dfs = (curId: string) => {
    const prov = COMPUTED_PROVINCES.find((p) => p.seed.id === curId);
    if (!prov) return;
    const nbrs = [...prov.neighbors].sort(() => rand() - 0.5);
    for (const n of nbrs) {
      if (!visited.has(n)) {
        visited.add(n);
        visitedOrder.push(n);
        dfs(n);
      }
    }
  };
  dfs(homeProv.seed.id);

  const rankMap = new Map<string, number>();
  rankMap.set(homeProv.seed.id, 0);
  visitedOrder.forEach((id, idx) => {
    const baseRank = idx + 1;
    const jitter = idx < 2 ? 0 : Math.floor((rand() - 0.35) * 3);
    rankMap.set(id, Math.max(1, Math.min(14, baseRank + jitter)));
  });

  const territories: ConquestTerritory[] = COMPUTED_PROVINCES.map((prov) => {
    const s = prov.seed;
    const isHome = s.id === homeProv.seed.id;
    const rank = rankMap.get(s.id) ?? 5;
    const warHours = s.size === 'small' ? 5 : s.size === 'medium' ? 6.5 : 8;
    const sizeBase = s.size === 'large' ? 2100 : s.size === 'medium' ? 1350 : 780;
    const popEst = isHome ? initialHomeSnapshot.population : Math.round(sizeBase + rand() * sizeBase * 0.55);
    const wealthLevel = isHome
      ? 'Prosperous'
      : WEALTH_LEVELS[Math.min(3, Math.floor(rank / 4) + Math.floor(rand() * 2))];

    return {
      id: s.id,
      name: isHome ? 'Dvarholm' : s.name,
      polygon: prov.polygon,
      labelX: prov.labelX,
      labelY: prov.labelY,
      size: s.size,
      neighbors: prov.neighbors,
      status: isHome ? 'owned' : 'enemy',
      difficultyRank: rank,
      fortification: isHome ? 0 : Math.round(45 + rank * 38),
      warDurationMs: Math.round(warHours * 3_600_000),
      enemyGarrison: isHome ? createEmptyArmyState().garrison : buildEnemyGarrisonForRank(rank, rand),
      ruinsClearJob: null,
      rulerName: isHome ? 'You (Steward)' : s.rulerName,
      rulerTitle: isHome ? 'Ruler of Dvarholm' : s.rulerTitle,
      rulerPortrait: s.rulerPortrait,
      biome: s.biome,
      populationEstimate: popEst,
      wealthLevel,
      tradeGoods: s.tradeGoods,
      activityStatus: isHome ? 'Under Your Rule' : ACTIVITY_POOL[Math.floor(rand() * ACTIVITY_POOL.length)],
      scouted: isHome,
      scoutedAt: isHome ? seed : null,
    };
  });

  return {
    homeTerritoryId: homeProv.seed.id,
    activeCityId: homeProv.seed.id,
    territories,
    cities: {
      [homeProv.seed.id]: {
        ...initialHomeSnapshot,
        territoryId: homeProv.seed.id,
        name: 'Dvarholm',
      },
    },
    activeScoutMission: null,
    activeConquestWar: null,
    activeBigWar: null,
    nextBigWarAt: null,
    warReports: [],
  };
}

/** BFS shortest border-hop distance using exact Voronoi adjacency. */
export function getTerritoryGraphDistance(
  conquest: ConquestState,
  fromId: string,
  toId: string,
): number {
  if (fromId === toId) return 0;
  const q: Array<[string, number]> = [[fromId, 0]];
  const seen = new Set<string>([fromId]);
  while (q.length > 0) {
    const [cur, d] = q.shift()!;
    const prov = getComputedProvince(cur);
    const nbrs = prov?.neighbors ?? conquest.territories.find((x) => x.id === cur)?.neighbors ?? [];
    for (const n of nbrs) {
      if (n === toId) return d + 1;
      if (!seen.has(n)) {
        seen.add(n);
        q.push([n, d + 1]);
      }
    }
  }
  return 2;
}

/** Scout mission timings: outbound travel (8m/hop), on-site survey (6m), and return trip (8m/hop). */
export function getScoutMissionDurations(
  conquest: ConquestState,
  fromCityId: string,
  targetTerritoryId: string,
): { outboundMs: number; surveyMs: number; returnMs: number; totalMs: number } {
  const hops = Math.max(1, getTerritoryGraphDistance(conquest, fromCityId, targetTerritoryId));
  const outboundMs = hops * 8 * 60_000;
  const surveyMs = 6 * 60_000;
  const returnMs = hops * 8 * 60_000;
  return { outboundMs, surveyMs, returnMs, totalMs: outboundMs + surveyMs + returnMs };
}

export type ScoutPhase = 'outbound' | 'scouting' | 'returning' | 'complete';

export function getScoutMissionPhase(mission: ActiveScoutMission, now: number): ScoutPhase {
  if (now < mission.arriveAt) return 'outbound';
  if (now < mission.surveyEndsAt) return 'scouting';
  if (now < mission.returnsAt) return 'returning';
  return 'complete';
}

export function estimateBattleWinChance(attackerEffective: number, defenderEffective: number): number {
  if (attackerEffective <= 0) return 0;
  const ratio = attackerEffective / Math.max(1, defenderEffective);
  const pct = Math.round(100 / (1 + Math.exp(-4.2 * (ratio - 1))));
  return Math.max(3, Math.min(97, pct));
}

/**
 * Generates a unique, power-scaled procedural enemy city layout for Live Siege View!
 * Every territory has distinct buildings, watchtower counts, crops, trees & rocks based on its rank & id.
 */
export function createEnemySiegeCitySnapshot(territory: ConquestTerritory): CitySnapshot {
  const tId = territory.id;
  const rand = seededRand(hashId(tId) + territory.difficultyRank * 131);
  const rank = Math.max(1, Math.min(14, territory.difficultyRank));
  const keepLv = Math.min(4, Math.max(1, Math.ceil(rank / 3.5)));
  const placedBuildings: Array<{ x: number; y: number }> = [{ x: 12, y: 12 }];
  const occupied = new Set<string>(['12,12']);

  // Enforces a 2-tile clearance around every building so trees, rocks, plots & other buildings NEVER overlap!
  const isClearOfBuildings = (x: number, y: number, minGap: number): boolean =>
    placedBuildings.every((b) => Math.max(Math.abs(x - b.x), Math.abs(y - b.y)) >= minGap);

  const pickFree = (minR: number, maxR: number, isBuilding = false): { x: number; y: number } | null => {
    const gap = isBuilding ? 3 : 2;
    for (let attempt = 0; attempt < 90; attempt++) {
      const x = 12 + Math.floor((rand() - 0.5) * (maxR * 2 + 1));
      const y = 12 + Math.floor((rand() - 0.5) * (maxR * 2 + 1));
      const d = Math.abs(x - 12) + Math.abs(y - 12);
      const k = `${x},${y}`;
      if (d >= minR && d <= maxR && x >= 5 && x <= 19 && y >= 5 && y <= 19 && !occupied.has(k) && isClearOfBuildings(x, y, gap)) {
        occupied.add(k);
        if (isBuilding) placedBuildings.push({ x, y });
        return { x, y };
      }
    }
    return null;
  };

  const buildings: BuildingInstance[] = [
    { id: `eb-keep-${tId}`, type: 'keep', gridX: 12, gridY: 12, level: keepLv, construction: null, assignedWorkers: 0 },
  ];

  // Watchtowers scale from 1 (weak) up to 4 (fortress)
  const wtCount = rank >= 10 ? 4 : rank >= 6 ? 3 : rank >= 3 ? 2 : 1;
  for (let i = 0; i < wtCount; i++) {
    const p = pickFree(3, 6, true);
    if (!p) continue;
    buildings.push({
      id: `eb-wt-${i}-${tId}`,
      type: 'watchtower',
      gridX: p.x,
      gridY: p.y,
      level: Math.min(3, Math.max(1, Math.ceil(rank / 4))),
      construction: null,
      assignedWorkers: 0,
    });
  }

  // Unique mix of military & economic structures scaling with power
  const pool: BuildingInstance['type'][] = ['cottage', 'forge', 'barracks', 'windmill', 'granary', 'farmhouse', 'lumber_camp', 'quarry'];
  const extraBuildings = Math.min(7, 2 + Math.floor(rank / 2));
  for (let i = 0; i < extraBuildings; i++) {
    const type = pool[Math.floor(rand() * pool.length)];
    const p = pickFree(3, 7, true);
    if (!p) continue;
    buildings.push({
      id: `eb-x-${i}-${tId}`,
      type,
      gridX: p.x,
      gridY: p.y,
      level: Math.min(3, Math.max(1, Math.ceil((rank * (0.6 + rand() * 0.6)) / 5))),
      construction: null,
      assignedWorkers: 0,
    });
  }

  // Random crop plots (strictly outside building footprints)
  const cropIds = ['wheat', 'barley', 'rye', 'carrot', 'pumpkin', 'turnip'];
  const plotCount = 1 + Math.floor(rand() * 3);
  const plots: CropPlot[] = [];
  for (let i = 0; i < plotCount; i++) {
    const p = pickFree(3, 7, false);
    if (!p) continue;
    plots.push({
      id: `ep-${i}-${tId}`,
      gridX: p.x,
      gridY: p.y,
      cropId: cropIds[Math.floor(rand() * cropIds.length)],
      plantedAt: 0,
      maturesAt: 0,
      stage: rand() > 0.45 ? 'ready' : 'growing',
    });
  }

  // Random trees, rocks & berry bushes (strictly outside building footprints)
  const nodeKinds: NaturalNode['kind'][] = ['tree', 'tree', 'rock', 'berry_bush'];
  const nodeCount = 5 + Math.floor(rand() * 5);
  const naturalNodes: NaturalNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const p = pickFree(4, 8, false);
    if (!p) continue;
    naturalNodes.push({
      id: `en-${i}-${tId}`,
      kind: nodeKinds[Math.floor(rand() * nodeKinds.length)],
      gridX: p.x,
      gridY: p.y,
      variant: Math.floor(rand() * 2),
    });
  }

  return {
    territoryId: tId,
    name: territory.name,
    buildings,
    plots,
    naturalNodes,
    husbandry: [],
    hearth: { fuel: 70, lit: true, lastStokedAt: 0 },
    population: 10 + rank * 2,
    sickVillagers: 0,
    army: {
      ...createEmptyArmyState(),
      garrison: territory.enemyGarrison,
    },
  };
}

/** Sums all healthy garrisoned soldiers across ALL owned cities (used for silent multi-city army deployment). */
export function getCombinedOwnedGarrison(conquest: ConquestState): Record<SoldierClass, TierCounts> {
  const total = createEmptyArmyState().garrison;
  const classes: SoldierClass[] = ['footmen', 'pikemen', 'archers', 'crossbowmen', 'cavalry', 'siege'];
  for (const city of Object.values(conquest.cities)) {
    for (const cls of classes) {
      for (let t = 0; t < 5; t++) {
        total[cls][t] += city.army?.garrison?.[cls]?.[t] ?? 0;
      }
    }
  }
  return total;
}

/** Creates a visual CitySnapshot representing a conquered territory currently in ruins (with damaged buildings & workers). */
export function createRuinsCitySnapshot(territory: ConquestTerritory): CitySnapshot {
  const base = createEnemySiegeCitySnapshot(territory);
  const workers = territory.ruinsClearJob?.villagersSent ?? 0;
  return {
    ...base,
    buildings: base.buildings.map((b, i) => ({
      ...b,
      damaged: i < Math.max(2, Math.ceil(base.buildings.length * 0.65)),
      repairJob:
        workers > 0 && i === 0
          ? {
              startedAt: territory.ruinsClearJob?.startedAt ?? 0,
              endsAt: territory.ruinsClearJob?.endsAt ?? 0,
              workersAssigned: workers,
            }
          : null,
    })),
    hearth: { fuel: 0, lit: false, lastStokedAt: 0 },
    population: Math.max(0, workers),
  };
}
export function createFreshClearedCity(territoryId: string, name: string, villagersCount: number): CitySnapshot {
  return {
    territoryId,
    name,
    buildings: [
      {
        id: `b-keep-${territoryId}`,
        type: 'keep',
        gridX: 12,
        gridY: 12,
        level: 1,
        construction: null,
        assignedWorkers: Math.min(2, villagersCount),
      },
    ],
    plots: [
      {
        id: `plot-${territoryId}-1`,
        gridX: 10,
        gridY: 12,
        cropId: null,
        plantedAt: null,
        maturesAt: null,
        stage: 'empty',
      },
    ],
    naturalNodes: [
      { id: `node-${territoryId}-t1`, kind: 'tree', gridX: 8, gridY: 10, variant: 0 },
      { id: `node-${territoryId}-t2`, kind: 'tree', gridX: 15, gridY: 9, variant: 1 },
      { id: `node-${territoryId}-t3`, kind: 'tree', gridX: 16, gridY: 14, variant: 0 },
      { id: `node-${territoryId}-r1`, kind: 'rock', gridX: 9, gridY: 15, variant: 0 },
      { id: `node-${territoryId}-r2`, kind: 'rock', gridX: 15, gridY: 15, variant: 1 },
      { id: `node-${territoryId}-b1`, kind: 'berry_bush', gridX: 11, gridY: 9, variant: 0 },
    ],
    husbandry: [],
    hearth: { fuel: 85, lit: true, lastStokedAt: Date.now() },
    population: Math.max(2, villagersCount),
    sickVillagers: 0,
    army: createEmptyArmyState(),
  };
}

/** Checks if an enemy territory shares an actual drawn border with ANY of the player's owned territories! */
export function isTerritoryAttackable(conquest: ConquestState, territoryId: string): boolean {
  const target = conquest.territories.find((t) => t.id === territoryId);
  if (!target || target.status !== 'enemy') return false;
  const prov = getComputedProvince(territoryId);
  const nbrs = prov?.neighbors ?? target.neighbors;
  return nbrs.some((nId) => {
    const nbr = conquest.territories.find((t) => t.id === nId);
    return nbr?.status === 'owned';
  });
}

/** Helper to snapshot the currently active city fields from RealmState back into conquest.cities. */
export function syncActiveCityToConquest(state: RealmState): ConquestState | undefined {
  if (!state.conquest) return undefined;
  const activeId = state.conquest.activeCityId;
  const existing = state.conquest.cities[activeId];
  const terr = state.conquest.territories.find((t) => t.id === activeId);
  return {
    ...state.conquest,
    cities: {
      ...state.conquest.cities,
      [activeId]: {
        territoryId: activeId,
        name: existing?.name ?? terr?.name ?? 'Dvarholm',
        buildings: state.buildings,
        plots: state.plots,
        naturalNodes: state.naturalNodes,
        husbandry: state.husbandry,
        hearth: state.hearth,
        population: state.population,
        sickVillagers: state.sickVillagers,
        army: state.army ?? createEmptyArmyState(),
      },
    },
  };
}
