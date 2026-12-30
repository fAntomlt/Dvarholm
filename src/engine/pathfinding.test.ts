import { describe, expect, it } from 'vitest';
import {
  buildBlockedSet,
  findWalkablePath,
  getApproachTile,
  getMapBoundsForAge,
} from './pathfinding';
import { createInitialState } from './simulation';

describe('Dvarholm Pathfinding & Collision', () => {
  it('routes villagers strictly around solid buildings and plots without clipping', () => {
    const state = createInitialState(1_700_000_000_000);
    const bounds = getMapBoundsForAge(state.age);
    const blocked = buildBlockedSet(state.buildings, state.plots);

    const keep = state.buildings.find((b) => b.type === 'keep')!;
    const forge = state.buildings.find((b) => b.type === 'forge')!;

    const start = getApproachTile(keep, blocked, bounds)!;
    const goal = getApproachTile(forge, blocked, bounds)!;
    expect(start).not.toBeNull();
    expect(goal).not.toBeNull();

    const path = findWalkablePath(start, goal, blocked, bounds);
    expect(path.length).toBeGreaterThan(1);

    // Every single tile in the path must be unobstructed and inside unlocked bounds
    for (const step of path) {
      expect(blocked.has(`${step.x},${step.y}`)).toBe(false);
      expect(step.x).toBeGreaterThanOrEqual(bounds.unlockedMin);
      expect(step.x).toBeLessThanOrEqual(bounds.unlockedMax);
      expect(step.y).toBeGreaterThanOrEqual(bounds.unlockedMin);
      expect(step.y).toBeLessThanOrEqual(bounds.unlockedMax);
    }
  });

  it('expands unlocked territory as the realm advances through Ages', () => {
    const b1 = getMapBoundsForAge(2);
    const b3 = getMapBoundsForAge(3);
    const b6 = getMapBoundsForAge(6);
    expect(b1.unlockedMax - b1.unlockedMin).toBeLessThan(b3.unlockedMax - b3.unlockedMin);
    expect(b3.unlockedMax - b3.unlockedMin).toBeLessThan(b6.unlockedMax - b6.unlockedMin);
  });
});
