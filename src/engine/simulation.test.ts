import { describe, expect, it } from 'vitest';
import { createEmptyArmyState, getBarracksCapPerClass, resolveArmyBattle } from './army';
import {
  applyCommand,
  createInitialState,
  getAdjacencyBonusMultiplier,
  getCurrentSeason,
  getFoodUpkeepPerHour,
  getHeroPower,
  getHusbandryPending,
  getPassiveRatesBreakdown,
  getRealmDefensePower,
  simulateElapsed,
} from './simulation';

describe('Dvarholm Simulation Core', () => {
  it('simulates real-day 4-season cycle accurately', () => {
    const t0 = 1_700_000_000_000;
    const state = createInitialState(t0);
    expect(getCurrentSeason(state, t0).season).toBe('spring');
    expect(getCurrentSeason(state, t0 + 4 * 86_400_000).season).toBe('summer');
    expect(getCurrentSeason(state, t0 + 8 * 86_400_000).season).toBe('autumn');
    expect(getCurrentSeason(state, t0 + 12 * 86_400_000).season).toBe('winter');
  });

  it('completes construction and accumulates offline production', () => {
    const t0 = 1_700_000_000_000;
    const state = createInitialState(t0);
    // Advance 2 hours
    const after = simulateElapsed(state, t0 + 2 * 3_600_000);
    const windmill = after.buildings.find((b) => b.id === 'b-windmill')!;
    expect(windmill.construction).toBeNull();
    expect(windmill.level).toBe(2);
    expect(after.resources.gold).toBeGreaterThan(state.resources.gold);
    expect(after.lastOfflineSummary).not.toBeNull();
    expect(after.lastOfflineSummary?.completedBuildings).toContain('Stone Windmill');
  });

  it('drains hearth fuel faster in winter and triggers Steward Return buff when relit', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    state = applyCommand(state, { type: 'SET_SEASON_OVERRIDE', season: 'winter' });
    // Advance 20 hours so hearth burns completely cold
    state = simulateElapsed(state, t0 + 20 * 3_600_000);
    expect(state.hearth.lit).toBe(false);
    expect(state.hearth.fuel).toBe(0);
    expect(state.morale).toBeLessThan(80);

    // Relight the hearth
    const relit = applyCommand(state, { type: 'STOKE_HEARTH', now: t0 + 20 * 3_600_000 });
    expect(relit.hearth.lit).toBe(true);
    expect(relit.stewardReturnBuffUntil).not.toBeNull();
  });

  it('handles crop maturity, overgrowth penalty, and wild herb drop', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    // Advance 30 hours so crops mature and overgrow
    state = simulateElapsed(state, t0 + 30 * 3_600_000);
    const plot = state.plots.find((p) => p.id === 'p-2')!;
    expect(plot.stage).toBe('overgrown');

    const herbsBefore = state.resources.herbs;
    state = applyCommand(state, { type: 'HARVEST_PLOT', plotId: 'p-2', now: t0 + 30 * 3_600_000 });
    expect(state.resources.herbs).toBe(herbsBefore + 2);
    expect(state.plots.find((p) => p.id === 'p-2')!.stage).toBe('empty');
  });

  it('shaves building timer via Forge speedup and computes adjacency bonuses', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    const keep = state.buildings.find((b) => b.id === 'b-keep')!;
    const adj = getAdjacencyBonusMultiplier(state, keep);
    expect(adj.multiplier).toBeGreaterThan(1);

    // Shave 95s off the 90s windmill build -> completes immediately
    state = applyCommand(state, {
      type: 'FORGE_SPEEDUP',
      buildingId: 'b-windmill',
      secondsShaved: 95,
      now: t0,
    });
    expect(state.buildings.find((b) => b.id === 'b-windmill')!.construction).toBeNull();
    expect(state.buildings.find((b) => b.id === 'b-windmill')!.level).toBe(2);
  });

  it('supports worker assignment, active natural node gathering, and tilling new farm plots', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);

    // Assign worker to Windmill (2 -> 3) and unassign from Forge (3 -> 2)
    state = applyCommand(state, { type: 'ASSIGN_WORKER', buildingId: 'b-windmill', delta: 1 });
    expect(state.buildings.find((b) => b.id === 'b-windmill')!.assignedWorkers).toBe(3);
    state = applyCommand(state, { type: 'ASSIGN_WORKER', buildingId: 'b-forge', delta: -1 });
    expect(state.buildings.find((b) => b.id === 'b-forge')!.assignedWorkers).toBe(2);

    // Gather natural tree node & enforce 3-min cooldown
    const woodBefore = state.resources.wood;
    state = applyCommand(state, { type: 'GATHER_NODE', nodeId: 'n-tree-1', now: t0 });
    expect(state.resources.wood).toBe(woodBefore + 2);
    const sameState = applyCommand(state, { type: 'GATHER_NODE', nodeId: 'n-tree-1', now: t0 + 30_000 });
    expect(sameState.resources.wood).toBe(woodBefore + 2);

    // Add a new farm plot onto open land
    const plotsBefore = state.plots.length;
    state = applyCommand(state, { type: 'ADD_PLOT', gridX: 11, gridY: 11 });
    expect(state.plots.length).toBe(plotsBefore + 1);
  });

  it('forges Masterwork gear, sells items for gold, and collects livestock/orchards with level caps', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    state = {
      ...state,
      resources: { ...state.resources, wood: 300, stone: 200, gold: 300, iron: 60 },
    };

    // Forge a Masterwork Iron Shortsword (score 90)
    state = applyCommand(state, {
      type: 'COMPLETE_FORGE',
      blueprintId: 'iron_shortsword',
      score: 90,
      quench: 'oil',
      now: t0,
    });
    expect(state.inventory.length).toBe(1);
    expect(state.inventory[0].quality).toBe('masterwork');
    expect(state.forgeXp).toBeGreaterThan(0);

    // Sell forged item for gold
    const goldBefore = state.resources.gold;
    const itemId = state.inventory[0].id;
    const sellPrice = state.inventory[0].sellGold;
    state = applyCommand(state, { type: 'SELL_FORGED_ITEM', itemId });
    expect(state.inventory.length).toBe(0);
    expect(state.resources.gold).toBe(goldBefore + sellPrice);

    // Buy & place physical Apple Orchard on map, move it, & verify capped Chicken Coop collection
    state = applyCommand(state, {
      type: 'PLACE_HUSBANDRY',
      defId: 'apple_orchard',
      gridX: 11,
      gridY: 10,
      now: t0,
    });
    const orchard = state.husbandry.find((u) => u.defId === 'apple_orchard')!;
    expect(orchard).toBeDefined();
    expect(orchard.gridX).toBe(11);

    state = applyCommand(state, { type: 'MOVE_HUSBANDRY', unitId: orchard.id, gridX: 11, gridY: 9 });
    expect(state.husbandry.find((u) => u.id === orchard.id)!.gridY).toBe(9);

    const coop = state.husbandry.find((u) => u.id === 'h-coop-1')!;
    const capInfo = getHusbandryPending(coop, t0 + 10 * 3_600_000);
    expect(capInfo.isFull).toBe(true);
    expect(capInfo.pending).toBe(capInfo.cap);

    const foodBefore = state.resources.food;
    state = applyCommand(state, {
      type: 'COLLECT_HUSBANDRY',
      unitId: 'h-coop-1',
      now: t0 + 10 * 3_600_000,
    });
    expect(state.resources.food).toBe(foodBefore + capInfo.cap);
  });

  it('places new buildings, enforces unlocked territory bounds, and clears natural nodes', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    state = { ...state, resources: { ...state.resources, wood: 200, stone: 120, gold: 150 } };

    // Out-of-bounds placement is rejected by the engine
    const countBefore = state.buildings.length;
    state = applyCommand(state, {
      type: 'PLACE_BUILDING',
      buildingType: 'cottage',
      gridX: 0,
      gridY: 0,
      now: t0,
    });
    expect(state.buildings.length).toBe(countBefore);

    // Valid Cottage placement grows population cap
    const popBefore = state.population;
    state = applyCommand(state, {
      type: 'PLACE_BUILDING',
      buildingType: 'cottage',
      gridX: 11,
      gridY: 11,
      now: t0,
    });
    expect(state.buildings.length).toBe(countBefore + 1);
    // Complete Cottage construction -> population increases by +4
    state = simulateElapsed(state, t0 + 120_000);
    expect(state.population).toBeGreaterThan(popBefore);

    // Clearing a natural tree node removes it, awards Timber, and regrows over elapsed hours!
    const woodBefore = state.resources.wood;
    const nodesBefore = state.naturalNodes.length;
    state = applyCommand(state, { type: 'CLEAR_NODE', nodeId: 'n-tree-1' });
    expect(state.naturalNodes.length).toBe(nodesBefore - 1);
    expect(state.resources.wood).toBe(woodBefore + 8);

    // After 2 hours, wilderness regrows a fresh natural node
    const afterRegrow = simulateElapsed(state, t0 + 2 * 3_600_000);
    expect(afterRegrow.naturalNodes.length).toBeGreaterThan(state.naturalNodes.length);
  });

  it('handles Phase 2 Court outcomes, Tavern Dice, Artisanal crafting, Haggling, Wilds catches, and Winter Chills healing', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    state = { ...state, resources: { ...state.resources, food: 120, herbs: 30, gold: 150 } };

    // Artisanal crafting takes real time and waits in queue until manually claimed in Kitchen!
    state = applyCommand(state, { type: 'START_CRAFT_ARTISANAL', recipeId: 'ale', now: t0 });
    expect(state.craftingQueue.length).toBe(1);
    state = simulateElapsed(state, t0 + 360_000);
    expect(state.craftingQueue.length).toBe(1);
    expect(state.artisanal.ale).toBe(0);
    const aleJob = state.craftingQueue[0];
    state = applyCommand(state, { type: 'CLAIM_CRAFT_ARTISANAL', jobId: aleJob.id, now: t0 + 360_000 });
    expect(state.craftingQueue.length).toBe(0);
    expect(state.artisanal.ale).toBe(1);

    // Haggle sell crafted ale at 1.3x markup
    const goldBefore = state.resources.gold;
    state = applyCommand(state, { type: 'HAGGLE_SELL', kind: 'artisanal', id: 'ale', multiplier: 1.3 });
    expect(state.artisanal.ale).toBe(0);
    expect(state.resources.gold).toBeGreaterThan(goldBefore + 45);

    // Tavern dice & Wilds trophy catch
    state = applyCommand(state, { type: 'TAVERN_DICE_SETTLE', goldDelta: 40 });
    state = applyCommand(state, {
      type: 'CLAIM_WILDS_CATCH',
      resource: 'food',
      amount: 26,
      trophyName: 'Golden Sturgeon',
    });
    expect(state.trophiesCaught).toContain('Golden Sturgeon');

    // Winter chills from cold hearth + partial/full healing with herbs
    state = applyCommand(state, { type: 'SET_SEASON_OVERRIDE', season: 'winter' });
    state = simulateElapsed(state, t0 + 20 * 3_600_000);
    const sickBefore = state.sickVillagers;
    expect(sickBefore).toBeGreaterThan(0);
    state = applyCommand(state, { type: 'HEAL_VILLAGERS' });
    expect(state.sickVillagers).toBeLessThan(sickBefore);
  });

  it('supports Phase 2.5 Wilds gear upgrades, randomized Gold Caravan offers, and Petitioner lifecycle', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    state = {
      ...state,
      resources: { ...state.resources, wood: 300, gold: 400, iron: 60 },
    };
    expect(state.activePetitioner).not.toBeNull();
    expect(state.activeCaravan).not.toBeNull();
    expect(state.activeCaravan!.offers.length).toBe(4);

    // Purchase a randomized Caravan offer for Gold
    const firstOffer = state.activeCaravan!.offers[0];
    const stockBefore = firstOffer.stock;
    const goldBeforeOffer = state.resources.gold;
    state = applyCommand(state, { type: 'BUY_CARAVAN_OFFER', offerId: firstOffer.id });
    expect(state.resources.gold).toBe(goldBeforeOffer - firstOffer.priceGold);
    expect(state.activeCaravan!.offers[0].stock).toBe(stockBefore - 1);

    // Resolving a Court Petition clears activePetitioner and schedules the next visitor
    state = applyCommand(state, {
      type: 'RESOLVE_COURT_OUTCOME',
      resourceDelta: { gold: 15 },
      moraleDelta: 2,
      now: t0,
    });
    expect(state.activePetitioner).toBeNull();
    expect(state.nextPetitionerAt).toBeGreaterThan(t0);

    // Fishing rod upgrade + bait purchase & consumption
    expect(state.fishingGear.rodLevel).toBe(1);
    state = applyCommand(state, { type: 'UPGRADE_FISHING_ROD' });
    expect(state.fishingGear.rodLevel).toBe(2);
    const wormsBefore = state.fishingGear.worms;
    state = applyCommand(state, { type: 'BUY_BAIT', kind: 'worm', amount: 5 });
    expect(state.fishingGear.worms).toBe(wormsBefore + 5);
    state = applyCommand(state, { type: 'CONSUME_BAIT', kind: 'worm' });
    expect(state.fishingGear.worms).toBe(wormsBefore + 4);

    // Hunting bow upgrade + arrow purchase & consumption
    expect(state.huntingGear.bowLevel).toBe(1);
    state = applyCommand(state, { type: 'UPGRADE_HUNTING_BOW' });
    expect(state.huntingGear.bowLevel).toBe(2);
    const arrowsBefore = state.huntingGear.arrows;
    state = applyCommand(state, { type: 'BUY_ARROWS', amount: 6 });
    expect(state.huntingGear.arrows).toBe(arrowsBefore + 6);
    state = applyCommand(state, { type: 'CONSUME_ARROW' });
    expect(state.huntingGear.arrows).toBe(arrowsBefore + 5);
  });

  it('handles Settler Arrivals event (welcome, feast, cottage trigger, and housing cap)', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    expect(state.activeSettler).not.toBeNull();
    expect(state.population).toBe(16);

    // Welcoming initial settlers fills the 2 open Keep beds (16 -> 18) and grants arrival gift
    const woodBefore = state.resources.wood;
    state = applyCommand(state, { type: 'RESOLVE_SETTLER_ARRIVAL', action: 'welcome', now: t0 });
    expect(state.activeSettler).toBeNull();
    expect(state.population).toBe(18);
    expect(state.resources.wood).toBeGreaterThan(woodBefore);

    // Duplicate resolve is a safe no-op
    const afterDup = applyCommand(state, { type: 'RESOLVE_SETTLER_ARRIVAL', action: 'welcome', now: t0 });
    expect(afterDup.population).toBe(18);

    // Building & finishing a Peasant Cottage adds +2 immediate villagers AND spawns a new Settler Arrival!
    state = { ...state, resources: { ...state.resources, wood: 200, stone: 120, gold: 150, food: 80, firewood: 40 } };
    state = applyCommand(state, { type: 'PLACE_BUILDING', buildingType: 'cottage', gridX: 11, gridY: 11, now: t0 });
    state = simulateElapsed(state, t0 + 180_000);
    expect(state.population).toBe(20);
    expect(state.activeSettler).not.toBeNull();

    // Hosting a Welcome Hearth Feast deducts food/firewood and fills remaining cottage beds (20 -> 22)
    const foodBefore = state.resources.food;
    state = applyCommand(state, { type: 'RESOLVE_SETTLER_ARRIVAL', action: 'feast', now: t0 + 180_000 });
    expect(state.activeSettler).toBeNull();
    expect(state.population).toBe(22);
    expect(state.resources.food).toBeLessThan(foodBefore + 10);
  });

  it('drains passive villager food upkeep and supports Phase 3 Heroes, Armory Gear, Delves, Expeditions, Watchtowers, and Bandit Raids', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);

    // Passive food upkeep is reported in Food breakdown
    const foodBd = getPassiveRatesBreakdown(state, 'food', t0);
    expect(foodBd.upkeepPerHour).toBeCloseTo(getFoodUpkeepPerHour(state.population), 2);

    // Recruit Brynja, forge a Shortsword, and equip it to Sir Aldous
    state = {
      ...state,
      resources: { ...state.resources, wood: 300, stone: 250, gold: 400, iron: 80, food: 180 },
    };
    state = applyCommand(state, { type: 'RECRUIT_HERO', heroDefId: 'brynja_tracker' });
    expect(state.heroes.length).toBe(2);

    state = applyCommand(state, {
      type: 'COMPLETE_FORGE',
      blueprintId: 'iron_shortsword',
      score: 88,
      quench: 'water',
      now: t0,
    });
    const sword = state.inventory[0];
    const aldousBefore = getHeroPower(state.heroes[0]);
    state = applyCommand(state, { type: 'EQUIP_ITEM', heroId: 'hero-sir_aldous', itemId: sword.id });
    expect(state.inventory.length).toBe(0);
    expect(getHeroPower(state.heroes[0])).toBeGreaterThan(aldousBefore);

    // Start & complete a rare Frontier Delve with chosen squad -> removes delve from board, applies per-hero cooldown, persistent HP, & loot
    const foodBeforeDelve = state.resources.food;
    const goldBeforeDelve = state.resources.gold;
    expect(state.availableDelveIds).toContain('pine_den');
    state = applyCommand(state, {
      type: 'START_DELVE',
      delveId: 'pine_den',
      heroIds: ['hero-sir_aldous'],
      now: t0,
    });
    expect(state.resources.food).toBe(foodBeforeDelve - 22);
    expect(state.availableDelveIds).not.toContain('pine_den');
    expect(state.heroes[0].cooldownUntil).toBeGreaterThan(t0);
    // Sir Aldous is resting, so sending him again is blocked — but Brynja is STILL free!
    const spamAttempt = applyCommand(state, {
      type: 'START_DELVE',
      delveId: 'pine_den',
      heroIds: ['hero-sir_aldous'],
      now: t0 + 10_000,
    });
    expect(spamAttempt.resources.food).toBe(state.resources.food);
    state = applyCommand(state, {
      type: 'COMPLETE_DELVE',
      delveId: 'pine_den',
      heroIds: ['hero-sir_aldous'],
      victory: true,
      hpRemainingRatio: 0.6,
      now: t0 + 10_000,
    });
    expect(state.resources.gold).toBeGreaterThan(goldBeforeDelve);
    expect(state.heroes[0].titles).toContain('Wolfbane');
    expect(state.heroes[0].hp).toBeLessThan(state.heroes[0].maxHp);

    // Healing hero restores full HP
    state = { ...state, resources: { ...state.resources, herbs: 20, food: 120 } };
    state = applyCommand(state, { type: 'HEAL_HERO', heroId: 'hero-sir_aldous' });
    expect(state.heroes[0].hp).toBe(state.heroes[0].maxHp);

    // Place & finish a Border Watchtower -> boosts Realm Defense Power
    const defBefore = getRealmDefensePower(state).total;
    state = applyCommand(state, {
      type: 'PLACE_BUILDING',
      buildingType: 'watchtower',
      gridX: 11,
      gridY: 11,
      now: t0,
    });
    state = simulateElapsed(state, t0 + 200_000);
    expect(getRealmDefensePower(state).total).toBeGreaterThan(defBefore);

    // Dispatch & claim a randomized rotating World Map Expedition -> offer disappears & hero rests after claim
    const firstOffer = state.availableExpeditions![0];
    const offersCountBefore = state.availableExpeditions!.length;
    state = applyCommand(state, {
      type: 'START_EXPEDITION',
      regionId: firstOffer.id,
      heroIds: ['hero-brynja_tracker'],
      now: t0 + 200_000,
    });
    expect(state.expeditions.length).toBe(1);
    expect(state.availableExpeditions!.length).toBe(offersCountBefore - 1);
    const expJob = state.expeditions[0];
    state = applyCommand(state, {
      type: 'CLAIM_EXPEDITION',
      jobId: expJob.id,
      now: expJob.endsAt + 1000,
    });
    expect(state.expeditions.length).toBe(0);
    const brynjaAfter = state.heroes.find((h) => h.id === 'hero-brynja_tracker')!;
    expect(brynjaAfter.cooldownUntil).toBeGreaterThan(expJob.endsAt);

    // Bandit War spawns unannounced, can be Scouted (15g + 5f), Engaged (45s active battle), and logged in raidHistory!
    const raidedState = simulateElapsed(state, state.nextRaidAt + 1000);
    const activeRaid = raidedState.pendingRaids.find((r) => !r.resolved)!;
    expect(activeRaid).toBeDefined();
    expect(activeRaid.scouted).toBe(false);
    const scoutedState = applyCommand(raidedState, { type: 'SCOUT_RAID', raidId: activeRaid.id });
    expect(scoutedState.pendingRaids.find((r) => r.id === activeRaid.id)!.scouted).toBe(true);
    const fightingState = applyCommand(scoutedState, {
      type: 'ENGAGE_RAID',
      raidId: activeRaid.id,
      now: scoutedState.lastTickAt,
    });
    const fightingRaid = fightingState.pendingRaids.find((r) => r.id === activeRaid.id)!;
    expect(fightingRaid.phase).toBe('fighting');
    const afterWar = simulateElapsed(fightingState, (fightingRaid.battleEndsAt ?? 0) + 1000);
    expect(afterWar.lastRaidReport).not.toBeNull();
    expect(afterWar.raidHistory!.length).toBeGreaterThan(0);
  });

  it('Milestone 1: Barracks multi-tier class caps, Training Grounds research, Infirmary healing & diverse Army battle', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    state.resources = { wood: 2000, stone: 2000, food: 2000, gold: 2000, iron: 2000, firewood: 500, herbs: 200 };
    // Add built Barracks Lv.2 (cap 35/class), Training Grounds Lv.2, and Field Infirmary Lv.1
    state.buildings.push(
      { id: 'b-bar', type: 'barracks', gridX: 9, gridY: 10, level: 2, construction: null, assignedWorkers: 0 },
      { id: 'b-tg', type: 'training_grounds', gridX: 10, gridY: 10, level: 2, construction: null, assignedWorkers: 0 },
      { id: 'b-inf', type: 'infirmary', gridX: 11, gridY: 10, level: 1, construction: null, assignedWorkers: 0 },
    );
    expect(getBarracksCapPerClass(state.buildings)).toBe(35);

    // Research Archers Tier 2 & finish via offline tick
    state = applyCommand(state, { type: 'START_SOLDIER_RESEARCH', soldierClass: 'archers', now: t0 });
    expect(state.army?.tierResearch?.targetTier).toBe(2);
    state = simulateElapsed(state, t0 + 400_000);
    expect(state.army?.unlockedTiers.archers).toBe(2);

    // Recruit BOTH Tier 1 (10) and Tier 2 (12) Archers sharing the same 32 Archer cap!
    state = applyCommand(state, { type: 'RECRUIT_SOLDIERS', soldierClass: 'archers', tier: 1, count: 10, now: t0 + 400_000 });
    state = applyCommand(state, { type: 'RECRUIT_SOLDIERS', soldierClass: 'archers', tier: 2, count: 12, now: t0 + 400_000 });
    state = simulateElapsed(state, t0 + 2_000_000);
    expect(state.army?.garrison.archers[0]).toBe(10);
    expect(state.army?.garrison.archers[1]).toBe(12);

    // Verify balanced multi-class army + siege outperforms mono-class spam against a fortified enemy
    const diverse = createEmptyArmyState().garrison;
    diverse.footmen[0] = 8;
    diverse.pikemen[0] = 8;
    diverse.archers[0] = 8;
    diverse.cavalry[0] = 6;
    diverse.siege[0] = 4;

    const defender = createEmptyArmyState().garrison;
    defender.footmen[0] = 10;
    defender.cavalry[0] = 8;
    defender.archers[0] = 8;

    const res = resolveArmyBattle(diverse, defender, 85, 60);
    expect(res.victory).toBe(true);
    expect(res.siegeBreachPct).toBe(100);
  });

  it('Milestone 2: 15-territory Conquest, Ruin Clearing, Multi-City Switching, Villager Transfer & Building Repair', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialState(t0);
    expect(state.conquest?.territories.length).toBe(15);

    // Find an adjacent enemy territory directly bordering our random home territory
    const home = state.conquest!.territories.find((t) => t.id === state.conquest!.homeTerritoryId)!;
    const adjEnemyId = home.neighbors[0];

    // Give ourselves a strong diverse army, scout first, then launch a 5h+ conquest war
    const army = createEmptyArmyState();
    army.garrison.footmen[3] = 40;
    army.garrison.pikemen[3] = 35;
    army.garrison.archers[3] = 35;
    army.garrison.crossbowmen[3] = 25;
    army.garrison.cavalry[3] = 30;
    army.garrison.siege[3] = 15;
    state.army = army;

    state = applyCommand(state, {
      type: 'SEND_CONQUEST_SCOUT',
      targetTerritoryId: adjEnemyId,
      now: t0,
    });
    expect(state.conquest?.activeScoutMission?.targetTerritoryId).toBe(adjEnemyId);
    // Cannot attack before scouting completes
    state = applyCommand(state, {
      type: 'LAUNCH_CONQUEST_WAR',
      targetTerritoryId: adjEnemyId,
      sentSoldiers: army.garrison,
      now: t0,
    });
    expect(state.conquest?.activeConquestWar).toBeNull();

    // Fast-forward 1h so scouting completes
    state = simulateElapsed(state, t0 + 3_600_000);
    expect(state.conquest!.territories.find((t) => t.id === adjEnemyId)!.scouted).toBe(true);

    const tLaunch = t0 + 3_600_000;
    state = applyCommand(state, {
      type: 'LAUNCH_CONQUEST_WAR',
      targetTerritoryId: adjEnemyId,
      sentSoldiers: army.garrison,
      now: tLaunch,
    });
    expect(state.conquest?.activeConquestWar?.targetTerritoryId).toBe(adjEnemyId);

    // Fast-forward 9 hours -> war resolves in victory, territory becomes 'ruins', Big Wars unlocked!
    state = simulateElapsed(state, tLaunch + 9 * 3_600_000);
    const conqueredTerr = state.conquest!.territories.find((t) => t.id === adjEnemyId)!;
    expect(conqueredTerr.status).toBe('ruins');
    expect(state.conquest?.nextBigWarAt).not.toBeNull();

    // Dispatch 4 idle villagers to clear ruins -> fast-forward 2h -> fresh empty city unlocked!
    state.population = 24;
    state = applyCommand(state, {
      type: 'DISPATCH_RUIN_CLEARERS',
      territoryId: adjEnemyId,
      villagersCount: 4,
      now: tLaunch + 9 * 3_600_000,
    });
    state = simulateElapsed(state, tLaunch + 11 * 3_600_000);
    expect(state.conquest!.territories.find((t) => t.id === adjEnemyId)!.status).toBe('owned');
    expect(state.conquest!.cities[adjEnemyId]).toBeDefined();

    // Switch to the new city & verify fresh Lv.1 Keep
    state = applyCommand(state, { type: 'SWITCH_CITY', territoryId: adjEnemyId });
    expect(state.conquest?.activeCityId).toBe(adjEnemyId);
    expect(state.buildings.length).toBe(1);

    // Verify damaged building restoration pulls workers off working buildings if needed
    state.buildings[0].damaged = true;
    state = applyCommand(state, {
      type: 'START_BUILDING_REPAIR',
      buildingId: state.buildings[0].id,
      now: tLaunch + 11 * 3_600_000,
    });
    expect(state.buildings[0].repairJob).not.toBeNull();
    state = simulateElapsed(state, tLaunch + 12 * 3_600_000);
    expect(state.buildings[0].damaged).toBe(false);
  });
});
