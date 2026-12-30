import type { BuildingInstance, CropPlot, HusbandryUnit, NaturalNode } from './types';

export interface GridPoint {
  x: number;
  y: number;
}

export interface MapBounds {
  gridSize: number;
  unlockedMin: number;
  unlockedMax: number;
}

/**
 * Large 25x25 placable valley basin (0..24, centered at 12,12).
 * Upgrading your Great Keep unlocks wider rings of placable land!
 */
export function getMapBoundsForKeepLevel(keepLevel: number): MapBounds {
  const gridSize = 25;
  if (keepLevel >= 5) return { gridSize, unlockedMin: 1, unlockedMax: 23 };
  if (keepLevel >= 4) return { gridSize, unlockedMin: 3, unlockedMax: 21 };
  if (keepLevel >= 3) return { gridSize, unlockedMin: 5, unlockedMax: 19 };
  if (keepLevel >= 2) return { gridSize, unlockedMin: 7, unlockedMax: 17 };
  return { gridSize, unlockedMin: 8, unlockedMax: 16 };
}

export function getMapBoundsForAge(age: number): MapBounds {
  return getMapBoundsForKeepLevel(age);
}

export function isInsideUnlocked(x: number, y: number, bounds: MapBounds): boolean {
  return (
    x >= bounds.unlockedMin &&
    x <= bounds.unlockedMax &&
    y >= bounds.unlockedMin &&
    y <= bounds.unlockedMax
  );
}

export function buildBlockedSet(
  buildings: BuildingInstance[],
  plots: CropPlot[],
  naturalNodes: NaturalNode[] = [],
  husbandry: HusbandryUnit[] = [],
  ignoreEntityId?: string,
): Set<string> {
  const blocked = new Set<string>();
  for (const b of buildings) {
    if (ignoreEntityId && b.id === ignoreEntityId) continue;
    blocked.add(`${b.gridX},${b.gridY}`);
  }
  for (const p of plots) {
    if (ignoreEntityId && p.id === ignoreEntityId) continue;
    blocked.add(`${p.gridX},${p.gridY}`);
  }
  for (const h of husbandry) {
    if (ignoreEntityId && h.id === ignoreEntityId) continue;
    blocked.add(`${h.gridX},${h.gridY}`);
  }
  for (const n of naturalNodes) {
    blocked.add(`${n.gridX},${n.gridY}`);
  }
  return blocked;
}

export function getApproachTile(
  target: { gridX: number; gridY: number },
  blocked: Set<string>,
  bounds: MapBounds,
): GridPoint | null {
  const preferredOffsets: GridPoint[] = [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
    { x: -1, y: 1 },
    { x: 1, y: -1 },
    { x: -1, y: -1 },
  ];
  for (const off of preferredOffsets) {
    const nx = target.gridX + off.x;
    const ny = target.gridY + off.y;
    if (isInsideUnlocked(nx, ny, bounds) && !blocked.has(`${nx},${ny}`)) {
      return { x: nx, y: ny };
    }
  }
  return null;
}

export function findWalkablePath(
  start: GridPoint,
  goal: GridPoint,
  blocked: Set<string>,
  bounds: MapBounds,
): GridPoint[] {
  if (start.x === goal.x && start.y === goal.y) return [start];
  if (!isInsideUnlocked(goal.x, goal.y, bounds) || blocked.has(`${goal.x},${goal.y}`)) {
    return [];
  }

  const key = (x: number, y: number) => `${x},${y}`;
  const queue: GridPoint[] = [start];
  const cameFrom = new Map<string, GridPoint | null>();
  cameFrom.set(key(start.x, start.y), null);

  const cardinals: GridPoint[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  const diagonals: GridPoint[] = [
    { x: 1, y: 1 },
    { x: 1, y: -1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
  ];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.x === goal.x && cur.y === goal.y) break;

    const tryStep = (nx: number, ny: number) => {
      if (!isInsideUnlocked(nx, ny, bounds)) return;
      const k = key(nx, ny);
      if (blocked.has(k) || cameFrom.has(k)) return;
      cameFrom.set(k, cur);
      queue.push({ x: nx, y: ny });
    };

    for (const d of cardinals) tryStep(cur.x + d.x, cur.y + d.y);
    for (const d of diagonals) {
      if (!blocked.has(key(cur.x + d.x, cur.y)) && !blocked.has(key(cur.x, cur.y + d.y))) {
        tryStep(cur.x + d.x, cur.y + d.y);
      }
    }
  }

  const goalKey = key(goal.x, goal.y);
  if (!cameFrom.has(goalKey)) return [];

  const path: GridPoint[] = [];
  let cur: GridPoint | null = goal;
  while (cur) {
    path.push(cur);
    cur = cameFrom.get(key(cur.x, cur.y)) ?? null;
  }
  path.reverse();
  return path;
}
