import type {
  AssetManifest,
  BaseLayout,
  BuildingInstance,
  BuildingType,
  CampaignLevel,
  ContentBundle,
  EconomyConfig,
  ResourceAmount,
  TroopType
} from "@fabclan/shared";
import { buildingLimits } from "./building-count-limits";

export const CONTENT_VERSION = "dev-2026-05-13";

function buildingLevelAssets(typeId: string): Record<string, string> {
  return {
    "1": `building.${typeId}.level-1`,
    "2": `building.${typeId}.level-2`,
    "3": `building.${typeId}.level-3`,
    "4": `building.${typeId}.level-4`,
    "5": `building.${typeId}.level-5`
  };
}

function buildingLevelSprites(typeId: string): Record<string, string> {
  return {
    [`building.${typeId}`]: `/assets/buildings/${typeId}-level-1.png`,
    [`building.${typeId}.level-1`]: `/assets/buildings/${typeId}-level-1.png`,
    [`building.${typeId}.level-2`]: `/assets/buildings/${typeId}-level-2.png`,
    [`building.${typeId}.level-3`]: `/assets/buildings/${typeId}-level-3.png`,
    [`building.${typeId}.level-4`]: `/assets/buildings/${typeId}-level-4.png`,
    [`building.${typeId}.level-5`]: `/assets/buildings/${typeId}-level-5.png`
  };
}

