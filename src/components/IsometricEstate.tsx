import { useEffect, useRef, useState } from 'react';
import {
  Application,
  Assets,
  Container,
  Graphics,
  Polygon,
  Sprite,
  Texture,
} from 'pixi.js';
import { BUILDINGS, HUSBANDRY } from '../engine/catalog';
import {
  buildBlockedSet,
  findWalkablePath,
  getApproachTile,
  getMapBoundsForKeepLevel,
  isInsideUnlocked,
  type GridPoint,
} from '../engine/pathfinding';
import { getAdjacencyBonusMultiplier, getCurrentSeason } from '../engine/simulation';
import type {
  BuildingInstance,
  CropPlot,
  HusbandryUnit,
  NaturalNode,
  RealmState,
  Season,
} from '../engine/types';
import type { PlacingItem } from './BuildMenu';
import {
  createArticulatedVillager,
  updateVillagerAnimation,
  type ArticulatedVillager,
  type VillagerProfession,
} from './VillagerRig';

export interface MapEffectEvent {
  id: number;
  kind: 'harvest' | 'speedup' | 'upgrade_start' | 'level_up' | 'stoke';
  gridX: number;
  gridY: number;
  label?: string;
}

export interface MovingEntity {
  kind: 'building' | 'plot' | 'husbandry';
  id: string;
}

interface IsometricEstateProps {
  state: RealmState;
  now: number;
  selectedBuildingId: string | null;
  selectedPlotId: string | null;
  selectedHusbandryId: string | null;
  selectedNodeId: string | null;
  movingEntity: MovingEntity | null;
  placingItem: PlacingItem | null;
  dayPhase: 'dawn' | 'noon' | 'dusk' | 'night';
  effects: MapEffectEvent[];
  paused?: boolean;
  battleMode?: boolean;
  ruinsMode?: boolean;
  onSelectBuilding: (id: string | null) => void;
  onSelectPlot: (id: string | null) => void;
  onSelectHusbandry: (id: string | null) => void;
  onSelectNode: (node: NaturalNode | null) => void;
  onMoveEntityTo: (entity: MovingEntity, gridX: number, gridY: number) => void;
  onPlaceItemAt: (item: PlacingItem, gridX: number, gridY: number) => void;
  onOpenPetitioner: () => void;
  onOpenSettler: () => void;
  onOpenCaravan: () => void;
  onOpenWar: () => void;
}

const TILE_W = 136;
const TILE_H = 68;
// Huge 5600x3150 valley canvas supporting 25x25 placable tiles!
const MAP_W = 5600;
const MAP_H = 3150;
const MAP_CENTER_GRID = 12;

function gridToIso(gx: number, gy: number): { x: number; y: number } {
  return {
    x: (gx - gy) * (TILE_W / 2),
    y: (gx + gy) * (TILE_H / 2),
  };
}

/**
 * Hard visual boundary repulsion: pushes any NPC world position smoothly outside
 * every building's rendered isometric footprint (walls, steps, firewood stacks)
 * so villagers & encounter NPCs NEVER clip onto steps or inside buildings!
 */
function pushOutsideBuildings(
  wx: number,
  wy: number,
  buildings: BuildingInstance[],
): { x: number; y: number } {
  let x = wx;
  let y = wy;
  for (const b of buildings) {
    const bIso = gridToIso(b.gridX, b.gridY);
    const cx = bIso.x;
    const cy = bIso.y + 6;
    const rx = b.type === 'keep' ? TILE_W * 0.72 : TILE_W * 0.64;
    const ry = b.type === 'keep' ? TILE_H * 0.82 : TILE_H * 0.72;
    const dx = x - cx;
    const dy = y - cy;
    const norm = Math.hypot(dx / rx, dy / ry);
    if (norm < 1) {
      if (norm < 0.001) {
        y = cy + ry + 2;
      } else {
        const push = (1.03 / norm);
        x = cx + dx * push;
        y = cy + dy * push;
      }
    }
  }
  return { x, y };
}

function isoToGrid(ix: number, iy: number): GridPoint {
  const gx = (ix / (TILE_W / 2) + iy / (TILE_H / 2)) / 2;
  const gy = (iy / (TILE_H / 2) - ix / (TILE_W / 2)) / 2;
  return { x: Math.round(gx), y: Math.round(gy) };
}

const SEASON_PARTICLE_COLOR: Record<Season, number> = {
  spring: 0xffd7e5,
  summer: 0xffe88a,
  autumn: 0xe87f35,
  winter: 0xf4f9ff,
};

const DAY_OVERLAY: Record<'dawn' | 'noon' | 'dusk' | 'night', { color: number; alpha: number }> = {
  dawn: { color: 0xffa858, alpha: 0.1 },
  noon: { color: 0xfff6dd, alpha: 0.01 },
  dusk: { color: 0xd45f22, alpha: 0.19 },
  night: { color: 0x0e1830, alpha: 0.42 },
};

interface Particle {
  g: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  kind: 'smoke' | 'ember' | 'weather' | 'burst' | 'ring';
}

interface SmartVillager {
  rig: ArticulatedVillager;
  gx: number;
  gy: number;
  path: GridPoint[];
  pathIdx: number;
  speed: number;
  taskPhase: 'to_work' | 'working' | 'to_dropoff' | 'idle';
  workTarget: GridPoint | null;
  workTargetKind: 'building' | 'node' | 'plot' | 'husbandry' | null;
  stateTimer: number;
  facingDir: 1 | -1;
  phaseOffset: number;
  workFxTimer: number;
}

interface FloatingBanner {
  text: string;
  sub: string;
  x: number;
  y: number;
}

interface FloatingPopup {
  id: number;
  text: string;
  x: number;
  y: number;
  kind: MapEffectEvent['kind'];
}

function getBuildingTextureKey(b: BuildingInstance, season: Season): string {
  if (b.construction) return 'scaffolding';
  let baseKey = BUILDINGS[b.type].spriteKey;
  if (b.type === 'keep') {
    baseKey = b.level <= 1 ? 'keep_lv1' : b.level >= 3 ? 'keep_lv3' : 'keep';
  } else if (b.type === 'forge' && b.level >= 2) {
    baseKey = 'forge_lv2';
  } else if (b.type === 'windmill' && b.level >= 2) {
    baseKey = 'windmill_lv2';
  } else if (b.type === 'farmhouse' && b.level >= 2) {
    baseKey = 'farmhouse_lv2';
  }
  return season === 'winter' ? `${baseKey}_winter` : baseKey;
}

const CROP_RIPE_SPRITE: Record<string, string> = {
  radish: 'plot_ready_radish',
  wheat: 'plot_ready_wheat',
  turnip: 'plot_ready_turnip',
  carrot: 'plot_ready_carrot',
  barley: 'plot_ready_barley',
  rye: 'plot_ready_rye',
  garlic: 'plot_ready_garlic',
  pumpkin: 'plot_ready_pumpkin',
  flax: 'plot_ready_flax',
  woad: 'plot_ready_woad',
  hops: 'plot_ready_hops',
  lavender: 'plot_ready_lavender',
  sage: 'plot_ready_sage',
  saffron: 'plot_ready_saffron',
  chamomile: 'plot_ready_chamomile',
};

function getCropPlotVisual(
  plot: CropPlot,
  now: number,
): { texKey: string; scaleYMod: number; blossomColor: number | null; sownStage: boolean } {
  if (plot.stage === 'empty' || !plot.cropId) {
    return { texKey: 'plot_empty', scaleYMod: 1, blossomColor: null, sownStage: false };
  }
  if (plot.stage === 'overgrown') {
    return { texKey: 'plot_overgrown', scaleYMod: 1, blossomColor: null, sownStage: false };
  }

  const ripeKey = CROP_RIPE_SPRITE[plot.cropId] ?? 'plot_ready_wheat';
  const blossomColor = plot.cropId === 'chamomile' ? 0xfff8dc : null;

  if (plot.stage === 'ready') {
    return { texKey: ripeKey, scaleYMod: 1, blossomColor, sownStage: false };
  }
  const planted = plot.plantedAt ?? now;
  const matures = plot.maturesAt ?? now + 1;
  const pct = Math.max(0, Math.min(1, (now - planted) / Math.max(1, matures - planted)));
  if (pct < 0.25) return { texKey: 'plot_empty', scaleYMod: 1, blossomColor: null, sownStage: true };
  if (pct < 0.65)
    return { texKey: 'plot_growing', scaleYMod: 0.94 + pct * 0.08, blossomColor: null, sownStage: false };
  return { texKey: ripeKey, scaleYMod: 0.88, blossomColor, sownStage: false };
}

