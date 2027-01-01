import { SOLDIER_CLASSES, SOLDIER_CLASS_ORDER } from './catalog';
import type { ArmyState, BuildingInstance, SoldierClass, TierCounts } from './types';

export function emptyTierCounts(): TierCounts {
  return [0, 0, 0, 0, 0];
}

export function createEmptyArmyState(): ArmyState {
  return {
    garrison: {
      footmen: emptyTierCounts(),
      pikemen: emptyTierCounts(),
      archers: emptyTierCounts(),
      crossbowmen: emptyTierCounts(),
      cavalry: emptyTierCounts(),
      siege: emptyTierCounts(),
    },
    wounded: {
      footmen: emptyTierCounts(),
      pikemen: emptyTierCounts(),
      archers: emptyTierCounts(),
      crossbowmen: emptyTierCounts(),
      cavalry: emptyTierCounts(),
      siege: emptyTierCounts(),
    },
    unlockedTiers: {
      footmen: 1,
      pikemen: 1,
      archers: 1,
      crossbowmen: 1,
      cavalry: 1,
      siege: 1,
    },
    recruitQueue: [],
    tierResearch: null,
    morale: 75,
    lastAttractionAt: 0,
    infirmaryHealProgress: 0,
  };
}

/** Per-class barracks cap shared across all 5 tiers (Lv.1=25, Lv.2=35, Lv.3=45, Lv.4=55, Lv.5=65 — clean multiples of 5!). */
export function getBarracksCapPerClass(buildings: BuildingInstance[]): number {
  let cap = 0;
  for (const b of buildings) {
    if (b.type === 'barracks' && !b.construction) {
      cap += 15 + b.level * 10;
    }
  }
  return cap;
}

/** Max soldier tier researchable based on Training Grounds level (0 if not built -> only Tier 1). */
export function getTrainingGroundsLevel(buildings: BuildingInstance[]): number {
  const tg = buildings.find((b) => b.type === 'training_grounds' && !b.construction);
  return tg ? tg.level : 0;
}

export function getInfirmaryLevel(buildings: BuildingInstance[]): number {
  const inf = buildings.find((b) => b.type === 'infirmary' && !b.construction);
  return inf ? inf.level : 0;
}

export function getInfirmaryHealRatePerHour(buildings: BuildingInstance[]): number {
  const lv = getInfirmaryLevel(buildings);
  return lv > 0 ? 6 + lv * 4 : 0;
}

export function getClassHealthyCount(army: ArmyState, cls: SoldierClass): number {
  return army.garrison[cls].reduce((s, n) => s + n, 0);
}

export function getClassWoundedCount(army: ArmyState, cls: SoldierClass): number {
  return army.wounded[cls].reduce((s, n) => s + n, 0);
}

export function getClassQueuedCount(army: ArmyState, cls: SoldierClass): number {
  return army.recruitQueue
    .filter((j) => j.soldierClass === cls)
    .reduce((s, j) => s + j.count, 0);
}

export function getClassUsedSpots(army: ArmyState, cls: SoldierClass): number {
  return (
    getClassHealthyCount(army, cls) +
    getClassWoundedCount(army, cls) +
    getClassQueuedCount(army, cls)
  );
}

export function getTotalHealthySoldiers(army: ArmyState): number {
  return SOLDIER_CLASS_ORDER.reduce((sum, cls) => sum + getClassHealthyCount(army, cls), 0);
}

export function getTotalWoundedSoldiers(army: ArmyState): number {
  return SOLDIER_CLASS_ORDER.reduce((sum, cls) => sum + getClassWoundedCount(army, cls), 0);
}

export function getArmyUpkeepPerHour(army: ArmyState): { food: number; gold: number } {
  let food = 0;
  let gold = 0;
  for (const cls of SOLDIER_CLASS_ORDER) {
    const def = SOLDIER_CLASSES[cls];
    for (let t = 0; t < 5; t++) {
      const count = army.garrison[cls][t] + army.wounded[cls][t];
      if (count <= 0) continue;
      food += count * def.tiers[t].foodUpkeepPerHr;
      gold += count * def.tiers[t].goldUpkeepPerHr;
    }
  }
  return { food, gold };
}

export interface ArmySummary {
  totalHealthy: number;
  totalWounded: number;
  attack: number;
  defense: number;
  siegePower: number;
  activeClasses: number;
  diversityMult: number;
  effectivePower: number;
}

export function getArmyStatsSummary(
  garrison: Record<SoldierClass, TierCounts>,
  morale = 75,
  wounded?: Record<SoldierClass, TierCounts>,
): ArmySummary {
  let totalHealthy = 0;
  let totalWounded = 0;
  let attack = 0;
  let defense = 0;
  let siegePower = 0;
  let activeClasses = 0;

  for (const cls of SOLDIER_CLASS_ORDER) {
    const def = SOLDIER_CLASSES[cls];
    let clsCount = 0;
    for (let t = 0; t < 5; t++) {
      const c = garrison[cls][t] ?? 0;
      const w = wounded ? (wounded[cls][t] ?? 0) : 0;
      totalWounded += w;
      if (c <= 0) continue;
      clsCount += c;
      totalHealthy += c;
      attack += c * def.tiers[t].attack;
      defense += c * def.tiers[t].defense;
      siegePower += c * def.tiers[t].siegePower;
    }
    if (clsCount > 0) activeClasses++;
  }

  // Army diversity cohesion: mono-class armies suffer a -15% penalty; balanced 6-class armies earn +25%!
  const diversityTable = [1, 0.85, 1.0, 1.08, 1.15, 1.2, 1.25];
  const diversityMult = diversityTable[Math.min(6, activeClasses)];
  const moraleMult = 0.78 + (Math.max(0, Math.min(100, morale)) / 100) * 0.32;
  const effectivePower = Math.round((attack * 0.55 + defense * 0.45 + siegePower * 0.35) * diversityMult * moraleMult);

  return {
    totalHealthy,
    totalWounded,
    attack,
    defense,
    siegePower,
    activeClasses,
    diversityMult,
    effectivePower,
  };
}