export const buildings: BuildingType[] = [
  {
    id: "core",
    displayName: "议事大殿",
    description: "据点核心建筑。战斗中摧毁大殿可获得一颗星。",
    category: "core",
    buildingClass: "production",
    footprint: { w: 4, h: 4 },
    maxHp: 1500,
    assetKey: "building.core",
    levelAssetKeys: buildingLevelAssets("core"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 0 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none"
  },
  {
    id: "cannon",
    displayName: "火炮台",
    description: "单体防御建筑，射速稳定，适合压制地面进攻部队。",
    category: "defense",
    buildingClass: "defense",
    footprint: { w: 3, h: 3 },
    maxHp: 650,
    range: 5,
    damage: 40,
    attackIntervalTicks: 12,
    assetKey: "building.cannon",
    levelAssetKeys: buildingLevelAssets("cannon"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 220 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "single"
  },
  {
    id: "laser-tower",
    displayName: "雷符塔",
    description: "以道门雷符释放连续雷光的高速防御塔。",
    category: "defense",
    buildingClass: "defense",
    footprint: { w: 3, h: 3 },
    maxHp: 520,
    range: 5.8,
    damage: 30,
    attackIntervalTicks: 6,
    assetKey: "building.laser-tower",
    levelAssetKeys: buildingLevelAssets("laser-tower"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 320 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 2,
    attackType: "beam"
  },
  {
    id: "arrow-tower",
    displayName: "箭楼",
    description: "射程较远的守备箭楼，可持续覆盖战阵外围。",
    category: "defense",
    buildingClass: "defense",
    footprint: { w: 3, h: 3 },
    maxHp: 720,
    range: 6.2,
    damage: 26,
    attackIntervalTicks: 8,
    assetKey: "building.arrow-tower",
    levelAssetKeys: buildingLevelAssets("arrow-tower"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 280 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "single"
  },
  {
    id: "catapult",
    displayName: "投石阵地",
    description: "重型防御建筑，攻击间隔较长，但单次伤害很高。",
    category: "defense",
    buildingClass: "defense",
    footprint: { w: 3, h: 3 },
    maxHp: 800,
    range: 4.8,
    damage: 78,
    attackIntervalTicks: 18,
    assetKey: "building.catapult",
    levelAssetKeys: buildingLevelAssets("catapult"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 520 }],
    requiredCoreLevel: 2,
    requiredPlayerLevel: 3,
    attackType: "splash"
  },
  {
    id: "barracks",
    displayName: "演武营",
    description: "训练和整编出征部队的营地。等级越高，可携带的兵力越多，并解锁更强兵种。",
    category: "utility",
    buildingClass: "production",
    footprint: { w: 3, h: 3 },
    maxHp: 780,
    assetKey: "building.barracks",
    levelAssetKeys: buildingLevelAssets("barracks"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 260 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none"
  },
  {
    id: "research-lab",
    displayName: "研究所",
    description: "研习兵书与机关术的建筑，用于后续解锁兵种强化和战阵科技。",
    category: "utility",
    buildingClass: "production",
    footprint: { w: 3, h: 3 },
    maxHp: 760,
    assetKey: "building.research-lab",
    levelAssetKeys: buildingLevelAssets("research-lab"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 300 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none"
  },
  {
    id: "gold-storage",
    displayName: "金库",
    description: "储存金币，用于建造、升级建筑和兵种研究。",
    category: "resource",
    buildingClass: "storage",
    footprint: { w: 3, h: 3 },
    maxHp: 900,
    stores: "gold",
    assetKey: "building.gold-storage",
    levelAssetKeys: buildingLevelAssets("gold-storage"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 180 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none",
    storageCapacity: 1600
  },
  {
    id: "elixir-storage",
    displayName: "圣水瓶",
    description: "储存圣水，预留给后续部队养成和研究玩法。",
    category: "resource",
    buildingClass: "storage",
    footprint: { w: 3, h: 3 },
    maxHp: 900,
    stores: "elixir",
    assetKey: "building.elixir-storage",
    levelAssetKeys: buildingLevelAssets("elixir-storage"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 160 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none",
    storageCapacity: 1200
  },
  {
    id: "gold-mine",
    displayName: "金矿",
    description: "开采山脉金脉的生产建筑，持续产出金币。",
    category: "resource",
    buildingClass: "production",
    footprint: { w: 3, h: 3 },
    maxHp: 560,
    stores: "gold",
    assetKey: "building.gold-mine",
    levelAssetKeys: buildingLevelAssets("gold-mine"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 120 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none",
    productionPerMinute: 24,
    storageCapacity: 500
  },
  {
    id: "elixir-collector",
    displayName: "圣水采集器",
    description: "采集灵泉圣水的生产建筑，持续产出圣水。",
    category: "resource",
    buildingClass: "production",
    footprint: { w: 3, h: 3 },
    maxHp: 560,
    stores: "elixir",
    assetKey: "building.elixir-collector",
    levelAssetKeys: buildingLevelAssets("elixir-collector"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 120 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none",
    productionPerMinute: 18,
    storageCapacity: 400
  },
  {
    id: "spell-factory",
    displayName: "法术工厂",
    description: "制造法术的预留建筑位。当前版本暂不开放法术生产和释放。",
    category: "utility",
    buildingClass: "production",
    footprint: { w: 3, h: 3 },
    maxHp: 720,
    assetKey: "building.spell-factory",
    levelAssetKeys: buildingLevelAssets("spell-factory"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 340 }],
    requiredCoreLevel: 2,
    requiredPlayerLevel: 2,
    attackType: "none"
  },
  {
    id: "wall",
    displayName: "围墙",
    description: "基础防御工事，用来延缓地面部队推进。可大量建造，升级成本增长更快。",
    category: "wall",
    buildingClass: "wall",
    footprint: { w: 1, h: 1 },
    maxHp: 300,
    assetKey: "building.wall",
    levelAssetKeys: buildingLevelAssets("wall"),
    ruinedAssetKey: "building.ruin",
    buildCost: [{ kind: "gold", amount: 10 }],
    requiredCoreLevel: 1,
    requiredPlayerLevel: 1,
    attackType: "none"
  }
];

export const troops: TroopType[] = [
  {
    id: "infantry",
    displayName: "盾卫",
    description: "可靠的地面近战兵种，持盾推进，生存能力稳定。",
    housing: 1,
    maxHp: 160,
    moveSpeedTilesPerSecond: 1.25,
    attackDamage: 26,
    attackRange: 0.8,
    attackIntervalTicks: 10,
    unlockRequiredBarracksLevel: 1,
    unitType: "ground",
    targetPriority: [],
    assetKey: "troop.infantry"
  },
  {
    id: "warlock",
    displayName: "道术士",
    description: "远程法术兵种，身板较脆，适合在前排身后输出。",
    housing: 2,
    maxHp: 105,
    moveSpeedTilesPerSecond: 1.05,
    attackDamage: 34,
    attackRange: 3.6,
    attackIntervalTicks: 12,
    unlockRequiredBarracksLevel: 2,
    unitType: "ground",
    targetPriority: [],
    assetKey: "troop.warlock"
  },
  {
    id: "golem",
    displayName: "石傀儡",
    description: "重型地面兵种，移动缓慢，但能承受大量塔火。",
    housing: 5,
    maxHp: 620,
    moveSpeedTilesPerSecond: 0.72,
    attackDamage: 70,
    attackRange: 0.9,
    attackIntervalTicks: 17,
    unlockRequiredBarracksLevel: 3,
    unitType: "ground",
    targetPriority: ["defense", "core", "resource", "utility", "wall"],
    assetKey: "troop.golem"
  },
  {
    id: "wyvern",
    displayName: "蛟龙",
    description: "空中突击兵种，移动较快，不受地面寻路压力影响。",
    housing: 6,
    maxHp: 300,
    moveSpeedTilesPerSecond: 1.55,
    attackDamage: 46,
    attackRange: 2.5,
    attackIntervalTicks: 13,
    unlockRequiredBarracksLevel: 4,
    unitType: "air",
    targetPriority: [],
    assetKey: "troop.wyvern"
  }
];

export const economy: EconomyConfig = {
  ticksPerSecond: 10,
  battleSeconds: 180,
  defenderLootPercent: 0.2,
  lootDestructionWeight: 0.7,
  lootStarWeight: 0.1,
  startingResources: [
    { kind: "gold", amount: 1200 },
    { kind: "elixir", amount: 900 }
  ],
  startingArmy: [
    { troopTypeId: "infantry", count: 20 }
  ],
  startingTroopQuota: 60,
  maxTroopQuota: 120,
  troopQuotaRecoverPerMinute: 1 / 3
};

function campaignBase(id: string, buildings: BuildingInstance[]): BaseLayout {
  return {
    id,
    ownerId: "campaign",
    width: 20,
    height: 20,
    buildings
  };
}

const campaignBase1 = campaignBase("campaign-outpost-1", [
  { id: "c1-core", typeId: "core", level: 1, x: 8, y: 7 },
  { id: "c1-cannon-a", typeId: "cannon", level: 1, x: 4, y: 8 },
  { id: "c1-gold", typeId: "gold-storage", level: 1, x: 13, y: 6 },
  { id: "c1-elixir", typeId: "elixir-storage", level: 1, x: 8, y: 12 }
]);

const campaignBase2 = campaignBase("campaign-watchtower-2", [
  { id: "c2-core", typeId: "core", level: 1, x: 8, y: 8 },
  { id: "c2-cannon-a", typeId: "cannon", level: 1, x: 4, y: 5 },
  { id: "c2-arrow-a", typeId: "arrow-tower", level: 1, x: 13, y: 7 },
  { id: "c2-gold", typeId: "gold-storage", level: 1, x: 10, y: 3 },
  { id: "c2-elixir", typeId: "elixir-storage", level: 1, x: 7, y: 13 }
]);

const campaignBase3 = campaignBase("campaign-thunder-pass-3", [
  { id: "c3-core", typeId: "core", level: 1, x: 8, y: 8 },
  { id: "c3-cannon-a", typeId: "cannon", level: 1, x: 4, y: 7 },
  { id: "c3-arrow-a", typeId: "arrow-tower", level: 1, x: 13, y: 5 },
  { id: "c3-laser-a", typeId: "laser-tower", level: 1, x: 13, y: 11 },
  { id: "c3-gold", typeId: "gold-storage", level: 1, x: 7, y: 3 },
  { id: "c3-elixir", typeId: "elixir-storage", level: 1, x: 6, y: 13 }
]);

const campaignBase4 = campaignBase("campaign-siege-yard-4", [
  { id: "c4-core", typeId: "core", level: 1, x: 8, y: 8 },
  { id: "c4-cannon-a", typeId: "cannon", level: 1, x: 4, y: 5 },
  { id: "c4-cannon-b", typeId: "cannon", level: 1, x: 14, y: 10 },
  { id: "c4-arrow-a", typeId: "arrow-tower", level: 1, x: 12, y: 4 },
  { id: "c4-laser-a", typeId: "laser-tower", level: 1, x: 4, y: 12 },
  { id: "c4-catapult-a", typeId: "catapult", level: 1, x: 10, y: 14 },
  { id: "c4-gold", typeId: "gold-storage", level: 1, x: 8, y: 3 },
  { id: "c4-elixir", typeId: "elixir-storage", level: 1, x: 14, y: 14 }
]);

export const campaignLevels: CampaignLevel[] = [
  {
    id: "outpost-1",
    displayName: "山门哨所",
    description: "守备较弱的山门据点，用于熟悉部署和集火目标。",
    order: 1,
    difficulty: "easy",
    mapPosition: { x: 18, y: 72 },
    enemyBase: campaignBase1,
    startingArmy: [
      { troopTypeId: "infantry", count: 10 },
      { troopTypeId: "warlock", count: 3 }
    ],
    firstClearRewards: [
      { kind: "gold", amount: 350 },
      { kind: "elixir", amount: 220 }
    ],
    repeatRewards: [
      { kind: "gold", amount: 120 },
      { kind: "elixir", amount: 80 }
    ]
  },
  {
    id: "watchtower-2",
    displayName: "双楼关",
    description: "加入远程箭楼与分散资源点，考验进攻路线选择。",
    order: 2,
    difficulty: "normal",
    mapPosition: { x: 42, y: 52 },
    enemyBase: campaignBase2,
    startingArmy: [
      { troopTypeId: "infantry", count: 12 },
      { troopTypeId: "warlock", count: 5 },
      { troopTypeId: "golem", count: 1 }
    ],
    firstClearRewards: [
      { kind: "gold", amount: 520 },
      { kind: "elixir", amount: 340 }
    ],
    repeatRewards: [
      { kind: "gold", amount: 180 },
      { kind: "elixir", amount: 120 }
    ]
  },
  {
    id: "thunder-pass-3",
    displayName: "雷符隘口",
    description: "雷符塔带来持续压力，需要混合地面部队与远程支援。",
    order: 3,
    difficulty: "hard",
    mapPosition: { x: 66, y: 36 },
    enemyBase: campaignBase3,
    startingArmy: [
      { troopTypeId: "infantry", count: 12 },
      { troopTypeId: "warlock", count: 6 },
      { troopTypeId: "golem", count: 2 },
      { troopTypeId: "wyvern", count: 1 }
    ],
    firstClearRewards: [
      { kind: "gold", amount: 760 },
      { kind: "elixir", amount: 520 }
    ],
    repeatRewards: [
      { kind: "gold", amount: 260 },
      { kind: "elixir", amount: 180 }
    ]
  },
  {
    id: "siege-yard-4",
    displayName: "攻城营",
    description: "防线密集的战营，投石阵地和多层防御会持续压制进攻。",
    order: 4,
    difficulty: "elite",
    mapPosition: { x: 84, y: 20 },
    enemyBase: campaignBase4,
    startingArmy: [
      { troopTypeId: "infantry", count: 16 },
      { troopTypeId: "warlock", count: 8 },
      { troopTypeId: "golem", count: 3 },
      { troopTypeId: "wyvern", count: 2 }
    ],
    firstClearRewards: [
      { kind: "gold", amount: 1100 },
      { kind: "elixir", amount: 760 }
    ],
    repeatRewards: [
      { kind: "gold", amount: 380 },
      { kind: "elixir", amount: 260 }
    ]
  }
];

export const assets: AssetManifest = {
  sprites: {
    ...buildingLevelSprites("core"),
    ...buildingLevelSprites("cannon"),
    ...buildingLevelSprites("laser-tower"),
    ...buildingLevelSprites("arrow-tower"),
    ...buildingLevelSprites("catapult"),
    ...buildingLevelSprites("barracks"),
    ...buildingLevelSprites("research-lab"),
    ...buildingLevelSprites("gold-storage"),
    ...buildingLevelSprites("elixir-storage"),
    ...buildingLevelSprites("gold-mine"),
    ...buildingLevelSprites("elixir-collector"),
    ...buildingLevelSprites("spell-factory"),
    ...buildingLevelSprites("wall"),
    "building.ruin": "/assets/buildings/ruin.png",
    "troop.infantry": "/assets/troops/infantry.png",
    "troop.warlock": "/assets/troops/warlock.png",
    "troop.golem": "/assets/troops/golem.png",
    "troop.wyvern": "/assets/troops/wyvern.png",
    "troop.grunt": "/assets/troops/grunt.png",
    "troop.archer": "/assets/troops/archer.png",
    "troop.brute": "/assets/troops/brute.png",
    "ui.gold": "/assets/ui/gold.png",
    "ui.elixir": "/assets/ui/elixir.png",
    "ui.sword": "/assets/ui/sword.svg",
    "ui.attack": "/assets/ui/attack.png",
    "ui.build": "/assets/ui/build.png",
    "ui.upgrade": "/assets/ui/upgrade.png",
    "ui.deploy": "/assets/ui/deploy.png",
    "scene.board": "/assets/scene/board-tile.png",
    "scene.background": "/assets/scene/map-bg.png",
    "decoration.crystal": "/assets/decorations/crystal-cluster.png",
    "decoration.arch": "/assets/decorations/stone-arch.png",
    "decoration.shrub": "/assets/decorations/shrub-lantern.png",
    "effect.tombstone": "/assets/effects/tombstone.png"
  },
  audio: {}
};

export const content: ContentBundle = {
  version: CONTENT_VERSION,
  buildings,
  troops,
  campaignLevels,
  economy,
  assets,
  buildingLimits,
  progression: { buildings: {} }
};

export function getBuildingType(typeId: string): BuildingType {
  const type = buildings.find((building) => building.id === typeId);
  if (!type) {
    throw new Error(`未知建筑类型：${typeId}`);
  }
  return type;
}

export function getTroopType(typeId: string): TroopType {
  const type = troops.find((troop) => troop.id === typeId);
  if (!type) {
    throw new Error(`未知兵种类型：${typeId}`);
  }
  return type;
}

export function resourceAmount(kind: ResourceAmount["kind"], amount: number): ResourceAmount {
  return { kind, amount };
}