export function IsometricEstate({
  state,
  now,
  selectedBuildingId,
  selectedPlotId,
  selectedHusbandryId,
  selectedNodeId,
  movingEntity,
  placingItem,
  dayPhase,
  effects,
  paused = false,
  battleMode = false,
  ruinsMode = false,
  onSelectBuilding,
  onSelectPlot,
  onSelectHusbandry,
  onSelectNode,
  onMoveEntityTo,
  onPlaceItemAt,
  onOpenPetitioner,
  onOpenSettler,
  onOpenCaravan,
  onOpenWar,
}: IsometricEstateProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [banner, setBanner] = useState<FloatingBanner | null>(null);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);

  const stateRef = useRef(state);
  const nowRef = useRef(now);
  const selBuildingRef = useRef(selectedBuildingId);
  const selPlotRef = useRef(selectedPlotId);
  const selHusbandryRef = useRef(selectedHusbandryId);
  const selNodeRef = useRef(selectedNodeId);
  const movingRef = useRef(movingEntity);
  const placingItemRef = useRef(placingItem);
  const dayPhaseRef = useRef(dayPhase);
  const callbacksRef = useRef({
    onSelectBuilding,
    onSelectPlot,
    onSelectHusbandry,
    onSelectNode,
    onMoveEntityTo,
    onPlaceItemAt,
    onOpenPetitioner,
    onOpenSettler,
    onOpenCaravan,
    onOpenWar,
  });
  const processedFxIds = useRef<Set<number>>(new Set());

  stateRef.current = state;
  nowRef.current = now;
  selBuildingRef.current = selectedBuildingId;
  selPlotRef.current = selectedPlotId;
  selHusbandryRef.current = selectedHusbandryId;
  selNodeRef.current = selectedNodeId;
  movingRef.current = movingEntity;
  placingItemRef.current = placingItem;
  dayPhaseRef.current = dayPhase;
  callbacksRef.current = {
    onSelectBuilding,
    onSelectPlot,
    onSelectHusbandry,
    onSelectNode,
    onMoveEntityTo,
    onPlaceItemAt,
    onOpenPetitioner,
    onOpenSettler,
    onOpenCaravan,
    onOpenWar,
  };

  const sceneTriggerRef = useRef<(() => void) | null>(null);
  const effectTriggerRef = useRef<((fx: MapEffectEvent) => void) | null>(null);
  const pauseTriggerRef = useRef<((isPaused: boolean) => void) | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const battleModeRef = useRef(battleMode);
  battleModeRef.current = battleMode;
  const ruinsModeRef = useRef(ruinsMode);
  ruinsModeRef.current = ruinsMode;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let destroyed = false;
    let initialized = false;
    let cleanupListeners: (() => void) | null = null;
    const app = new Application();
    const textures: Record<string, Texture> = {};
    const particles: Particle[] = [];
    const villagers: SmartVillager[] = [];
    const floatingPins: { c: Container; baseY: number; phase: number }[] = [];
    const battleSoldiers: {
      c: Container;
      baseX: number;
      baseY: number;
      phase: number;
      team: 'ally' | 'enemy';
      role: 'melee' | 'archer' | 'cavalry' | 'siege';
      lungeDir: number;
      spark: Graphics;
    }[] = [];
    const battleArrows: {
      g: Graphics;
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      progress: number;
      speed: number;
    }[] = [];
    let petitionerWalk: {
      id: string;
      gx: number;
      gy: number;
      targetGx: number;
      targetGy: number;
      container: Container | null;
      legL: Graphics | null;
      legR: Graphics | null;
      scrollBadge: Graphics | null;
    } | null = null;
    let settlerWalk: {
      id: string;
      gx: number;
      gy: number;
      targetGx: number;
      targetGy: number;
      container: Container | null;
    } | null = null;

    const worldContainer = new Container();
    const mapLayer = new Container();
    const placementLayer = new Container();
    const entityLayer = new Container();
    entityLayer.sortableChildren = true;
    const synergyLayer = new Container(); // Modernized curved glowing synergy arcs ABOVE ground
    const selectionLayer = new Container(); // Unclipped selection brackets ABOVE entities
    const dragGhostLayer = new Container();
    const fxLayer = new Container();
    const weatherLayer = new Container();
    const atmosphereOverlay = new Graphics();

    worldContainer.addChild(
      mapLayer,
      placementLayer,
      entityLayer,
      synergyLayer,
      selectionLayer,
      dragGhostLayer,
      fxLayer,
    );

    const mapCenterWorld = gridToIso(MAP_CENTER_GRID, MAP_CENTER_GRID);
    const mapBoundsWorld = {
      left: mapCenterWorld.x - MAP_W / 2,
      right: mapCenterWorld.x + MAP_W / 2,
      top: mapCenterWorld.y + 10 - MAP_H / 2,
      bottom: mapCenterWorld.y + 10 + MAP_H / 2,
    };

    // Camera state
    let zoom = 0.88;
    let panX = 0;
    let panY = 0;
    let isPanning = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let panStartX = 0;
    let panStartY = 0;

    // Move-Mode Drag-and-Drop State (ONLY active when user clicked Move!)
    let isDraggingMoveTarget = false;
    let dragHoverTile: GridPoint | null = null;
    let moveOriginTile: GridPoint | null = null;

    function clampCamera() {
      const sw = app.screen.width;
      const sh = app.screen.height;
      const minZoom = Math.max(sw / MAP_W, sh / MAP_H, 0.42);
      zoom = Math.max(minZoom, Math.min(1.65, zoom));

      const maxPanX = -mapBoundsWorld.left * zoom;
      const minPanX = sw - mapBoundsWorld.right * zoom;
      const maxPanY = -mapBoundsWorld.top * zoom;
      const minPanY = sh - mapBoundsWorld.bottom * zoom;

      panX = Math.max(minPanX, Math.min(maxPanX, panX));
      panY = Math.max(minPanY, Math.min(maxPanY, panY));

      worldContainer.scale.set(zoom);
      worldContainer.position.set(panX, panY);
      updateSelectedBannerPosition();
    }

    function centerCamera() {
      const center = gridToIso(MAP_CENTER_GRID, MAP_CENTER_GRID + 0.4);
      zoom = 0.88;
      panX = app.screen.width / 2 - center.x * zoom;
      panY = app.screen.height / 2 - center.y * zoom + 20;
      clampCamera();
    }

    function worldToScreen(wx: number, wy: number) {
      return { x: wx * zoom + panX, y: wy * zoom + panY };
    }

    function screenToWorld(sx: number, sy: number) {
      return { x: (sx - panX) / zoom, y: (sy - panY) / zoom };
    }

    function updateSelectedBannerPosition() {
      const st = stateRef.current;
      if (movingRef.current) {
        setBanner(null);
        return;
      }
      const selB = st.buildings.find((b) => b.id === selBuildingRef.current);
      if (!selB) {
        setBanner(null);
        return;
      }
      const iso = gridToIso(selB.gridX, selB.gridY);
      const scr = worldToScreen(iso.x, iso.y - 122);
      const adj = getAdjacencyBonusMultiplier(st, selB);
      const sub = selB.construction
        ? `Building Lv.${selB.construction.targetLevel}`
        : adj.multiplier > 1
          ? `Lv.${selB.level} • +${Math.round((adj.multiplier - 1) * 100)}%`
          : `Lv.${selB.level}`;
      setBanner({ text: BUILDINGS[selB.type].name, sub, x: scr.x, y: scr.y });
    }

    function drawDiamond(g: Graphics, cx: number, cy: number, w: number, h: number) {
      g.poly([cx, cy - h / 2, cx + w / 2, cy, cx, cy + h / 2, cx - w / 2, cy]);
    }

    /**
     * Soft multi-layered directional sun-cast ground shadow (ZERO art quota!).
     * Anchors every building, plot, pen, tree, rock, bush, and wagon directly into the terrain!
     */
    function createIsoGroundShadow(
      rx: number,
      ry: number,
      ox = 8,
      oy = 7,
      strength = 1,
    ): Graphics {
      const sh = new Graphics();
      const layers: Array<[number, number, number]> = [
        [1.24, 0.065 * strength, 1.35],
        [1.08, 0.095 * strength, 1.1],
        [0.92, 0.13 * strength, 0.75],
        [0.74, 0.16 * strength, 0.35],
      ];
      for (const [scale, alpha, shift] of layers) {
        sh.ellipse(ox * shift, oy * shift, rx * scale, ry * scale).fill({
          color: 0x0e0a06,
          alpha,
        });
      }
      return sh;
    }

    /** Modernized curved glowing golden-emerald bezier synergy arc with flowing energy dots! */
    function drawModernSynergyArc(
      g: Graphics,
      from: { x: number; y: number },
      to: { x: number; y: number },
      elapsed: number,
    ) {
      const midX = (from.x + to.x) / 2;
      const midY = (from.y + to.y) / 2 - 42;

      // Soft ambient glow curve
      g.moveTo(from.x, from.y - 12).quadraticCurveTo(midX, midY, to.x, to.y - 12);
      g.stroke({ color: 0xf4cf6e, width: 6, alpha: 0.16 });

      // Crisp golden-emerald core curve
      g.moveTo(from.x, from.y - 12).quadraticCurveTo(midX, midY, to.x, to.y - 12);
      g.stroke({ color: 0xbef294, width: 2, alpha: 0.72 });

      // Animated flowing golden motes along the bezier spline
      for (let i = 0; i < 4; i++) {
        const t = (elapsed * 0.42 + i * 0.25) % 1;
        const inv = 1 - t;
        const px = inv * inv * from.x + 2 * inv * t * midX + t * t * to.x;
        const py = inv * inv * (from.y - 12) + 2 * inv * t * midY + t * t * (to.y - 12);
        g.circle(px, py, 3.2).fill({ color: 0xfff0a6, alpha: 0.92 });
      }
    }

    function drawSelectionBrackets(g: Graphics, cx: number, cy: number, w: number, h: number, pulse: number) {
      const hw = (w / 2) * (1 + pulse * 0.025);
      const hh = (h / 2) * (1 + pulse * 0.025);
      const cornerLen = 0.28;
      const pts = [
        { x: cx, y: cy - hh },
        { x: cx + hw, y: cy },
        { x: cx, y: cy + hh },
        { x: cx - hw, y: cy },
      ];
      g.poly([pts[0].x, pts[0].y, pts[1].x, pts[1].y, pts[2].x, pts[2].y, pts[3].x, pts[3].y]);
      g.stroke({ color: 0xffd770, width: 1.8, alpha: 0.45 });

      for (let i = 0; i < 4; i++) {
        const cur = pts[i];
        const prev = pts[(i + 3) % 4];
        const next = pts[(i + 1) % 4];
        g.moveTo(cur.x + (prev.x - cur.x) * cornerLen, cur.y + (prev.y - cur.y) * cornerLen)
          .lineTo(cur.x, cur.y)
          .lineTo(cur.x + (next.x - cur.x) * cornerLen, cur.y + (next.y - cur.y) * cornerLen);
        g.stroke({ color: 0xffe694, width: 3.5, alpha: 0.96 });
      }
    }

    function getKeepLevel(st: RealmState): number {
      return st.buildings.find((b) => b.type === 'keep')?.level ?? 1;
    }

    /** Deterministically picks the Caravan Wagon's open road tile so BOTH renderer and pathfinding block it! */
    function getCaravanTile(
      st: RealmState,
      baseBlocked: Set<string>,
      bounds: { unlockedMin: number; unlockedMax: number },
    ): GridPoint | null {
      if (!st.activeCaravan) return null;
      const roadCandidates: Array<[number, number]> = [
        [14, 14], [15, 14], [14, 15], [15, 15], [13, 15], [15, 13], [16, 14], [14, 16], [16, 16],
      ];
      let chosen = roadCandidates.find(([rx, ry]) => !baseBlocked.has(`${rx},${ry}`));
      if (!chosen) {
        outer: for (let gy = bounds.unlockedMax; gy >= bounds.unlockedMin; gy--) {
          for (let gx = bounds.unlockedMax; gx >= bounds.unlockedMin; gx--) {
            if (!baseBlocked.has(`${gx},${gy}`)) {
              chosen = [gx, gy];
              break outer;
            }
          }
        }
      }
      return chosen ? { x: chosen[0], y: chosen[1] } : { x: 16, y: 16 };
    }

    function buildBlockedWithVisitors(
      st: RealmState,
      bounds: { unlockedMin: number; unlockedMax: number },
    ): { blocked: Set<string>; caravanTile: GridPoint | null } {
      const blocked = buildBlockedSet(
        st.buildings,
        st.plots,
        st.naturalNodes ?? [],
        st.husbandry ?? [],
      );
      const caravanTile = getCaravanTile(st, blocked, bounds);
      if (caravanTile) {
        blocked.add(`${caravanTile.x},${caravanTile.y}`);
      }
      return { blocked, caravanTile };
    }

    /** Smart Profession AI: assigns real harvesting/gathering destinations including Orchards & Pens! */
    function assignProfessionTask(v: SmartVillager, st: RealmState) {
      const bounds = getMapBoundsForKeepLevel(getKeepLevel(st));
      const nodes = st.naturalNodes ?? [];
      const husb = st.husbandry ?? [];
      const { blocked } = buildBlockedWithVisitors(st, bounds);
      const start: GridPoint = { x: Math.round(v.gx), y: Math.round(v.gy) };

      if (v.taskPhase === 'to_dropoff') {
        const dropType =
          v.rig.profession === 'miner' || v.rig.profession === 'smith'
            ? 'forge'
            : v.rig.profession === 'farmer'
              ? 'farmhouse'
              : 'keep';
        const home = st.buildings.find((b) => b.type === dropType) ?? st.buildings[0];
        const door = home ? getApproachTile(home, blocked, bounds) : null;
        if (door) {
          const path = findWalkablePath(start, door, blocked, bounds);
          if (path.length > 1) {
            v.path = path;
            v.pathIdx = 1;
            v.workTarget = { x: home.gridX, y: home.gridY };
            v.workTargetKind = 'building';
            return;
          }
        }
        v.taskPhase = 'to_work';
      }

      const targets: {
        gridX: number;
        gridY: number;
        kind: 'building' | 'node' | 'plot' | 'husbandry';
      }[] = [];
      if (v.rig.profession === 'woodcutter') {
        targets.push(...nodes.filter((n) => n.kind === 'tree').map((n) => ({ ...n, kind: 'node' as const })));
      } else if (v.rig.profession === 'miner') {
        targets.push(...nodes.filter((n) => n.kind === 'rock').map((n) => ({ ...n, kind: 'node' as const })));
      } else if (v.rig.profession === 'farmer') {
        targets.push(
          ...st.plots.map((p) => ({ ...p, kind: 'plot' as const })),
          ...husb.map((h) => ({ ...h, kind: 'husbandry' as const })),
          ...nodes.filter((n) => n.kind === 'berry_bush').map((n) => ({ ...n, kind: 'node' as const })),
        );
      } else {
        targets.push(
          ...st.buildings
            .filter((b) => b.type === 'forge' || b.type === 'keep')
            .map((b) => ({ ...b, kind: 'building' as const })),
        );
      }

      const shuffled = targets.sort(() => Math.random() - 0.5);
      for (const t of shuffled) {
        const approach = getApproachTile(t, blocked, bounds);
        if (approach && (approach.x !== start.x || approach.y !== start.y)) {
          const path = findWalkablePath(start, approach, blocked, bounds);
          if (path.length > 1) {
            v.path = path;
            v.pathIdx = 1;
            v.taskPhase = 'to_work';
            v.workTarget = { x: t.gridX, y: t.gridY };
            v.workTargetKind = t.kind;
            return;
          }
        }
      }

      v.taskPhase = 'idle';
      v.workTargetKind = null;
      v.stateTimer = 2.0;
    }

    function computeDesiredProfessions(st: RealmState): VillagerProfession[] {
      const list: VillagerProfession[] = [];
      const woodW =
        (st.buildings.find((b) => b.type === 'keep')?.assignedWorkers ?? 0) +
        st.buildings
          .filter((b) => b.type === 'lumber_camp')
          .reduce((s, b) => s + b.assignedWorkers, 0);
      const mineW =
        st.buildings
          .filter((b) => b.type === 'forge' || b.type === 'quarry')
          .reduce((s, b) => s + b.assignedWorkers, 0);
      const farmW = st.buildings
        .filter((b) => b.type === 'farmhouse' || b.type === 'windmill' || b.type === 'granary')
        .reduce((s, b) => s + b.assignedWorkers, 0);

      for (let i = 0; i < Math.min(4, Math.ceil(woodW / 2)); i++) list.push('woodcutter');
      for (let i = 0; i < Math.min(4, Math.ceil(mineW / 2)); i++) list.push(i === 0 ? 'smith' : 'miner');
      for (let i = 0; i < Math.min(4, Math.ceil(farmW / 2)); i++) list.push('farmer');
      return list.slice(0, 12);
    }

    /** Diff-based villager sync: only adds or removes changed roles — never teleports existing workers! */
    function syncVillagersToWorkers(st: RealmState) {
      const desired = computeDesiredProfessions(st);
      const desiredCounts: Record<VillagerProfession, number> = {
        woodcutter: 0,
        miner: 0,
        farmer: 0,
        smith: 0,
      };
      for (const p of desired) desiredCounts[p]++;

      const currentCounts: Record<VillagerProfession, number> = {
        woodcutter: 0,
        miner: 0,
        farmer: 0,
        smith: 0,
      };
      for (const v of villagers) currentCounts[v.rig.profession]++;

      // Remove excess villagers of any profession
      for (const prof of ['woodcutter', 'miner', 'farmer', 'smith'] as VillagerProfession[]) {
        while (currentCounts[prof] > desiredCounts[prof]) {
          const idx = villagers.findIndex((v) => v.rig.profession === prof);
          if (idx === -1) break;
          const [removed] = villagers.splice(idx, 1);
          entityLayer.removeChild(removed.rig.root);
          removed.rig.root.destroy({ children: true });
          currentCounts[prof]--;
        }
      }

      // Spawn only newly needed villagers
      const bounds = getMapBoundsForKeepLevel(getKeepLevel(st));
      const { blocked } = buildBlockedWithVisitors(st, bounds);
      const spawns: GridPoint[] = [];
      for (const b of st.buildings) {
        const door = getApproachTile(b, blocked, bounds);
        if (door) spawns.push(door);
      }
      if (spawns.length === 0) spawns.push({ x: 11, y: 12 });

      const walkFrames =
        textures.villager_walk_1 && textures.villager_walk_2
          ? [textures.villager_walk_1, textures.villager_walk_2]
          : [];
      const profToolTex: Record<VillagerProfession, Texture | undefined> = {
        woodcutter: textures.tool_axe,
        miner: textures.tool_pickaxe,
        farmer: textures.tool_hoe,
        smith: textures.tool_hammer,
      };
      for (const prof of ['woodcutter', 'miner', 'farmer', 'smith'] as VillagerProfession[]) {
        while (currentCounts[prof] < desiredCounts[prof]) {
          const rig = createArticulatedVillager(prof, walkFrames, profToolTex[prof]);
          const spawn = spawns[villagers.length % spawns.length];
          const rawIso = gridToIso(spawn.x, spawn.y);
          const iso = pushOutsideBuildings(rawIso.x, rawIso.y, st.buildings);
          rig.root.position.set(iso.x, iso.y);
          rig.root.zIndex = (spawn.x + spawn.y) * 10 + 3.5;
          entityLayer.addChild(rig.root);

          const agent: SmartVillager = {
            rig,
            gx: spawn.x,
            gy: spawn.y,
            path: [],
            pathIdx: 0,
            speed: 0.62 + Math.random() * 0.22,
            taskPhase: 'to_work',
            workTarget: null,
            workTargetKind: null,
            stateTimer: 0.3 + Math.random() * 1.0,
            facingDir: 1,
            phaseOffset: Math.random() * Math.PI * 2,
            workFxTimer: 0,
          };
          assignProfessionTask(agent, st);
          villagers.push(agent);
          currentCounts[prof]++;
        }
      }
    }

    function spawnWorldEffect(fx: MapEffectEvent) {
      const iso = gridToIso(fx.gridX, fx.gridY);
      const count = fx.kind === 'level_up' ? 28 : fx.kind === 'stoke' ? 22 : 16;
      const palette =
        fx.kind === 'harvest'
          ? [0xffe066, 0xa8e870, 0xfff3b0]
          : fx.kind === 'stoke' || fx.kind === 'speedup'
            ? [0xff9a3c, 0xffd166, 0xff6b2b]
            : [0xffe57f, 0xffffff, 0x9ef28d];

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const spd = 45 + Math.random() * 85;
        const g = new Graphics();
        g.circle(0, 0, 2.8 + Math.random() * 2.5).fill({
          color: palette[i % palette.length],
          alpha: 0.95,
        });
        g.position.set(iso.x, iso.y - 26);
        fxLayer.addChild(g);
        particles.push({
          g,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd * 0.6 - 55,
          gravity: 130,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.35,
          kind: 'burst',
        });
      }

      if (fx.kind === 'level_up' || fx.kind === 'stoke' || fx.kind === 'speedup') {
        const ring = new Graphics();
        drawDiamond(ring, 0, 0, TILE_W * 0.9, TILE_H * 0.9);
        ring.stroke({
          color: fx.kind === 'stoke' ? 0xff9238 : 0xffe27a,
          width: 4,
          alpha: 0.95,
        });
        ring.position.set(iso.x, iso.y);
        fxLayer.addChild(ring);
        particles.push({
          g: ring,
          vx: 0,
          vy: 0,
          gravity: 0,
          life: 0,
          maxLife: 0.7,
          kind: 'ring',
        });
      }

      if (fx.label) {
        const scr = worldToScreen(iso.x, iso.y - 54);
        const popId = fx.id;
        setPopups((prev) => [...prev, { id: popId, text: fx.label!, x: scr.x, y: scr.y, kind: fx.kind }]);
        window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.id !== popId));
        }, 1250);
      }
    }

    let mapSprite: Sprite | null = null;
    let selectionGraphic: Graphics | null = null;
    let synergyGraphic: Graphics | null = null;
    const husbandryCritters: { g: Graphics; baseX: number; baseY: number; phase: number; kind: string }[] = [];

    function rebuildPlacementAndDragGhost() {
      const st = stateRef.current;
      const bounds = getMapBoundsForKeepLevel(getKeepLevel(st));
      const mv = movingRef.current;
      const plItem = placingItemRef.current;
      const blocked = buildBlockedSet(
        st.buildings,
        st.plots,
        st.naturalNodes ?? [],
        st.husbandry ?? [],
        mv?.id,
      );

      placementLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      dragGhostLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

      const topC = gridToIso(bounds.unlockedMin - 0.5, bounds.unlockedMin - 0.5);
      const rightC = gridToIso(bounds.unlockedMax + 0.5, bounds.unlockedMin - 0.5);
      const bottomC = gridToIso(bounds.unlockedMax + 0.5, bounds.unlockedMax + 0.5);
      const leftC = gridToIso(bounds.unlockedMin - 0.5, bounds.unlockedMax + 0.5);

      const frontier = new Graphics();
      frontier
        .poly([topC.x, topC.y, rightC.x, rightC.y, bottomC.x, bottomC.y, leftC.x, leftC.y])
        .stroke({ color: 0xe6c47a, width: 2, alpha: mv || plItem ? 0.65 : 0.2 });
      placementLayer.addChild(frontier);

      if (!mv && !plItem) return;

      for (let gx = bounds.unlockedMin; gx <= bounds.unlockedMax; gx++) {
        for (let gy = bounds.unlockedMin; gy <= bounds.unlockedMax; gy++) {
          const occupied = blocked.has(`${gx},${gy}`);
          const isHover = dragHoverTile && dragHoverTile.x === gx && dragHoverTile.y === gy;
          const { x, y } = gridToIso(gx, gy);
          const tile = new Graphics();
          drawDiamond(tile, x, y, TILE_W * 0.94, TILE_H * 0.94);
          tile.fill({
            color: occupied ? 0xc03b2b : isHover ? 0xffe066 : 0x7bc96f,
            alpha: isHover ? 0.36 : occupied ? 0.18 : 0.14,
          });
          tile.stroke({
            color: occupied ? 0xe05d4e : isHover ? 0xfff0a0 : 0xf4d37e,
            alpha: isHover ? 0.95 : 0.48,
            width: isHover ? 2.5 : 1.1,
          });
          if (!occupied) {
            tile.eventMode = 'static';
            tile.cursor = 'crosshair';
            tile.on('pointerover', () => {
              if (plItem && (!dragHoverTile || dragHoverTile.x !== gx || dragHoverTile.y !== gy)) {
                dragHoverTile = { x: gx, y: gy };
                rebuildPlacementAndDragGhost();
              }
            });
            tile.on('pointertap', (e) => {
              e.stopPropagation();
              if (dragMoved || isDraggingMoveTarget) return;
              if (plItem) {
                callbacksRef.current.onPlaceItemAt(plItem, gx, gy);
              } else if (mv) {
                callbacksRef.current.onMoveEntityTo(mv, gx, gy);
              }
            });
          }
          placementLayer.addChild(tile);
        }
      }

      // Live Hover Ghost Preview for Placement Mode OR Move-Mode Dragging!
      if (dragHoverTile && (plItem || (isDraggingMoveTarget && mv))) {
        const canDrop =
          isInsideUnlocked(dragHoverTile.x, dragHoverTile.y, bounds) &&
          !blocked.has(`${dragHoverTile.x},${dragHoverTile.y}`);
        const { x, y } = gridToIso(dragHoverTile.x, dragHoverTile.y);
        let ghostTex: Texture | undefined;
        let anchorY = 0.65;
        let targetW = TILE_W * 1.25;

        if (plItem) {
          if (plItem.kind === 'building') {
            ghostTex = textures[BUILDINGS[plItem.buildingType].spriteKey];
            anchorY = 0.72;
            targetW = TILE_W * 1.48;
          } else {
            ghostTex = textures.plot_empty;
            anchorY = 0.56;
            targetW = TILE_W * 1.15;
          }
        } else if (mv) {
          if (mv.kind === 'building') {
            const b = st.buildings.find((item) => item.id === mv.id);
            if (b) {
              ghostTex = textures[getBuildingTextureKey(b, getCurrentSeason(st, nowRef.current).season)];
              anchorY = 0.72;
              targetW = (b.type === 'keep' ? TILE_W * 1.66 : TILE_W * 1.5) * (1 + (b.level - 1) * 0.05);
            }
          } else if (mv.kind === 'plot') {
            const p = st.plots.find((item) => item.id === mv.id);
            if (p) {
              ghostTex = textures[getCropPlotVisual(p, nowRef.current).texKey] ?? textures.plot_empty;
              anchorY = 0.56;
              targetW = TILE_W * 1.15;
            }
          } else {
            ghostTex = textures.plot_empty;
            anchorY = 0.56;
            targetW = TILE_W * 1.12;
          }
        }

        if (ghostTex) {
          const ghost = new Sprite(ghostTex);
          ghost.anchor.set(0.5, anchorY);
          ghost.scale.set(targetW / ghostTex.width);
          ghost.position.set(x, y - 10);
          ghost.alpha = 0.78;
          ghost.tint = canDrop ? 0xdfffe0 : 0xff9e96;
          dragGhostLayer.addChild(ghost);
        }
      }
    }

    function renderNaturalNode(n: NaturalNode, season: Season) {
      const { x, y } = gridToIso(n.gridX, n.gridY);
      const c = new Container();
      c.position.set(x, y);
      c.zIndex = (n.gridX + n.gridY) * 10 + 2;

      // Grounded directional shadow beneath every Tree, Rock, and Berry Bush
      const shadowRx = n.kind === 'tree' ? 34 : n.kind === 'rock' ? 28 : 24;
      const shadowRy = n.kind === 'tree' ? 16 : n.kind === 'rock' ? 13 : 11;
      c.addChild(createIsoGroundShadow(shadowRx, shadowRy, 7, 5, 0.92));

      const baseKey = n.kind === 'tree' ? 'tree' : n.kind === 'rock' ? 'rock' : 'berry_bush';
      const seasonalKey =
        season === 'winter'
          ? `${baseKey}_winter`
          : season === 'autumn' && n.kind !== 'rock'
            ? `${baseKey}_autumn`
            : season === 'spring' && n.kind !== 'rock'
              ? `${baseKey}_spring`
              : baseKey;
      const nodeTex = textures[seasonalKey] ?? textures[baseKey];
      if (nodeTex) {
        const sp = new Sprite(nodeTex);
        sp.anchor.set(0.5, 0.78);
        const targetW = n.kind === 'tree' ? 98 : n.kind === 'rock' ? 76 : 64;
        sp.scale.set((targetW / nodeTex.width) * (n.variant === 1 ? 0.92 : 1.04));
        if (n.variant === 1) sp.scale.x *= -1;
        c.addChild(sp);
      } else {
        const g = new Graphics();
        g.circle(0, -14, 14).fill({ color: 0x3f7539 });
        c.addChild(g);
      }
      // Tight custom Polygon hitArea on natural nodes (Law 4)
      c.hitArea = new Polygon([0, -56, 26, -24, 24, 8, 0, 14, -24, 8, -26, -24]);
      const onCooldown = Boolean(n.lastGatheredAt && nowRef.current - n.lastGatheredAt < 180_000);
      c.alpha = onCooldown ? 0.62 : 1;
      c.eventMode =
        battleModeRef.current || ruinsModeRef.current || movingRef.current || placingItemRef.current
          ? 'none'
          : 'static';
      c.cursor = battleModeRef.current || ruinsModeRef.current ? 'default' : 'pointer';
      c.on('pointertap', (e) => {
        e.stopPropagation();
        if (dragMoved || movingRef.current || placingItemRef.current) return;
        callbacksRef.current.onSelectBuilding(null);
        callbacksRef.current.onSelectPlot(null);
        callbacksRef.current.onSelectHusbandry(null);
        callbacksRef.current.onSelectNode(n);
      });
      entityLayer.addChild(c);
    }

    /** Physical, Animated Livestock Pens & Perennial Orchards on the Map (Laws 1, 5 & 9) */
    /** Unified animated speech/callout pin with downward pointer triangle connecting directly to the object! */
    function createCalloutPin(
      rimColor: number,
      iconTex: Texture | undefined,
      yOffset: number,
      phaseSeed: number,
      badgeKind: 'none' | 'scroll' | 'settler' | 'raid' = 'none',
    ): Container {
      const pin = new Container();
      pin.position.set(0, yOffset);
      const bg = new Graphics();
      bg.poly([-6, 12, 6, 12, 0, 22]).fill({ color: rimColor });
      bg.circle(0, 0, 17).fill({ color: 0x1d120a, alpha: 0.94 }).stroke({ color: rimColor, width: 2.4 });
      pin.addChild(bg);
      const resolvedTex =
        badgeKind === 'scroll'
          ? textures.pin_scroll
          : badgeKind === 'settler'
            ? textures.pin_settler
            : badgeKind === 'raid'
              ? textures.pin_raid
              : iconTex;
      if (resolvedTex) {
        const sp = new Sprite(resolvedTex);
        sp.anchor.set(0.5);
        sp.width = 23;
        sp.height = 23;
        pin.addChild(sp);
      }
      floatingPins.push({ c: pin, baseY: yOffset, phase: phaseSeed });
      return pin;
    }

    function renderHusbandryUnit(unit: HusbandryUnit, season: Season) {
      const def = HUSBANDRY[unit.defId];
      if (!def) return;
      const { x, y } = gridToIso(unit.gridX, unit.gridY);
      const c = new Container();
      c.position.set(x, y);
      c.zIndex = (unit.gridX + unit.gridY) * 10 + 1;
      c.hitArea = new Polygon([
        0, -TILE_H * 0.65,
        TILE_W * 0.52, 0,
        0, TILE_H * 0.52,
        -TILE_W * 0.52, 0,
      ]);

      // Grounded directional shadow beneath every Orchard & Livestock Pen
      c.addChild(createIsoGroundShadow(TILE_W * 0.44, TILE_H * 0.42, 7, 6, 0.85));

      // Law 9: Under-construction pens & orchards show real wooden scaffolding!
      if (unit.construction && textures.scaffolding) {
        const scaf = new Sprite(textures.scaffolding);
        scaf.anchor.set(0.5, 0.72);
        scaf.scale.set((TILE_W * 1.2) / textures.scaffolding.width);
        c.addChild(scaf);
      } else {
        // Hand-painted isometric Pen / Orchard sprite (+ Summer-base Winter snow overlay!)
        const hBaseKey =
          unit.defId === 'chicken_coop'
            ? 'coop'
            : unit.defId === 'apiary'
              ? 'apiary'
              : unit.defId === 'sheep_pasture'
                ? 'pasture'
                : unit.defId === 'vineyard'
                  ? 'vineyard'
                  : 'orchard';
        const hTexKey = season === 'winter' ? `${hBaseKey}_winter` : hBaseKey;
        const hTex = textures[hTexKey] ?? textures[hBaseKey];
        if (hTex) {
          const sp = new Sprite(hTex);
          sp.anchor.set(0.5, 0.68);
          sp.scale.set((TILE_W * 1.26) / hTex.width);
          sp.tint =
            season === 'winter' && !textures[hTexKey]
              ? 0xd9e8f5
              : season === 'autumn'
                ? 0xf5dfb8
                : 0xffffff;
          c.addChild(sp);
        }

        // Subtle animated glowing bee specks around Apiary (coop & pasture already have hand-painted animals!)
        if (unit.defId === 'apiary') {
          for (let i = 0; i < 4; i++) {
            const bee = new Graphics();
            bee.circle(0, 0, 2).fill({ color: 0xffdf5c });
            c.addChild(bee);
            husbandryCritters.push({ g: bee, baseX: 0, baseY: -18, phase: i * 1.5, kind: 'bee' });
          }
        }

        const ready = (nowRef.current - unit.lastCollectedAt) / 1000 >= def.cycleSeconds;
        if (!battleModeRef.current && !ruinsModeRef.current && ready && textures.icon_food) {
          const iconTex =
            def.yieldResource === 'gold'
              ? textures.icon_gold ?? textures.icon_food
              : def.yieldResource === 'herbs'
                ? textures.icon_herbs ?? textures.icon_food
                : textures.icon_food;
          c.addChild(createCalloutPin(0xf4cf6e, iconTex, -56, unit.gridX + unit.gridY));
        }
      }

      const isMovingThis = movingRef.current?.kind === 'husbandry' && movingRef.current.id === unit.id;
      c.alpha = isMovingThis && isDraggingMoveTarget ? 0.3 : 1;
      c.eventMode =
        battleModeRef.current || ruinsModeRef.current || (movingRef.current && !isMovingThis) || placingItemRef.current
          ? 'none'
          : 'static';
      c.cursor = battleModeRef.current || ruinsModeRef.current ? 'default' : isMovingThis ? 'grab' : 'pointer';
      c.on('pointerdown', (e) => {
        if (isMovingThis) {
          e.stopPropagation();
          isDraggingMoveTarget = true;
          moveOriginTile = { x: unit.gridX, y: unit.gridY };
          dragHoverTile = { x: unit.gridX, y: unit.gridY };
          rebuildScene();
        }
      });
      c.on('pointertap', (e) => {
        e.stopPropagation();
        if (dragMoved || movingRef.current || placingItemRef.current) return;
        callbacksRef.current.onSelectBuilding(null);
        callbacksRef.current.onSelectPlot(null);
        callbacksRef.current.onSelectNode(null);
        callbacksRef.current.onSelectHusbandry(unit.id);
      });

      entityLayer.addChild(c);
    }

    function rebuildScene() {
      if (destroyed) return;
      const st = stateRef.current;
      const { season } = getCurrentSeason(st, nowRef.current);
      const bounds = getMapBoundsForKeepLevel(getKeepLevel(st));
      const nodes = st.naturalNodes ?? [];
      const husb = st.husbandry ?? [];
      const { blocked, caravanTile } = buildBlockedWithVisitors(st, bounds);

      const seasonMapTex = textures[`valley_${season}`] ?? textures.valley_spring;
      if (!mapSprite && seasonMapTex) {
        mapSprite = new Sprite(seasonMapTex);
        mapSprite.anchor.set(0.5, 0.5);
        mapSprite.position.set(mapCenterWorld.x, mapCenterWorld.y + 10);
        mapSprite.width = MAP_W;
        mapSprite.height = MAP_H;
        mapSprite.eventMode = 'static';
        mapSprite.on('pointertap', () => {
          if (dragMoved || movingRef.current || placingItemRef.current) return;
          callbacksRef.current.onSelectBuilding(null);
          callbacksRef.current.onSelectPlot(null);
          callbacksRef.current.onSelectHusbandry(null);
          callbacksRef.current.onSelectNode(null);
        });
        mapLayer.addChild(mapSprite);
      } else if (mapSprite && seasonMapTex) {
        mapSprite.texture = seasonMapTex;
      }

      syncVillagersToWorkers(st);
      rebuildPlacementAndDragGhost();

      // Clear entities except live articulated villagers
      husbandryCritters.length = 0;
      floatingPins.length = 0;
      const villagerRoots = new Set(villagers.map((v) => v.rig.root));
      for (const child of [...entityLayer.children]) {
        if (!villagerRoots.has(child as Container)) {
          entityLayer.removeChild(child);
          child.destroy({ children: true });
        }
      }

      // Render Natural Nodes (Trees, Rocks, Berry Bushes)
      for (const n of nodes) {
        renderNaturalNode(n, season);
      }

      // Render Physical Animated Orchards & Livestock Pens!
      for (const u of husb) {
        renderHusbandryUnit(u, season);
      }

      // Render Farm Plots with TIGHT diamond hitArea (so clicking behind objects works 100%!)
      for (const plot of st.plots) {
        const { x, y } = gridToIso(plot.gridX, plot.gridY);
        const container = new Container();
        container.position.set(x, y);
        container.zIndex = (plot.gridX + plot.gridY) * 10 - 2;

        // Exact isometric diamond hit polygon (never blocks things behind it!)
        container.hitArea = new Polygon([
          0, -TILE_H * 0.52,
          TILE_W * 0.52, 0,
          0, TILE_H * 0.52,
          -TILE_W * 0.52, 0,
        ]);

        // Subtle grounded shadow beneath the Farm Plot fence & earth bed
        container.addChild(createIsoGroundShadow(TILE_W * 0.44, TILE_H * 0.42, 5, 5, 0.68));

        const vis = getCropPlotVisual(plot, nowRef.current);
        const tex = textures[vis.texKey] ?? textures.plot_empty;
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0.56);
          const baseScale = (TILE_W * 1.15) / tex.width;
          sp.scale.set(baseScale, baseScale * vis.scaleYMod);
          // Cool frost tint on plots in Winter so they harmonize with the snow!
          sp.tint = season === 'winter' ? 0xd9e8f5 : season === 'autumn' ? 0xf7e4c6 : 0xffffff;
          sp.alpha = movingRef.current?.kind === 'plot' && movingRef.current.id === plot.id && isDraggingMoveTarget ? 0.3 : 1;
          container.addChild(sp);
        }

        // Stage 1 freshly sown seed mounds so newly planted plots look distinct immediately!
        if (vis.sownStage) {
          const seeds = new Graphics();
          for (const [sx, sy] of [[-18, -4], [-6, -9], [8, -5], [-10, 4], [4, 7], [16, 2]]) {
            seeds.ellipse(sx, sy, 4.5, 2.2).fill({ color: 0x3b2614 });
            seeds.circle(sx, sy - 1.5, 1.8).fill({ color: 0x8abf54 });
          }
          container.addChild(seeds);
        }

        // Delicate crop-specific flower blossoms for Chamomile/Saffron without ugly purple tinting
        if (vis.blossomColor !== null) {
          const bl = new Graphics();
          const pts = [[-22, -6], [-8, -12], [10, -8], [20, 2], [-6, 6], [8, 10]];
          for (const [bx, by] of pts) {
            bl.circle(bx, by, 3.2).fill({ color: vis.blossomColor, alpha: 0.92 });
          }
          container.addChild(bl);
        }

        if (!battleModeRef.current && !ruinsModeRef.current && plot.stage === 'ready' && textures.icon_food) {
          container.addChild(createCalloutPin(0x8fe87e, textures.icon_food, -44, plot.gridX * 3 + plot.gridY));
        }

        const isMovingThisPlot = movingRef.current?.kind === 'plot' && movingRef.current.id === plot.id;
        container.eventMode =
          battleModeRef.current || ruinsModeRef.current || (movingRef.current && !isMovingThisPlot) || placingItemRef.current ? 'none' : 'static';
        container.cursor = isMovingThisPlot ? 'grab' : 'pointer';
        container.on('pointerdown', (e) => {
          if (isMovingThisPlot) {
            e.stopPropagation();
            isDraggingMoveTarget = true;
            moveOriginTile = { x: plot.gridX, y: plot.gridY };
            dragHoverTile = { x: plot.gridX, y: plot.gridY };
            rebuildScene();
          }
        });
        container.on('pointertap', (e) => {
          e.stopPropagation();
          if (dragMoved || movingRef.current || placingItemRef.current) return;
          callbacksRef.current.onSelectBuilding(null);
          callbacksRef.current.onSelectHusbandry(null);
          callbacksRef.current.onSelectNode(null);
          callbacksRef.current.onSelectPlot(plot.id);
        });

        entityLayer.addChild(container);
      }

      // Render Buildings with TIGHT silhouette hitArea + seasonal snow/ground tuft blending!
      for (const b of st.buildings) {
        renderBuilding(b, season);
      }

      // Render Physical Petitioner NPC walking slowly up to the Keep courtyard (hidden during war/ruins!)
      if (st.activePetitioner && !battleModeRef.current && !ruinsModeRef.current) {
        const keep = st.buildings.find((b) => b.type === 'keep');
        const kx = keep?.gridX ?? 12;
        const ky = keep?.gridY ?? 12;
        const courtyardCandidates: GridPoint[] = [
          { x: kx + 1, y: ky + 1 },
          { x: kx, y: ky + 2 },
          { x: kx + 2, y: ky },
          { x: kx + 1, y: ky + 2 },
          { x: kx + 2, y: ky + 1 },
        ];
        const standTile =
          courtyardCandidates.find(
            (pt) => isInsideUnlocked(pt.x, pt.y, bounds) && !blocked.has(`${pt.x},${pt.y}`),
          ) ??
          (keep ? getApproachTile(keep, blocked, bounds) : null) ?? { x: kx + 1, y: ky + 1 };
        const targetGx = standTile.x;
        const targetGy = standTile.y;
        const petId = st.activePetitioner.id;
        if (!petitionerWalk || petitionerWalk.id !== petId) {
          petitionerWalk = {
            id: petId,
            gx: targetGx + 3.8,
            gy: targetGy + 3.8,
            targetGx,
            targetGy,
            container: null,
            legL: null,
            legR: null,
            scrollBadge: null,
          };
        } else {
          petitionerWalk.targetGx = targetGx;
          petitionerWalk.targetGy = targetGy;
        }
        const iso = pushOutsideBuildings(
          gridToIso(petitionerWalk.gx, petitionerWalk.gy).x,
          gridToIso(petitionerWalk.gx, petitionerWalk.gy).y,
          st.buildings,
        );
        const pc = new Container();
        pc.position.set(iso.x, iso.y);
        pc.zIndex = (petitionerWalk.gx + petitionerWalk.gy) * 10 + 4.5;
        pc.hitArea = new Polygon([0, -64, 28, -22, 24, 12, 0, 16, -24, 12, -28, -22]);
        const shadow = new Graphics();
        shadow.ellipse(0, 2, 13, 6).fill({ color: 0x0e0a06, alpha: 0.35 });
        pc.addChild(shadow);

        if (textures.npc_petitioner) {
          const psp = new Sprite(textures.npc_petitioner);
          psp.anchor.set(0.5, 0.96);
          const sc = 58 / Math.max(1, textures.npc_petitioner.height);
          psp.scale.set(sc, sc);
          pc.addChild(psp);
          (pc as unknown as { __petSprite?: Sprite }).__petSprite = psp;
        } else if (textures.villager_walk_1 && textures.villager_walk_2) {
          const psp = new Sprite(textures.villager_walk_2);
          psp.anchor.set(0.5, 0.96);
          const sc = 56 / Math.max(1, textures.villager_walk_2.height);
          psp.scale.set(-sc, sc);
          psp.tint = 0xf2d4de;
          pc.addChild(psp);
          (pc as unknown as { __petSprite?: Sprite }).__petSprite = psp;
        }

        const scrollPin = createCalloutPin(0xf4cf6e, undefined, -76, 1.4, 'scroll');
        pc.addChild(scrollPin);
        pc.eventMode = movingRef.current || placingItemRef.current ? 'none' : 'static';
        pc.cursor = 'pointer';
        pc.on('pointertap', (e) => {
          e.stopPropagation();
          if (dragMoved) return;
          callbacksRef.current.onOpenPetitioner();
        });
        petitionerWalk.container = pc;
        petitionerWalk.scrollBadge = null;
        entityLayer.addChild(pc);
      } else {
        petitionerWalk = null;
      }

      // Render Physical Wandering Settler Family walking up the road (respects Keep & building boundaries!)
      if (st.activeSettler) {
        const keep = st.buildings.find((b) => b.type === 'keep');
        const kx = keep?.gridX ?? 12;
        const ky = keep?.gridY ?? 12;
        const settlerCandidates: GridPoint[] = [
          { x: kx - 1, y: ky + 2 },
          { x: kx - 2, y: ky + 1 },
          { x: kx, y: ky + 2 },
          { x: kx + 2, y: ky + 2 },
        ];
        const settlerStand =
          settlerCandidates.find(
            (pt) => isInsideUnlocked(pt.x, pt.y, bounds) && !blocked.has(`${pt.x},${pt.y}`),
          ) ?? { x: kx - 1, y: ky + 2 };
        const targetGx = settlerStand.x;
        const targetGy = settlerStand.y;
        if (!settlerWalk || settlerWalk.id !== st.activeSettler.id) {
          settlerWalk = {
            id: st.activeSettler.id,
            gx: targetGx - 4,
            gy: targetGy + 4,
            targetGx,
            targetGy,
            container: null,
          };
        } else {
          settlerWalk.targetGx = targetGx;
          settlerWalk.targetGy = targetGy;
        }
        const iso = pushOutsideBuildings(
          gridToIso(settlerWalk.gx, settlerWalk.gy).x,
          gridToIso(settlerWalk.gx, settlerWalk.gy).y,
          st.buildings,
        );
        const scCont = new Container();
        scCont.position.set(iso.x, iso.y);
        scCont.zIndex = (settlerWalk.gx + settlerWalk.gy) * 10 + 4.4;
        scCont.hitArea = new Polygon([0, -64, 28, -22, 24, 12, 0, 16, -24, 12, -28, -22]);
        const shadow = new Graphics();
        shadow.ellipse(0, 2, 13, 6).fill({ color: 0x0e0a06, alpha: 0.35 });
        scCont.addChild(shadow);

        if (textures.npc_settler) {
          const ssp = new Sprite(textures.npc_settler);
          ssp.anchor.set(0.5, 0.96);
          const sc = 58 / Math.max(1, textures.npc_settler.height);
          ssp.scale.set(sc, sc);
          scCont.addChild(ssp);
          (scCont as unknown as { __settlerSprite?: Sprite }).__settlerSprite = ssp;
        } else if (textures.villager_walk_1 && textures.villager_walk_2) {
          const ssp = new Sprite(textures.villager_walk_2);
          ssp.anchor.set(0.5, 0.96);
          const sc = 56 / Math.max(1, textures.villager_walk_2.height);
          ssp.scale.set(sc, sc);
          ssp.tint = 0xd2f2d8;
          scCont.addChild(ssp);
          (scCont as unknown as { __settlerSprite?: Sprite }).__settlerSprite = ssp;
        }

        const settlerPin = createCalloutPin(0x6fd17d, undefined, -76, 3.1, 'settler');
        scCont.addChild(settlerPin);
        scCont.eventMode = movingRef.current || placingItemRef.current ? 'none' : 'static';
        scCont.cursor = 'pointer';
        scCont.on('pointertap', (e) => {
          e.stopPropagation();
          if (dragMoved) return;
          callbacksRef.current.onOpenSettler();
        });
        settlerWalk.container = scCont;
        entityLayer.addChild(scCont);
      } else {
        settlerWalk = null;
      }

      // Render Physical Traveling Merchant Caravan Wagon parked on an open valley road tile (Law 12!)
      if (st.activeCaravan && caravanTile) {
        const cx = caravanTile.x;
        const cy = caravanTile.y;
        const iso = gridToIso(cx, cy);
        const cc = new Container();
        cc.position.set(iso.x, iso.y);
        cc.zIndex = (cx + cy) * 10 + 4.5;
        cc.hitArea = new Polygon([0, -58, 46, -16, 42, 16, 0, 24, -42, 16, -46, -16]);
        cc.addChild(createIsoGroundShadow(TILE_W * 0.42, TILE_H * 0.34, 8, 6, 0.9));
        if (textures.caravan_wagon) {
          const wsp = new Sprite(textures.caravan_wagon);
          wsp.anchor.set(0.5, 0.72);
          wsp.scale.set((TILE_W * 1.15) / textures.caravan_wagon.width);
          wsp.tint = season === 'winter' ? 0xdcebf7 : 0xffffff;
          cc.addChild(wsp);
        } else {
          const cg = new Graphics();
          cg.roundRect(-34, -18, 68, 22, 4).fill({ color: 0x6e4522 });
          cc.addChild(cg);
        }
        if (textures.icon_gold) {
          cc.addChild(createCalloutPin(0xf4cf6e, textures.icon_gold, -76, 2.7));
        }
        cc.eventMode = movingRef.current || placingItemRef.current ? 'none' : 'static';
        cc.cursor = 'pointer';
        cc.on('pointertap', (e) => {
          e.stopPropagation();
          if (dragMoved) return;
          callbacksRef.current.onOpenCaravan();
        });
        entityLayer.addChild(cc);
      }

      // Render Realistic Tactical Siege Battle across the city (grounded on unblocked tiles only!)
      battleSoldiers.length = 0;
      battleArrows.length = 0;
      if (battleModeRef.current) {
        const keep = st.buildings.find((b) => b.type === 'keep');
        const kx = keep?.gridX ?? 12;
        const ky = keep?.gridY ?? 12;
        const usedTiles = new Set<string>();
        // Keep troops strictly clear of building footprints (1-tile padding around every building + plots + nodes!)
        const isSafeBattleTile = (cx: number, cy: number): boolean => {
          const key = `${cx},${cy}`;
          if (blocked.has(key) || usedTiles.has(key) || !isInsideUnlocked(cx, cy, bounds)) return false;
          for (const b of st.buildings) {
            if (Math.abs(cx - b.gridX) <= 1 && Math.abs(cy - b.gridY) <= 1) return false;
          }
          for (const p of st.plots) {
            if (cx === p.gridX && cy === p.gridY) return false;
          }
          return true;
        };
        const findOpenTile = (tx: number, ty: number): { x: number; y: number } => {
          const rx = Math.round(tx);
          const ry = Math.round(ty);
          for (let r = 0; r <= 8; r++) {
            for (let dx = -r; dx <= r; dx++) {
              for (let dy = -r; dy <= r; dy++) {
                if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                const cx = rx + dx;
                const cy = ry + dy;
                if (isSafeBattleTile(cx, cy)) {
                  usedTiles.add(`${cx},${cy}`);
                  return { x: cx, y: cy };
                }
              }
            }
          }
          return { x: rx, y: ry };
        };

        const addShadow = (cont: Container, color: number) => {
          const sh = new Graphics();
          sh.ellipse(0, -1, 16, 6).fill({ color: 0x0e0a06, alpha: 0.48 });
          sh.ellipse(0, -1, 18, 7).stroke({ width: 1.5, color, alpha: 0.65 });
          cont.addChild(sh);
        };

        const spawnUnit = (
          gx: number,
          gy: number,
          team: 'ally' | 'enemy',
          role: 'melee' | 'archer' | 'cavalry' | 'siege',
          tex: Texture | undefined,
          facingRight: boolean,
          phase: number,
          spark: Graphics,
          offsetX = 0,
        ) => {
          const iso = gridToIso(gx, gy);
          const cont = new Container();
          const accent = team === 'ally' ? 0x3b82d6 : 0xd64545;
          addShadow(cont, accent);
          if (tex) {
            const sp = new Sprite(tex);
            sp.anchor.set(0.5, 0.94);
            const h = role === 'cavalry' ? 60 : role === 'siege' ? 50 : 52;
            const sc = h / Math.max(1, tex.height);
            sp.scale.set(facingRight ? sc : -sc, sc);
            cont.addChild(sp);
          }
          const flag = new Graphics();
          const fx = facingRight ? -1 : 1;
          flag.rect(fx - 1, -66, 2, 18).fill(0x4a3520);
          flag.poly([fx, -66, fx + (facingRight ? 12 : -12), -61, fx, -56]).fill(accent);
          cont.addChild(flag);
          cont.position.set(iso.x + offsetX, iso.y);
          cont.zIndex = (gx + gy) * 10 + 5.1;
          entityLayer.addChild(cont);
          battleSoldiers.push({
            c: cont,
            baseX: iso.x + offsetX,
            baseY: iso.y,
            phase,
            team,
            role,
            lungeDir: facingRight ? 1 : -1,
            spark,
          });
          return { x: iso.x + offsetX, y: iso.y };
        };

        // 1. Frontline Melee Pairs (Footmen & Pikemen clashing on open courtyard tiles)
        const meleeTargets: Array<[number, number]> = [
          [kx - 1, ky + 3],
          [kx + 1, ky + 3],
          [kx + 3, ky + 1],
          [kx - 3, ky + 1],
          [kx + 2, ky + 2],
        ];
        const allyMeleeTex = [textures.fighter_vanguard, textures.fighter_berserker].filter(Boolean) as Texture[];
        const enemyMeleeTex = [textures.enemy_raider, textures.npc_bandit].filter(Boolean) as Texture[];
        const dummySpark = new Graphics();

        meleeTargets.forEach(([tx, ty], i) => {
          const tile = findOpenTile(tx, ty);
          const iso = gridToIso(tile.x, tile.y);
          const spark = new Graphics();
          spark.position.set(iso.x, iso.y - 26);
          spark.zIndex = (tile.x + tile.y) * 10 + 7;
          entityLayer.addChild(spark);

          spawnUnit(
            tile.x,
            tile.y,
            'ally',
            'melee',
            allyMeleeTex[i % Math.max(1, allyMeleeTex.length)],
            true,
            i * 1.17,
            spark,
            -20,
          );
          spawnUnit(
            tile.x,
            tile.y,
            'enemy',
            'melee',
            enemyMeleeTex[i % Math.max(1, enemyMeleeTex.length)],
            false,
            i * 1.17 + 0.45,
            spark,
            20,
          );
        });

        // 2. Backline Allied Archers (grouped together at safe range, firing arcing arrow volleys — NEVER in melee!)
        const allyArcherPos: Array<{ x: number; y: number }> = [];
        [
          [kx - 3, ky + 4],
          [kx - 2, ky + 5],
          [kx - 4, ky + 3],
        ].forEach(([tx, ty], i) => {
          const tile = findOpenTile(tx, ty);
          allyArcherPos.push(
            spawnUnit(tile.x, tile.y, 'ally', 'archer', textures.fighter_ranger ?? textures.villager_walk_1, true, i * 0.9, dummySpark),
          );
        });

        // 3. Defending Enemy Archers (grouped near Keep entrance / rear wall)
        const enemyArcherPos: Array<{ x: number; y: number }> = [];
        [
          [kx + 3, ky - 1],
          [kx + 2, ky - 2],
          [kx + 4, ky],
        ].forEach(([tx, ty], i) => {
          const tile = findOpenTile(tx, ty);
          enemyArcherPos.push(
            spawnUnit(tile.x, tile.y, 'enemy', 'archer', textures.npc_bandit ?? textures.enemy_raider, false, i * 0.85, dummySpark),
          );
        });

        // 4. Outer Flank Cavalry (sweeping patrols on open perimeter)
        [
          [kx + 4, ky + 4],
          [kx - 4, ky + 5],
        ].forEach(([tx, ty], i) => {
          const tile = findOpenTile(tx, ty);
          spawnUnit(
            tile.x,
            tile.y,
            i === 0 ? 'ally' : 'enemy',
            'cavalry',
            i === 0 ? textures.fighter_berserker ?? textures.fighter_vanguard : textures.enemy_raider ?? textures.npc_bandit,
            i === 0,
            i * 1.9,
            dummySpark,
          );
        });

        // 5. Siege Engineers firing slow heavy bolts toward the Keep
        const keepIso = gridToIso(kx, ky);
        const siegeTile = findOpenTile(kx - 1, ky + 6);
        const siegePos = spawnUnit(siegeTile.x, siegeTile.y, 'ally', 'siege', textures.villager_walk_1, true, 0.2, dummySpark);

        // Arcing arrow volleys originating strictly from the Archer groups!
        allyArcherPos.forEach((ap, i) => {
          const tgt = enemyArcherPos[i % enemyArcherPos.length] ?? { x: keepIso.x + 40, y: keepIso.y + 10 };
          const ag = new Graphics();
          ag.moveTo(-9, 0).lineTo(9, 0).stroke({ width: 2, color: 0xf5cb5c });
          ag.zIndex = 9999;
          entityLayer.addChild(ag);
          battleArrows.push({
            g: ag,
            startX: ap.x + 8,
            startY: ap.y - 34,
            endX: tgt.x,
            endY: tgt.y - 24,
            progress: i * 0.33,
            speed: 0.52 + i * 0.08,
          });
        });
        enemyArcherPos.forEach((ep, i) => {
          const tgt = allyArcherPos[i % allyArcherPos.length] ?? { x: keepIso.x - 40, y: keepIso.y + 20 };
          const ag = new Graphics();
          ag.moveTo(-9, 0).lineTo(9, 0).stroke({ width: 2, color: 0xff8a7a });
          ag.zIndex = 9999;
          entityLayer.addChild(ag);
          battleArrows.push({
            g: ag,
            startX: ep.x - 8,
            startY: ep.y - 34,
            endX: tgt.x,
            endY: tgt.y - 24,
            progress: i * 0.31 + 0.15,
            speed: 0.48 + i * 0.07,
          });
        });
        // Heavy siege shot toward Keep walls
        const sg = new Graphics();
        sg.circle(0, 0, 5).fill(0xff9d4a).stroke({ width: 1.5, color: 0xffe285 });
        sg.zIndex = 9999;
        entityLayer.addChild(sg);
        battleArrows.push({
          g: sg,
          startX: siegePos.x,
          startY: siegePos.y - 28,
          endX: keepIso.x,
          endY: keepIso.y - 52,
          progress: 0.1,
          speed: 0.24,
        });
      }

      // Render Physical Active Bandit Warband outside the Keep Gates during an Approaching or Live Battle!
      const activeWar = (st.pendingRaids ?? []).find((r) => !r.resolved);
      if (activeWar && !battleModeRef.current) {
        const keep = st.buildings.find((b) => b.type === 'keep');
        const wx = (keep?.gridX ?? 12) + 3;
        const wy = (keep?.gridY ?? 12) + 3;
        const iso = gridToIso(wx, wy);
        const wc = new Container();
        wc.position.set(iso.x, iso.y);
        wc.zIndex = (wx + wy) * 10 + 4.8;
        wc.hitArea = new Polygon([0, -72, 42, -20, 36, 18, 0, 24, -36, 18, -42, -20]);
        const banditTex = textures.npc_bandit ?? textures.villager_walk_1;
        if (banditTex) {
          for (const [ox, oy] of [
            [-16, 0],
            [16, 5],
            [0, -9],
          ] as [number, number][]) {
            const rsp = new Sprite(banditTex);
            rsp.anchor.set(0.5, 0.96);
            const sc = 56 / Math.max(1, banditTex.height);
            rsp.scale.set(sc, sc);
            rsp.position.set(ox, oy);
            wc.addChild(rsp);
          }
        }
        wc.addChild(createCalloutPin(0xe05a4d, undefined, -82, 0.6, 'raid'));
        wc.eventMode = movingRef.current || placingItemRef.current ? 'none' : 'static';
        wc.cursor = 'pointer';
        wc.on('pointertap', (e) => {
          e.stopPropagation();
          if (dragMoved) return;
          callbacksRef.current.onOpenWar();
        });
        entityLayer.addChild(wc);
      }

      // Keep villagers on valid walkable ground & re-route immediately if a relocated structure blocks their cached path!
      for (const v of villagers) {
        const curKey = `${Math.round(v.gx)},${Math.round(v.gy)}`;
        const curBlocked =
          blocked.has(curKey) || !isInsideUnlocked(Math.round(v.gx), Math.round(v.gy), bounds);
        const futureBlocked = v.path
          .slice(v.pathIdx)
          .some((step) => blocked.has(`${step.x},${step.y}`));

        if (curBlocked) {
          const keep = st.buildings[0];
          const safe = keep ? getApproachTile(keep, blocked, bounds) : { x: 11, y: 12 };
          if (safe) {
            v.gx = safe.x;
            v.gy = safe.y;
            const safeIso = gridToIso(safe.x, safe.y);
            v.rig.root.position.set(safeIso.x, safeIso.y);
            v.rig.root.zIndex = (safe.x + safe.y) * 10 + 3.5;
            v.path = [];
            v.pathIdx = 0;
            assignProfessionTask(v, st);
          }
        } else if (futureBlocked) {
          v.path = [];
          v.pathIdx = 0;
          assignProfessionTask(v, st);
        }
      }

      const ov = DAY_OVERLAY[dayPhaseRef.current];
      atmosphereOverlay.clear();
      atmosphereOverlay.rect(0, 0, app.screen.width, app.screen.height);
      atmosphereOverlay.fill({ color: ov.color, alpha: ov.alpha });

      updateSelectedBannerPosition();
    }

    function renderBuilding(b: BuildingInstance, season: Season) {
      const { x, y } = gridToIso(b.gridX, b.gridY);
      const container = new Container();
      container.position.set(x, y);
      container.zIndex = (b.gridX + b.gridY) * 10 + 4;

      // TIGHT isometric hexagonal silhouette hitArea (fixes clicking objects behind buildings!)
      const hTop = b.type === 'keep' ? -105 : -88;
      container.hitArea = new Polygon([
        0, hTop,
        TILE_W * 0.44, hTop * 0.45,
        TILE_W * 0.48, 4,
        0, TILE_H * 0.48,
        -TILE_W * 0.48, 4,
        -TILE_W * 0.44, hTop * 0.45,
      ]);

      // Crisp directional sun-cast ground shadow + soft contact AO under every building (anchors building without baked ground!)
      const levelShadowBoost = b.construction ? 1 : 1 + (b.level - 1) * 0.04;
      const shRx = (b.type === 'keep' ? TILE_W * 0.58 : TILE_W * 0.5) * levelShadowBoost;
      const shRy = (b.type === 'keep' ? TILE_H * 0.54 : TILE_H * 0.46) * levelShadowBoost;
      container.addChild(createIsoGroundShadow(shRx, shRy, 11, 8, 1.15));

      const texKey = getBuildingTextureKey(b, season);
      const hasRealWinterArt = texKey.endsWith('_winter');
      const useRuinsSprite = ruinsModeRef.current && Boolean(textures.building_ruins);
      const tex = useRuinsSprite
        ? textures.building_ruins
        : (textures[texKey] ?? textures[BUILDINGS[b.type].spriteKey]);
      if (tex) {
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5, 0.72);
        const levelScaleBoost = b.construction ? 1 : 1 + (b.level - 1) * 0.05;
        const targetW = (b.type === 'keep' ? TILE_W * 1.64 : TILE_W * 1.48) * levelScaleBoost;
        sprite.scale.set(targetW / tex.width);
        sprite.tint =
          season === 'winter' && !hasRealWinterArt
            ? 0xd8e6f2
            : season === 'autumn'
              ? 0xf7e3c8
              : 0xffffff;
        sprite.alpha =
          movingRef.current?.kind === 'building' &&
          movingRef.current.id === b.id &&
          isDraggingMoveTarget
            ? 0.28
            : 1;
        container.addChild(sprite);
      }

      // Soft snowdrift cap ONLY for buildings without bespoke winter sprites
      if (season === 'winter' && !b.construction && !hasRealWinterArt) {
        const roofSnow = new Graphics();
        roofSnow.ellipse(0, b.type === 'keep' ? -82 : -68, 34, 11).fill({
          color: 0xf0f7fc,
          alpha: 0.72,
        });
        roofSnow.ellipse(-18, b.type === 'keep' ? -64 : -52, 20, 7).fill({
          color: 0xe6f0f8,
          alpha: 0.65,
        });
        container.addChild(roofSnow);
      }

      const isMovingThisBuilding =
        movingRef.current?.kind === 'building' && movingRef.current.id === b.id;
      container.eventMode =
        battleModeRef.current || ruinsModeRef.current || (movingRef.current && !isMovingThisBuilding) || placingItemRef.current ? 'none' : 'static';
      container.cursor = battleModeRef.current || ruinsModeRef.current ? 'default' : isMovingThisBuilding ? 'grab' : 'pointer';
      container.on('pointerdown', (e) => {
        if (isMovingThisBuilding) {
          e.stopPropagation();
          isDraggingMoveTarget = true;
          moveOriginTile = { x: b.gridX, y: b.gridY };
          dragHoverTile = { x: b.gridX, y: b.gridY };
          rebuildScene();
        }
      });
      container.on('pointertap', (e) => {
        e.stopPropagation();
        if (dragMoved || movingRef.current || placingItemRef.current) return;
        callbacksRef.current.onSelectPlot(null);
        callbacksRef.current.onSelectHusbandry(null);
        callbacksRef.current.onSelectNode(null);
        callbacksRef.current.onSelectBuilding(b.id);
      });

      entityLayer.addChild(container);
    }

    (async () => {
      try {
        await app.init({
          resizeTo: host,
          antialias: false,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
          backgroundColor: 0x1d2b1b,
          resolution: Math.min(window.devicePixelRatio || 1, 1.5),
          autoDensity: true,
        });
        initialized = true;
        pauseTriggerRef.current = (isPaused: boolean) => {
          if (destroyed) return;
          if (isPaused) {
            app.ticker.stop();
          } else {
            app.ticker.start();
          }
        };
        if (pausedRef.current) {
          app.ticker.stop();
        }

        if (destroyed) {
          app.destroy(true, { children: true });
          return;
        }

        host.appendChild(app.canvas);
        app.stage.addChild(worldContainer, weatherLayer, atmosphereOverlay);

        const assetManifest: Record<string, string> = {
          valley_spring: '/assets/map/valley_spring.jpg',
          valley_summer: '/assets/map/valley_summer.jpg',
          valley_autumn: '/assets/map/valley_autumn.jpg',
          valley_winter: '/assets/map/valley_winter.jpg',
          keep: '/assets/sprites/keep.png',
          keep_lv1: '/assets/sprites/keep_lv1.png',
          keep_lv3: '/assets/sprites/keep_lv3.png',
          keep_winter: '/assets/sprites/keep_winter.png',
          keep_lv1_winter: '/assets/sprites/keep_lv1_winter.png',
          keep_lv3_winter: '/assets/sprites/keep_lv3_winter.png',
          forge: '/assets/sprites/forge.png',
          forge_lv2: '/assets/sprites/forge_lv2.png',
          forge_winter: '/assets/sprites/forge_winter.png',
          forge_lv2_winter: '/assets/sprites/forge_lv2_winter.png',
          windmill: '/assets/sprites/windmill.png',
          windmill_lv2: '/assets/sprites/windmill_lv2.png',
          windmill_winter: '/assets/sprites/windmill_winter.png',
          windmill_lv2_winter: '/assets/sprites/windmill_lv2_winter.png',
          farmhouse: '/assets/sprites/farmhouse.png',
          farmhouse_lv2: '/assets/sprites/farmhouse_lv2.png',
          farmhouse_winter: '/assets/sprites/farmhouse_winter.png',
          farmhouse_lv2_winter: '/assets/sprites/farmhouse_lv2_winter.png',
          cottage: '/assets/sprites/cottage.png',
          cottage_winter: '/assets/sprites/cottage_winter.png',
          lumber_camp: '/assets/sprites/lumber_camp.png',
          lumber_camp_winter: '/assets/sprites/lumber_camp_winter.png',
          quarry: '/assets/sprites/quarry.png',
          quarry_winter: '/assets/sprites/quarry_winter.png',
          granary: '/assets/sprites/granary.png',
          granary_winter: '/assets/sprites/granary_winter.png',
          watchtower: '/assets/sprites/watchtower.png',
          watchtower_winter: '/assets/sprites/watchtower_winter.png',
          coop: '/assets/sprites/coop.png',
          coop_winter: '/assets/sprites/coop_winter.png',
          apiary: '/assets/sprites/apiary.png',
          apiary_winter: '/assets/sprites/apiary_winter.png',
          pasture: '/assets/sprites/pasture.png',
          pasture_winter: '/assets/sprites/pasture_winter.png',
          orchard: '/assets/sprites/orchard.png',
          orchard_winter: '/assets/sprites/orchard_winter.png',
          vineyard: '/assets/sprites/vineyard.png',
          vineyard_winter: '/assets/sprites/vineyard_winter.png',
          tree: '/assets/sprites/tree.png',
          tree_spring: '/assets/sprites/tree_spring.png',
          tree_autumn: '/assets/sprites/tree_autumn.png',
          tree_winter: '/assets/sprites/tree_winter.png',
          rock: '/assets/sprites/rock.png',
          rock_winter: '/assets/sprites/rock_winter.png',
          berry_bush: '/assets/sprites/berry_bush.png',
          berry_bush_spring: '/assets/sprites/berry_bush_spring.png',
          berry_bush_autumn: '/assets/sprites/berry_bush_autumn.png',
          berry_bush_winter: '/assets/sprites/berry_bush_winter.png',
          caravan_wagon: '/assets/sprites/caravan_wagon.png',
          villager_walk_1: '/assets/sprites/villager_walk_1.png',
          villager_walk_2: '/assets/sprites/villager_walk_2.png',
          npc_petitioner: '/assets/sprites/npc_petitioner.png',
          npc_settler: '/assets/sprites/npc_settler.png',
          npc_bandit: '/assets/sprites/npc_bandit.png',
          fighter_vanguard: '/assets/combat/fighter_vanguard.png',
          fighter_ranger: '/assets/combat/fighter_ranger.png',
          fighter_berserker: '/assets/combat/fighter_berserker.png',
          enemy_raider: '/assets/combat/enemy_raider.png',
          pin_scroll: '/assets/icons/pin_scroll.png',
          pin_settler: '/assets/icons/pin_settler.png',
          pin_raid: '/assets/icons/pin_raid.png',
          scaffolding: '/assets/sprites/scaffolding.png',
          building_ruins: '/assets/sprites/building_ruins.png',
          plot_empty: '/assets/sprites/plot_empty.png',
          plot_growing: '/assets/sprites/plot_growing.png',
          plot_overgrown: '/assets/sprites/plot_overgrown.png',
          plot_ready_wheat: '/assets/sprites/plot_ready_wheat.png',
          plot_ready_radish: '/assets/sprites/plot_ready_radish.png',
          plot_ready_turnip: '/assets/sprites/plot_ready_turnip.png',
          plot_ready_carrot: '/assets/sprites/plot_ready_carrot.png',
          plot_ready_barley: '/assets/sprites/plot_ready_barley.png',
          plot_ready_rye: '/assets/sprites/plot_ready_rye.png',
          plot_ready_garlic: '/assets/sprites/plot_ready_garlic.png',
          plot_ready_pumpkin: '/assets/sprites/plot_ready_pumpkin.png',
          plot_ready_flax: '/assets/sprites/plot_ready_flax.png',
          plot_ready_woad: '/assets/sprites/plot_ready_woad.png',
          plot_ready_hops: '/assets/sprites/plot_ready_hops.png',
          plot_ready_lavender: '/assets/sprites/plot_ready_lavender.png',
          plot_ready_sage: '/assets/sprites/plot_ready_sage.png',
          plot_ready_saffron: '/assets/sprites/plot_ready_saffron.png',
          plot_ready_chamomile: '/assets/sprites/plot_ready_chamomile.png',
          tool_axe: '/assets/icons/tool_axe.png',
          tool_pickaxe: '/assets/icons/tool_pickaxe.png',
          tool_hoe: '/assets/icons/tool_hoe.png',
          tool_hammer: '/assets/icons/tool_hammer.png',
          icon_food: '/assets/icons/res_food.png',
          icon_gold: '/assets/icons/res_gold.png',
          icon_herbs: '/assets/icons/res_herbs.png',
        };

        await Promise.all(
          Object.entries(assetManifest).map(async ([k, url]) => {
            try {
              textures[k] = await Assets.load(url);
            } catch {
              // fallback
            }
          }),
        );

        if (destroyed) return;

        synergyGraphic = new Graphics();
        synergyLayer.addChild(synergyGraphic);
        selectionGraphic = new Graphics();
        selectionLayer.addChild(selectionGraphic);

        centerCamera();
        syncVillagersToWorkers(stateRef.current);
        rebuildScene();
        sceneTriggerRef.current = rebuildScene;
        effectTriggerRef.current = spawnWorldEffect;

        const canvas = app.canvas;
        const onPointerDown = (e: PointerEvent) => {
          if (isDraggingMoveTarget) return;
          isPanning = true;
          dragMoved = false;
          dragStartX = e.clientX;
          dragStartY = e.clientY;
          panStartX = panX;
          panStartY = panY;
        };

        const onPointerMove = (e: PointerEvent) => {
          if (isDraggingMoveTarget && movingRef.current) {
            const rect = canvas.getBoundingClientRect();
            const wPos = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
            const tile = isoToGrid(wPos.x, wPos.y);
            if (!dragHoverTile || dragHoverTile.x !== tile.x || dragHoverTile.y !== tile.y) {
              dragHoverTile = tile;
              rebuildPlacementAndDragGhost();
            }
            return;
          }

          if (!isPanning) return;
          const dx = e.clientX - dragStartX;
          const dy = e.clientY - dragStartY;
          if (Math.hypot(dx, dy) > 5) dragMoved = true;
          panX = panStartX + dx;
          panY = panStartY + dy;
          clampCamera();
        };

        const onPointerUp = () => {
          const wasDragging = isDraggingMoveTarget;
          if (wasDragging && movingRef.current && dragHoverTile) {
            const movedToNewTile =
              !moveOriginTile ||
              dragHoverTile.x !== moveOriginTile.x ||
              dragHoverTile.y !== moveOriginTile.y;

            if (movedToNewTile) {
              const st = stateRef.current;
              const bounds = getMapBoundsForKeepLevel(getKeepLevel(st));
              const blocked = buildBlockedSet(
                st.buildings,
                st.plots,
                st.naturalNodes ?? [],
                st.husbandry ?? [],
                movingRef.current.id,
              );
              if (
                isInsideUnlocked(dragHoverTile.x, dragHoverTile.y, bounds) &&
                !blocked.has(`${dragHoverTile.x},${dragHoverTile.y}`)
              ) {
                callbacksRef.current.onMoveEntityTo(
                  movingRef.current,
                  dragHoverTile.x,
                  dragHoverTile.y,
                );
              }
            }
          }
          isDraggingMoveTarget = false;
          dragHoverTile = null;
          moveOriginTile = null;
          isPanning = false;
          if (wasDragging) rebuildScene();
        };

        const onCancel = () => {
          const wasDragging = isDraggingMoveTarget;
          isDraggingMoveTarget = false;
          dragHoverTile = null;
          moveOriginTile = null;
          isPanning = false;
          if (wasDragging) rebuildScene();
        };

        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.09 : 0.92;
          const prevZoom = zoom;
          const rect = canvas.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const minZoom = Math.max(app.screen.width / MAP_W, app.screen.height / MAP_H, 0.42);
          zoom = Math.max(minZoom, Math.min(1.65, prevZoom * factor));
          panX = mx - ((mx - panX) / prevZoom) * zoom;
          panY = my - ((my - panY) / prevZoom) * zoom;
          clampCamera();
        };

        const onResize = () => {
          clampCamera();
          const ov = DAY_OVERLAY[dayPhaseRef.current];
          atmosphereOverlay.clear();
          atmosphereOverlay.rect(0, 0, app.screen.width, app.screen.height);
          atmosphereOverlay.fill({ color: ov.color, alpha: ov.alpha });
        };

        canvas.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onCancel);
        window.addEventListener('blur', onCancel);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('resize', onResize);

        cleanupListeners = () => {
          canvas.removeEventListener('pointerdown', onPointerDown);
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('pointercancel', onCancel);
          window.removeEventListener('blur', onCancel);
          canvas.removeEventListener('wheel', onWheel);
          window.removeEventListener('resize', onResize);
        };

        let spawnTimer = 0;
        let elapsedTotal = 0;
        app.ticker.add((ticker) => {
          if (destroyed) return;
          const dt = Math.min(0.1, ticker.deltaMS / 1000);
          spawnTimer += dt;
          elapsedTotal += dt;
          const st = stateRef.current;
          const { season } = getCurrentSeason(st, nowRef.current);

          // 1. Modernized animated golden-emerald synergy arcs
          if (synergyGraphic) {
            synergyGraphic.clear();
            const activeBId =
              movingRef.current?.kind === 'building'
                ? movingRef.current.id
                : selBuildingRef.current;
            if (activeBId) {
              const b = st.buildings.find((x) => x.id === activeBId);
              if (b) {
                const bx = isDraggingMoveTarget && dragHoverTile ? dragHoverTile.x : b.gridX;
                const by = isDraggingMoveTarget && dragHoverTile ? dragHoverTile.y : b.gridY;
                const from = gridToIso(bx, by);
                const def = BUILDINGS[b.type];
                for (const other of st.buildings) {
                  if (other.id === b.id) continue;
                  const dist = Math.abs(other.gridX - bx) + Math.abs(other.gridY - by);
                  if (dist <= 3 && def.boostedBy.includes(other.type)) {
                    drawModernSynergyArc(
                      synergyGraphic,
                      from,
                      gridToIso(other.gridX, other.gridY),
                      elapsedTotal,
                    );
                  }
                }
              }
            }
          }

          // 2. Unclipped selection brackets (Buildings, Plots, Husbandry Pens/Orchards, Natural Nodes)
          if (selectionGraphic) {
            selectionGraphic.clear();
            const pulse = Math.sin(elapsedTotal * 4.2);
            if (selBuildingRef.current && !isDraggingMoveTarget) {
              const b = st.buildings.find((x) => x.id === selBuildingRef.current);
              if (b) {
                const p = gridToIso(b.gridX, b.gridY);
                drawSelectionBrackets(selectionGraphic, p.x, p.y + 2, TILE_W * 1.16, TILE_H * 1.16, pulse);
              }
            } else if (selPlotRef.current && !isDraggingMoveTarget) {
              const pl = st.plots.find((x) => x.id === selPlotRef.current);
              if (pl) {
                const p = gridToIso(pl.gridX, pl.gridY);
                drawSelectionBrackets(selectionGraphic, p.x, p.y + 2, TILE_W * 1.06, TILE_H * 1.06, pulse);
              }
            } else if (selHusbandryRef.current && !isDraggingMoveTarget) {
              const hu = (st.husbandry ?? []).find((x) => x.id === selHusbandryRef.current);
              if (hu) {
                const p = gridToIso(hu.gridX, hu.gridY);
                drawSelectionBrackets(selectionGraphic, p.x, p.y + 2, TILE_W * 1.06, TILE_H * 1.06, pulse);
              }
            } else if (selNodeRef.current) {
              const nd = (st.naturalNodes ?? []).find((x) => x.id === selNodeRef.current);
              if (nd) {
                const p = gridToIso(nd.gridX, nd.gridY);
                drawSelectionBrackets(selectionGraphic, p.x, p.y + 2, TILE_W * 0.78, TILE_H * 0.78, pulse);
              }
            }
          }

          // Animate Petitioner NPC slowly walking up from the valley road toward the Keep (real stride frames!)
          if (petitionerWalk && petitionerWalk.container && !petitionerWalk.container.destroyed) {
            const dx = petitionerWalk.targetGx - petitionerWalk.gx;
            const dy = petitionerWalk.targetGy - petitionerWalk.gy;
            const dist = Math.hypot(dx, dy);
            const psp = (petitionerWalk.container as unknown as { __petSprite?: Sprite }).__petSprite;
            if (dist > 0.04) {
              const step = Math.min(dist, 0.72 * dt);
              petitionerWalk.gx += (dx / dist) * step;
              petitionerWalk.gy += (dy / dist) * step;
              const rawIso = gridToIso(petitionerWalk.gx, petitionerWalk.gy);
              const iso = pushOutsideBuildings(rawIso.x, rawIso.y, st.buildings);
              petitionerWalk.container.position.set(iso.x, iso.y);
              petitionerWalk.container.zIndex = (petitionerWalk.gx + petitionerWalk.gy) * 10 + 4.5;
              if (psp) {
                if (textures.npc_petitioner) {
                  psp.rotation = Math.sin(elapsedTotal * 7.5) * 0.045;
                } else if (textures.villager_walk_1 && textures.villager_walk_2) {
                  psp.texture =
                    Math.floor(elapsedTotal * 5.2) % 2 === 0
                      ? textures.villager_walk_1
                      : textures.villager_walk_2;
                }
              }
            } else if (psp) {
              if (textures.npc_petitioner) {
                psp.rotation = 0;
              } else if (textures.villager_walk_2) {
                psp.texture = textures.villager_walk_2;
              }
            }
            if (petitionerWalk.scrollBadge) {
              petitionerWalk.scrollBadge.position.y = Math.sin(elapsedTotal * 3.2) * 3;
            }
          }

          // Animate Wandering Settler Family walking up the valley road toward the Keep (real stride frames!)
          if (settlerWalk && settlerWalk.container && !settlerWalk.container.destroyed) {
            const dx = settlerWalk.targetGx - settlerWalk.gx;
            const dy = settlerWalk.targetGy - settlerWalk.gy;
            const dist = Math.hypot(dx, dy);
            const ssp = (settlerWalk.container as unknown as { __settlerSprite?: Sprite }).__settlerSprite;
            if (dist > 0.04) {
              const step = Math.min(dist, 0.68 * dt);
              settlerWalk.gx += (dx / dist) * step;
              settlerWalk.gy += (dy / dist) * step;
              const rawIso = gridToIso(settlerWalk.gx, settlerWalk.gy);
              const iso = pushOutsideBuildings(rawIso.x, rawIso.y, st.buildings);
              settlerWalk.container.position.set(iso.x, iso.y);
              settlerWalk.container.zIndex = (settlerWalk.gx + settlerWalk.gy) * 10 + 4.4;
              if (ssp) {
                if (textures.npc_settler) {
                  ssp.rotation = Math.sin(elapsedTotal * 7.2) * 0.045;
                } else if (textures.villager_walk_1 && textures.villager_walk_2) {
                  ssp.texture =
                    Math.floor(elapsedTotal * 5.0) % 2 === 0
                      ? textures.villager_walk_1
                      : textures.villager_walk_2;
                }
              }
            } else if (ssp) {
              if (textures.npc_settler) {
                ssp.rotation = 0;
              } else if (textures.villager_walk_2) {
                ssp.texture = textures.villager_walk_2;
              }
            }
          }

          // Animate live siege troops by role (grounded — NO floating!)
          if (battleModeRef.current && battleSoldiers.length > 0) {
            for (const bs of battleSoldiers) {
              if (bs.c.destroyed) continue;
              if (bs.role === 'melee') {
                const swing = Math.sin(elapsedTotal * 5.2 + bs.phase);
                const lunge = Math.max(0, swing) * 11 * bs.lungeDir;
                bs.c.position.set(bs.baseX + lunge, bs.baseY);
                bs.c.rotation = swing * 0.06 * bs.lungeDir;
                if (bs.team === 'ally' && !bs.spark.destroyed) {
                  bs.spark.clear();
                  if (swing > 0.78) {
                    const alpha = (swing - 0.78) / 0.22;
                    bs.spark.circle(0, 0, 4 + alpha * 6).fill({ color: 0xffe285, alpha: alpha * 0.85 });
                    bs.spark.moveTo(-10, -6).lineTo(10, 6).stroke({ width: 1.8, color: 0xffffff, alpha });
                    bs.spark.moveTo(10, -6).lineTo(-10, 6).stroke({ width: 1.8, color: 0xffc857, alpha });
                  }
                }
              } else if (bs.role === 'archer') {
                // Archers stay planted in their firing line, subtle draw recoil
                const draw = Math.sin(elapsedTotal * 2.2 + bs.phase);
                bs.c.position.set(bs.baseX, bs.baseY);
                bs.c.rotation = draw * 0.03 * bs.lungeDir;
              } else if (bs.role === 'cavalry') {
                // Cavalry makes grounded short flanking arcs on the outer perimeter
                const patrol = Math.sin(elapsedTotal * 1.4 + bs.phase) * 26;
                bs.c.position.set(bs.baseX + patrol, bs.baseY + Math.cos(elapsedTotal * 2.8 + bs.phase) * 2);
                bs.c.rotation = Math.sin(elapsedTotal * 6 + bs.phase) * 0.025;
              } else {
                // Siege engineers steady stance
                bs.c.position.set(bs.baseX, bs.baseY);
                bs.c.rotation = Math.sin(elapsedTotal * 1.5) * 0.015;
              }
            }
            for (const ar of battleArrows) {
              if (ar.g.destroyed) continue;
              ar.progress += dt * ar.speed;
              if (ar.progress > 1) ar.progress -= 1;
              const t = ar.progress;
              const x = ar.startX + (ar.endX - ar.startX) * t;
              const arcY = Math.sin(t * Math.PI) * 95;
              const y = ar.startY + (ar.endY - ar.startY) * t - arcY;
              const dx = ar.endX - ar.startX;
              const dy = ar.endY - ar.startY - Math.cos(t * Math.PI) * 95 * Math.PI;
              ar.g.position.set(x, y);
              ar.g.rotation = Math.atan2(dy, dx);
            }
          }

          // Animate all connected interactive callout pins (ready harvests, caravan buy, petitioner scroll!)
          for (const pin of floatingPins) {
            if (pin.c.destroyed) continue;
            const wave = Math.sin(elapsedTotal * 3.4 + pin.phase);
            pin.c.position.y = pin.baseY + wave * 4;
            const sc = 1 + wave * 0.04;
            pin.c.scale.set(sc);
          }

          // Animate orbiting Apiary bees!
          for (const cr of husbandryCritters) {
            if (cr.kind === 'bee') {
              const ang = elapsedTotal * 3.8 + cr.phase;
              cr.g.position.set(
                cr.baseX + Math.cos(ang) * 20,
                cr.baseY + Math.sin(ang * 1.7) * 8,
              );
            } else if (cr.kind === 'chicken') {
              const hop = Math.abs(Math.sin(elapsedTotal * 5 + cr.phase)) * 2.5;
              cr.g.position.set(cr.baseX + Math.sin(elapsedTotal * 1.3 + cr.phase) * 5, cr.baseY - hop);
            } else if (cr.kind === 'sheep') {
              cr.g.position.set(
                cr.baseX + Math.sin(elapsedTotal * 0.7 + cr.phase) * 4,
                cr.baseY + Math.cos(elapsedTotal * 0.9 + cr.phase) * 2,
              );
            }
          }

          // 3. Ambient smoke, forge embers, seasonal weather
          if (spawnTimer > 0.22) {
            spawnTimer = 0;
            if (st.hearth.lit) {
              const keep = st.buildings.find((b) => b.type === 'keep');
              if (keep && !keep.construction) {
                const p = gridToIso(keep.gridX, keep.gridY);
                const g = new Graphics();
                g.circle(0, 0, 5 + Math.random() * 4).fill({ color: 0xeae2d6, alpha: 0.42 });
                g.position.set(p.x - 2, p.y - 122);
                fxLayer.addChild(g);
                particles.push({
                  g,
                  vx: 8 + Math.random() * 8,
                  vy: -20 - Math.random() * 10,
                  gravity: 0,
                  life: 0,
                  maxLife: 2.2,
                  kind: 'smoke',
                });
              }
            }

            const forge = st.buildings.find((b) => b.type === 'forge');
            if (forge && !forge.construction) {
              const p = gridToIso(forge.gridX, forge.gridY);
              const g = new Graphics();
              g.circle(0, 0, 2.2).fill({ color: 0xff9b38, alpha: 0.9 });
              g.position.set(p.x - 26 + Math.random() * 14, p.y - 104);
              fxLayer.addChild(g);
              particles.push({
                g,
                vx: (Math.random() - 0.5) * 16,
                vy: -32 - Math.random() * 18,
                gravity: 0,
                life: 0,
                maxLife: 1.1,
                kind: 'ember',
              });
            }

            if (particles.filter((pt) => pt.kind === 'weather').length < 34) {
              const wg = new Graphics();
              wg.circle(0, 0, season === 'winter' ? 2.5 : 2.8).fill({
                color: SEASON_PARTICLE_COLOR[season],
                alpha: 0.74,
              });
              wg.position.set(Math.random() * app.screen.width, -10);
              weatherLayer.addChild(wg);
              particles.push({
                g: wg,
                vx: season === 'winter' ? -16 + Math.random() * 32 : 18 + Math.random() * 18,
                vy: season === 'winter' ? 34 + Math.random() * 24 : 20 + Math.random() * 18,
                gravity: 0,
                life: 0,
                maxLife: 9,
                kind: 'weather',
              });
            }
          }

          // 4. Update particles
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life += dt;
            pt.vy += pt.gravity * dt;
            pt.g.x += pt.vx * dt;
            pt.g.y += pt.vy * dt;
            const prog = pt.life / pt.maxLife;
            if (pt.kind === 'smoke') {
              pt.g.scale.set(1 + pt.life * 0.7);
              pt.g.alpha = Math.max(0, 0.42 * (1 - prog));
            } else if (pt.kind === 'ring') {
              pt.g.scale.set(1 + prog * 1.9);
              pt.g.alpha = Math.max(0, 1 - prog);
            } else if (pt.kind === 'ember' || pt.kind === 'burst') {
              pt.g.alpha = Math.max(0, 1 - prog);
            } else if (pt.g.y > app.screen.height + 10) {
              pt.life = pt.maxLife;
            }
            if (pt.life >= pt.maxLife) {
              pt.g.destroy();
              particles.splice(i, 1);
            }
          }

          // 5. Smart Articulated Villagers (Real leg/arm walk cycles + chopping/mining/farming!)
          for (const v of villagers) {
            if (v.taskPhase === 'working') {
              v.stateTimer -= dt;
              v.workFxTimer += dt;
              updateVillagerAnimation(v.rig, 'work', elapsedTotal + v.phaseOffset, v.facingDir, season);

              // Respect object boundaries: stay cleanly outside building/pen walls; step gently closer only to small nodes/crops!
              if (v.workTarget) {
                const baseIso = gridToIso(v.gx, v.gy);
                const tgtIso = gridToIso(v.workTarget.x, v.workTarget.y);
                const leanFactor =
                  v.workTargetKind === 'building'
                    ? -0.2
                    : v.workTargetKind === 'husbandry'
                      ? -0.06
                      : 0.28;
                const rawX = baseIso.x + (tgtIso.x - baseIso.x) * leanFactor;
                const rawY = baseIso.y + (tgtIso.y - baseIso.y) * leanFactor + 4;
                const safePos = pushOutsideBuildings(rawX, rawY, st.buildings);
                v.rig.root.position.set(
                  v.rig.root.position.x + (safePos.x - v.rig.root.position.x) * Math.min(1, dt * 8),
                  v.rig.root.position.y + (safePos.y - v.rig.root.position.y) * Math.min(1, dt * 8),
                );
              }

              // Emit wood chips / stone sparks while chopping or mining!
              if (v.workFxTimer > 0.65 && v.workTarget) {
                v.workFxTimer = 0;
                const wp = gridToIso(v.workTarget.x, v.workTarget.y);
                const chipColor =
                  v.rig.profession === 'miner'
                    ? 0xffcf70
                    : v.rig.profession === 'woodcutter'
                      ? 0xc49154
                      : 0x9ce376;
                for (let k = 0; k < 3; k++) {
                  const cg = new Graphics();
                  cg.circle(0, 0, 2.2).fill({ color: chipColor, alpha: 0.9 });
                  cg.position.set(wp.x + (Math.random() - 0.5) * 14, wp.y - 16);
                  fxLayer.addChild(cg);
                  particles.push({
                    g: cg,
                    vx: (Math.random() - 0.5) * 45,
                    vy: -35 - Math.random() * 25,
                    gravity: 130,
                    life: 0,
                    maxLife: 0.45,
                    kind: 'burst',
                  });
                }
              }

              if (v.stateTimer <= 0) {
                v.taskPhase = 'to_dropoff';
                assignProfessionTask(v, st);
              }
              continue;
            }

            if (v.taskPhase === 'idle') {
              v.stateTimer -= dt;
              updateVillagerAnimation(v.rig, 'idle', elapsedTotal + v.phaseOffset, v.facingDir, season);
              if (v.stateTimer <= 0) {
                v.taskPhase = 'to_work';
                assignProfessionTask(v, st);
              }
              continue;
            }

            // Walking along collision-free path
            if (v.pathIdx >= v.path.length) {
              if (v.taskPhase === 'to_work') {
                v.taskPhase = 'working';
                v.stateTimer = 3.2 + Math.random() * 1.8;
                if (v.workTarget) {
                  const curIso = gridToIso(v.gx, v.gy);
                  const tgtIso = gridToIso(v.workTarget.x, v.workTarget.y);
                  v.facingDir = tgtIso.x >= curIso.x ? 1 : -1;
                }
              } else {
                v.taskPhase = 'idle';
                v.stateTimer = 1.2 + Math.random() * 1.2;
              }
              continue;
            }

            const target = v.path[v.pathIdx];
            const dx = target.x - v.gx;
            const dy = target.y - v.gy;
            const dist = Math.hypot(dx, dy);
            const step = v.speed * dt;

            if (dist <= step) {
              v.gx = target.x;
              v.gy = target.y;
              v.pathIdx++;
            } else {
              v.gx += (dx / dist) * step;
              v.gy += (dy / dist) * step;
            }

            const rawIsoPos = gridToIso(v.gx, v.gy);
            const isoPos = pushOutsideBuildings(rawIsoPos.x, rawIsoPos.y, st.buildings);
            const isoTarget = gridToIso(target.x, target.y);
            if (Math.abs(isoTarget.x - isoPos.x) > 0.5) {
              v.facingDir = isoTarget.x >= isoPos.x ? 1 : -1;
            }

            updateVillagerAnimation(v.rig, 'walk', elapsedTotal + v.phaseOffset, v.facingDir, season);
            v.rig.root.position.set(isoPos.x, isoPos.y);
            v.rig.root.zIndex = (v.gx + v.gy) * 10 + 3.5;
          }
        });
      } catch (err) {
        console.error('Dvarholm PixiJS init error:', err);
      }
    })();

    return () => {
      destroyed = true;
      sceneTriggerRef.current = null;
      effectTriggerRef.current = null;
      pauseTriggerRef.current = null;
      cleanupListeners?.();
      if (initialized) {
        app.destroy(true, { children: true });
      }
    };
  }, []);

  // Compute a lightweight visual scene fingerprint so we ONLY rebuild PixiJS entities
  // when something visually changes — NEVER on every 1-second clock tick!
  const { season: curSeason } = getCurrentSeason(state, now);
  const visualSceneKey = [
    curSeason,
    dayPhase,
    battleMode ? 'battle' : '',
    ruinsMode ? 'ruins' : '',
    selectedBuildingId ?? '',
    selectedPlotId ?? '',
    selectedHusbandryId ?? '',
    selectedNodeId ?? '',
    movingEntity ? `${movingEntity.kind}:${movingEntity.id}` : '',
    placingItem ? `${placingItem.kind}:${placingItem.label}` : '',
    state.activePetitioner?.id ?? '',
    state.activeSettler?.id ?? '',
    state.activeCaravan?.id ?? '',
    (state.pendingRaids ?? []).find((r) => !r.resolved)?.id ?? '',
    (state.pendingRaids ?? []).find((r) => !r.resolved)?.phase ?? '',
    state.buildings
      .map(
        (b) =>
          `${b.id}:${b.level}:${b.gridX},${b.gridY}:${b.construction ? 1 : 0}:${b.assignedWorkers}`,
      )
      .join('|'),
    state.plots
      .map((p) => {
        const vis = getCropPlotVisual(p, now);
        return `${p.id}:${p.gridX},${p.gridY}:${p.stage}:${vis.texKey}:${vis.sownStage ? 1 : 0}`;
      })
      .join('|'),
    (state.husbandry ?? [])
      .map((u) => {
        const def = HUSBANDRY[u.defId];
        const ready = def && !u.construction && (now - u.lastCollectedAt) / 1000 >= def.cycleSeconds;
        return `${u.id}:${u.level}:${u.gridX},${u.gridY}:${u.construction ? 1 : 0}:${ready ? 1 : 0}`;
      })
      .join('|'),
    (state.naturalNodes ?? [])
      .map((n) => {
        const cd = n.lastGatheredAt && now - n.lastGatheredAt < 180_000 ? 1 : 0;
        return `${n.id}:${n.gridX},${n.gridY}:${cd}`;
      })
      .join('|'),
  ].join('~');

  useEffect(() => {
    pauseTriggerRef.current?.(paused);
  }, [paused]);

  useEffect(() => {
    sceneTriggerRef.current?.();
  }, [visualSceneKey]);

  useEffect(() => {
    for (const fx of effects) {
      if (!processedFxIds.current.has(fx.id)) {
        processedFxIds.current.add(fx.id);
        effectTriggerRef.current?.(fx);
      }
    }
  }, [effects]);

  return (
    <div ref={hostRef} className="canvas-layer">
      {banner && (
        <div className="world-nameplate" style={{ left: `${banner.x}px`, top: `${banner.y}px` }}>
          <span className="world-nameplate-title">{banner.text}</span>
          <span className="world-nameplate-sub">{banner.sub}</span>
        </div>
      )}

      {popups.map((p) => (
        <div
          key={p.id}
          className={`world-popup ${p.kind}`}
          style={{ left: `${p.x}px`, top: `${p.y}px` }}
        >
          {p.text}
        </div>
      ))}
    </div>
  );
}