export interface ArmyBattleResult {
  victory: boolean;
  attackerEffective: number;
  defenderEffective: number;
  attackerSurvivors: Record<SoldierClass, TierCounts>;
  attackerWounded: Record<SoldierClass, TierCounts>;
  attackerKilled: number;
  counterBonusPct: number;
  siegeBreachPct: number;
}

/**
 * Balanced 6-Class Rock-Paper-Scissors + Siege + Diversity Army Combat Resolver!
 * Never lets a single mono-unit stack steamroll a diverse garrison.
 */
export function resolveArmyBattle(
  attacker: Record<SoldierClass, TierCounts>,
  defender: Record<SoldierClass, TierCounts>,
  attackerMorale: number,
  defenderFortification: number,
): ArmyBattleResult {
  const atkSum = getArmyStatsSummary(attacker, attackerMorale);
  const defSum = getArmyStatsSummary(defender, 80);

  // 1. Class-vs-class counter weighting based on opposing army's share
  let atkCounterScore = 0;
  let defCounterScore = 0;
  const totalDefUnits = Math.max(1, defSum.totalHealthy);
  const totalAtkUnits = Math.max(1, atkSum.totalHealthy);

  for (const cls of SOLDIER_CLASS_ORDER) {
    const defSpec = SOLDIER_CLASSES[cls];
    const atkClsCount = attacker[cls].reduce((s, n) => s + n, 0);
    const defClsCount = defender[cls].reduce((s, n) => s + n, 0);

    if (atkClsCount > 0) {
      let counteredEnemyUnits = 0;
      for (const targetCls of defSpec.counters) {
        counteredEnemyUnits += defender[targetCls].reduce((s, n) => s + n, 0);
      }
      atkCounterScore += (atkClsCount / totalAtkUnits) * (counteredEnemyUnits / totalDefUnits) * 0.45;
    }
    if (defClsCount > 0) {
      let counteredEnemyUnits = 0;
      for (const targetCls of defSpec.counters) {
        counteredEnemyUnits += attacker[targetCls].reduce((s, n) => s + n, 0);
      }
      defCounterScore += (defClsCount / totalDefUnits) * (counteredEnemyUnits / totalAtkUnits) * 0.45;
    }
  }

  // 2. Fortification & Siege Breach: walls boost defender up to +45% unless attacker brings Siege Engineers!
  const wallReq = Math.max(1, defenderFortification);
  const breachRatio = Math.min(1, atkSum.siegePower / wallReq);
  const remainingWallBonus = (1 - breachRatio) * 0.45;

  const attackerEffective = Math.round(atkSum.effectivePower * (1 + atkCounterScore));
  const defenderEffective = Math.round(
    defSum.effectivePower * (1 + defCounterScore) * (1 + remainingWallBonus),
  );
  const victory = attackerEffective >= defenderEffective && atkSum.totalHealthy > 0;

  // 3. Casualty & Wounded distribution (losers suffer heavy losses; winners lose proportionally to closeness)
  const ratio = attackerEffective / Math.max(1, defenderEffective);
  const lossRate = victory
    ? Math.max(0.08, Math.min(0.48, 0.42 / Math.max(0.8, ratio)))
    : Math.max(0.55, Math.min(0.92, 0.85 - ratio * 0.25));

  const attackerSurvivors = createEmptyArmyState().garrison;
  const attackerWounded = createEmptyArmyState().wounded;
  let attackerKilled = 0;

  // Deterministic per-battle LCG so each soldier class gets varied, realistic casualties (not all identical 2s & 3s!)
  let rng = Math.abs(attackerEffective * 31 + defenderEffective * 17 + totalAtkUnits * 13 + 7919) >>> 0;
  const nextRand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };

  for (const cls of SOLDIER_CLASS_ORDER) {
    // Each class rolls its own battle luck factor (0.45x .. 1.6x) & wounded split (42% .. 76%)
    const clsJitter = 0.45 + nextRand() * 1.15;
    const clsWoundShare = 0.42 + nextRand() * 0.34;
    for (let t = 0; t < 5; t++) {
      const count = attacker[cls][t];
      if (count <= 0) continue;
      const effRate = Math.max(0.03, Math.min(0.95, lossRate * clsJitter));
      const casualties = Math.min(count, Math.round(count * effRate));
      const wounded = Math.min(casualties, Math.round(casualties * clsWoundShare));
      const dead = casualties - wounded;
      attackerSurvivors[cls][t] = count - casualties;
      attackerWounded[cls][t] = wounded;
      attackerKilled += dead;
    }
  }

  return {
    victory,
    attackerEffective,
    defenderEffective,
    attackerSurvivors,
    attackerWounded,
    attackerKilled,
    counterBonusPct: Math.round((atkCounterScore - defCounterScore) * 100),
    siegeBreachPct: Math.round(breachRatio * 100),
  };
}
