export type ResourceKind = "gold" | "elixir";

export type ResourceAmount = {
  kind: ResourceKind;
  amount: number;
};

export type GridPoint = {
  x: number;
  y: number;
};

export type BuildingCategory = "core" | "defense" | "resource" | "utility" | "wall";

export type BuildingClass = "production" | "defense" | "storage" | "wall";

export type BuildingType = {
  id: string;
  displayName: string;
  description: string;
  category: BuildingCategory;
  buildingClass: BuildingClass;
  footprint: { w: number; h: number };
  maxHp: number;
  assetKey: string;
  levelAssetKeys?: Record<string, string>;
  ruinedAssetKey?: string;
  buildCost: ResourceAmount[];
  requiredCoreLevel: number;
  requiredPlayerLevel: number;
  range?: number;
  damage?: number;
  attackIntervalTicks?: number;
  attackType?: "none" | "single" | "beam" | "splash";
  stores?: ResourceKind;
  productionPerMinute?: number;
  storageCapacity?: number;
};

export type TroopType = {
  id: string;
  displayName: string;
  description: string;
  housing: number;
  maxHp: number;
  moveSpeedTilesPerSecond: number;
  attackDamage: number;
  attackRange: number;
  attackIntervalTicks: number;
  unlockRequiredBarracksLevel: number;
  unitType: "ground" | "air";
  targetPriority: BuildingCategory[];
  assetKey: string;
};

export type EffectiveBuildingStats = {
  maxHp: number;
  productionPerMinute?: number;
  storageCapacity?: number;
};

export type EffectiveTroopStats = {
  maxHp: number;
  attackDamage: number;
};

export type CampaignLevel = {
  id: string;
  displayName: string;
  description: string;
  order: number;
  difficulty: "easy" | "normal" | "hard" | "elite";
  mapPosition: { x: number; y: number };
  enemyBase: BaseLayout;
  startingArmy: ArmyItem[];
  firstClearRewards: ResourceAmount[];
  repeatRewards: ResourceAmount[];
};

export type EconomyConfig = {
  ticksPerSecond: number;
  battleSeconds: number;
  defenderLootPercent: number;
  lootDestructionWeight: number;
  lootStarWeight: number;
  startingResources: ResourceAmount[];
  startingArmy: ArmyItem[];
  startingTroopQuota: number;
  maxTroopQuota: number;
  troopQuotaRecoverPerMinute: number;
};

export type AssetManifest = {
  sprites: Record<string, string>;
  audio: Record<string, string>;
};

export type BuildingProgressionRule = {
  buildRequiredLevel: number;
  buildRequiredPlayerLevel: number;
  levelCosts: Record<
    string,
    {
      gold: number;
      elixir: number;
    }
  >;
};

export type BuildingLimitConfig = {
  byCoreLevel: Record<string, Record<string, number>>;
};

export type ProgressionConfig = {
  buildings: Record<string, BuildingProgressionRule>;
};

export type ContentBundle = {
  version: string;
  buildings: BuildingType[];
  troops: TroopType[];
  campaignLevels: CampaignLevel[];
  economy: EconomyConfig;
  assets: AssetManifest;
  buildingLimits: BuildingLimitConfig;
  progression: ProgressionConfig;
};

export type BuildingInstance = {
  id: string;
  typeId: string;
  level: number;
  x: number;
  y: number;
  rotation?: 0 | 90 | 180 | 270;
};

export type BaseLayout = {
  id: string;
  ownerId: string;
  width: number;
  height: number;
  buildings: BuildingInstance[];
};

export type BaseSnapshot = BaseLayout & {
  snapshotId: string;
  createdAt: string;
  contentVersion: string;
};

export type ArmyItem = {
  troopTypeId: string;
  count: number;
};

export type ArmyUpdatePayload = {
  army: ArmyItem[];
};

export type DeploymentEvent = {
  tick: number;
  troopTypeId: string;
  x: number;
  y: number;
  count: number;
};

export type BattleMode = "campaign" | "pvp";

export type BattleStartPayload = {
  battleId: string;
  mode: BattleMode;
  seed: string;
  contentVersion: string;
  maxTicks: number;
  maxHousing: number;
  coreLevel: number;
  barracksLevel: number;
  troopLevels: Record<string, number>;
  base: BaseSnapshot;
  army: ArmyItem[];
  lootAvailable: ResourceAmount[];
  lootPool: ResourceAmount[];
};

export type BattleSubmitPayload = {
  battleId: string;
  events: DeploymentEvent[];
};

export type BattleResult = {
  battleId: string;
  winner: "attacker" | "defender" | "timeout";
  destructionPercent: number;
  stars: number;
  loot: ResourceAmount[];
  deployedHousing: number;
  survivingTroops: ArmyItem[];
  destroyedBuildingIds: string[];
  finalState?: BattleStateSnapshot;
  simEvents?: BattleSimEvent[];
};

export type BattleEndReason = "army_depleted" | "time_expired" | "enemy_destroyed";

export type BattleLiveStats = {
  elapsedSeconds: number;
  remainingSeconds: number;
  destructionPercent: number;
  stars: number;
  destroyedBuildingCount: number;
  totalBuildingCount: number;
  deployedTroopCount: number;
  remainingTroopCount: number;
  activeTroopCount: number;
  totalTroopCount: number;
  ended: boolean;
  endReason?: BattleEndReason;
};

export type BattleBuildingStatus = "standing" | "ruined";

export type BattleTroopStatus = "alive" | "dead";

export type BattleBuildingState = {
  id: string;
  typeId: string;
  category: BuildingCategory;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  status: BattleBuildingStatus;
  assetKey: string;
  ruinedAssetKey?: string;
};

export type BattleTroopState = {
  id: string;
  typeId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  status: BattleTroopStatus;
  targetBuildingId?: string;
};

export type BattleStateSnapshot = {
  tick: number;
  buildings: BattleBuildingState[];
  troops: BattleTroopState[];
};

export type BattleSimEvent =
  | {
      kind: "troop_deployed";
      tick: number;
      troopId: string;
      troopTypeId: string;
      x: number;
      y: number;
      hp: number;
      maxHp: number;
    }
  | {
      kind: "troop_target_changed";
      tick: number;
      troopId: string;
      targetBuildingId?: string;
    }
  | {
      kind: "troop_moved";
      tick: number;
      troopId: string;
      x: number;
      y: number;
      targetBuildingId: string;
    }
  | {
      kind: "troop_attack";
      tick: number;
      troopId: string;
      buildingId: string;
      damage: number;
      buildingHp: number;
    }
  | {
      kind: "building_attack";
      tick: number;
      buildingId: string;
      troopId: string;
      damage: number;
      troopHp: number;
    }
  | {
      kind: "building_ruined";
      tick: number;
      buildingId: string;
      typeId: string;
      ruinedAssetKey?: string;
    }
  | {
      kind: "troop_died";
      tick: number;
      troopId: string;
      troopTypeId: string;
    }
  | {
      kind: "battle_ended";
      tick: number;
      winner: BattleResult["winner"];
      destructionPercent: number;
      stars: number;
    };

export type PlayerState = {
  id: string;
  name: string;
  level: number;
  meritPoints: number;
  shieldExpiresAt?: string;
  troopQuota: {
    current: number;
    max: number;
    recoverPerMinute: number;
    updatedAt: string;
  };
  resources: ResourceAmount[];
  resourcesUpdatedAt: string;
  army: ArmyItem[];
  troopLevels: Record<string, number>;
  base: BaseLayout;
};

export type BattleReport = {
  battleId: string;
  mode: BattleMode;
  attackerId: string;
  defenderId: string;
  createdAt: string;
  result: BattleResult;
  events: DeploymentEvent[];
};

export type ResourceLedgerEntry = {
  id: string;
  playerId: string;
  reason: "campaign_reward" | "pvp_loot" | "building_build" | "building_upgrade" | "troop_upgrade" | "system";
  battleId?: string;
  deltas: ResourceAmount[];
  createdAt: string;
};

export const MAX_BUILDING_LEVEL = 5;
export const MAX_TROOP_LEVEL = 5;
export const BUILDING_LEVEL_STAT_MULTIPLIER = 1.1;
export const TROOP_LEVEL_STAT_MULTIPLIER = 1.1;

export function normalizeLevel(level: number, maxLevel = MAX_BUILDING_LEVEL): number {
  if (!Number.isFinite(level)) {
    return 1;
  }
  return Math.max(1, Math.min(maxLevel, Math.floor(level)));
}

export function getBuildingAssetKey(type: BuildingType, level: number): string {
  const normalized = normalizeLevel(level, MAX_BUILDING_LEVEL);
  return type.levelAssetKeys?.[String(normalized)] ?? type.assetKey;
}

export function getBuildingEffectiveStats(type: BuildingType, level: number): EffectiveBuildingStats {
  const multiplier = Math.pow(BUILDING_LEVEL_STAT_MULTIPLIER, normalizeLevel(level, MAX_BUILDING_LEVEL) - 1);
  return {
    maxHp: Math.round(type.maxHp * multiplier),
    productionPerMinute:
      type.productionPerMinute === undefined ? undefined : Math.round(type.productionPerMinute * multiplier),
    storageCapacity:
      type.storageCapacity === undefined ? undefined : Math.round(type.storageCapacity * multiplier)
  };
}

export function getTroopEffectiveStats(type: TroopType, level: number): EffectiveTroopStats {
  const multiplier = Math.pow(TROOP_LEVEL_STAT_MULTIPLIER, normalizeLevel(level, MAX_TROOP_LEVEL) - 1);
  return {
    maxHp: Math.round(type.maxHp * multiplier),
    attackDamage: Math.round(type.attackDamage * multiplier)
  };
}

export function getEffectiveTroopType(type: TroopType, level: number): TroopType {
  const stats = getTroopEffectiveStats(type, level);
  return {
    ...type,
    maxHp: stats.maxHp,
    attackDamage: stats.attackDamage
  };
}
