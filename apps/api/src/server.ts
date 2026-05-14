import cors from "@fastify/cors";
import { content, CONTENT_VERSION } from "@fabclan/content/server";
import { runBattle } from "@fabclan/sim";
import { MAX_TROOP_LEVEL } from "@fabclan/shared";
import type {
  ArmyItem,
  BaseLayout,
  BattleReport,
  BattleSubmitPayload,
  BuildingInstance,
  DeploymentEvent,
  PlayerState,
  ResourceAmount
} from "@fabclan/shared";
import Fastify, { type FastifyError } from "fastify";
import { z } from "zod";
import {
  addAttackSession,
  addReport,
  adjustMerit,
  createBattleId,
  createEntityId,
  createSnapshot,
  getLootPool,
  getAttackSession,
  getPlayer,
  getReportsForPlayer,
  getRivalPlayer,
  grantResources,
  grantShield,
  isCampaignCleared,
  markCampaignCleared,
  markSessionSubmitted,
  saveBase,
  saveArmy,
  saveTroopLevels,
  spendTroopQuota,
  spendResources
} from "./store";

const PORT = Number(process.env.PORT ?? 4000);
const PLAYER_ID = "player-dev";

const app = Fastify({
  logger: true
});

await app.register(cors, {
  origin: true
});

const buildingSchema = z.object({
  id: z.string().min(1),
  typeId: z.string().min(1),
  level: z.number().int().positive(),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional()
});

const baseSchema = z.object({
  id: z.string().min(1),
  ownerId: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  buildings: z.array(buildingSchema).min(1)
});

const deploymentEventSchema = z.object({
  tick: z.number().int().nonnegative(),
  troopTypeId: z.string().min(1),
  x: z.number().nonnegative(),
  y: z.number().nonnegative(),
  count: z.number().int().positive()
});

const submitSchema = z.object({
  battleId: z.string().min(1),
  events: z.array(deploymentEventSchema)
});

const armyItemSchema = z.object({
  troopTypeId: z.string().min(1),
  count: z.number().int().nonnegative()
});

const armyUpdateSchema = z.object({
  army: z.array(armyItemSchema)
});

const buildRequestSchema = z.object({
  typeId: z.string().min(1),
  x: z.number().int().nonnegative().optional(),
  y: z.number().int().nonnegative().optional()
});

const troopUpgradeCost = (level: number, housing: number): ResourceAmount[] => [
  { kind: "gold", amount: Math.round(180 * Math.max(1, housing) * Math.pow(1.6, level - 2)) }
];

app.get("/health", async () => ({
  ok: true,
  contentVersion: CONTENT_VERSION
}));

app.get("/content/latest", async () => content);

app.get("/me", async () => getPlayer(PLAYER_ID));

app.get("/me/base", async () => getPlayer(PLAYER_ID).base);

app.put("/me/army", async (request) => {
  const body = armyUpdateSchema.parse(request.body);
  const player = getPlayer(PLAYER_ID);
  const army = normalizeArmy(body.army);
  validateArmy(player, army);
  return saveArmy(PLAYER_ID, army);
});

app.put("/me/base", async (request) => {
  const base = baseSchema.parse(request.body);
  validateBaseLayout(base);
  return saveBase(PLAYER_ID, base);
});

app.post("/me/base/build", async (request) => {
  const body = buildRequestSchema.parse(request.body);
  const player = getPlayer(PLAYER_ID);
  const buildingType = content.buildings.find((building) => building.id === body.typeId);
  const rule = content.progression.buildings[body.typeId];

  if (!buildingType || !rule) {
    throw httpError(404, `未知建筑类型：${body.typeId}`);
  }
  if (!requiredCoreLevelMet(rule.buildRequiredLevel, player)) {
    throw httpError(400, "建筑尚未解锁");
  }
  if (player.level < rule.buildRequiredPlayerLevel) {
    throw httpError(400, "玩家等级不足");
  }
  if (body.typeId === "core" && player.base.buildings.some((building) => building.typeId === "core")) {
    throw httpError(400, "议事大殿已存在");
  }
  if (!canAddBuilding(player.base, body.typeId)) {
    throw httpError(400, "该建筑数量已达当前大殿上限");
  }
  const cost = levelCost(body.typeId, 1);
  if (!hasResources(player, cost)) {
    throw httpError(400, "资源不足");
  }

  const position =
    body.x !== undefined && body.y !== undefined
      ? { x: body.x, y: body.y }
      : findPlacement(player.base, body.typeId, buildingType.footprint.w, buildingType.footprint.h);
  if (!position) {
    throw httpError(400, "没有可用的放置位置");
  }

  const nextBuilding: BuildingInstance = {
    id: createEntityId(body.typeId),
    typeId: body.typeId,
    level: 1,
    x: position.x,
    y: position.y
  };

  const nextBase = {
    ...player.base,
    buildings: [...player.base.buildings, nextBuilding]
  };
  validateBaseLayout(nextBase);
  spendResources(PLAYER_ID, "building_build", cost);
  return saveBase(PLAYER_ID, nextBase);
});

app.post("/me/base/buildings/:buildingId/upgrade", async (request) => {
  const params = z.object({ buildingId: z.string().min(1) }).parse(request.params);
  const player = getPlayer(PLAYER_ID);
  const building = player.base.buildings.find((candidate) => candidate.id === params.buildingId);
  if (!building) {
    throw httpError(404, `未知建筑：${params.buildingId}`);
  }

  const nextLevel = building.level + 1;
  const buildingRule = content.progression.buildings[building.typeId];
  const cost = levelCost(building.typeId, nextLevel);
  if (!buildingRule || cost.length === 0) {
    throw httpError(400, "建筑已达最高等级");
  }
  if (!requiredCoreLevelMet(buildingRule.buildRequiredLevel, player)) {
    throw httpError(400, "升级尚未解锁");
  }
  if (!hasResources(player, cost)) {
    throw httpError(400, "资源不足");
  }

  const nextBase = {
    ...player.base,
    buildings: player.base.buildings.map((candidate) =>
      candidate.id === building.id ? { ...candidate, level: nextLevel } : candidate
    )
  };
  spendResources(PLAYER_ID, "building_upgrade", cost);
  return saveBase(PLAYER_ID, nextBase);
});

app.post("/me/troops/:troopTypeId/upgrade", async (request) => {
  const params = z.object({ troopTypeId: z.string().min(1) }).parse(request.params);
  const player = getPlayer(PLAYER_ID);
  const troop = content.troops.find((candidate) => candidate.id === params.troopTypeId);
  if (!troop) {
    throw httpError(404, `未知兵种：${params.troopTypeId}`);
  }

  const labLevel = getResearchLabLevel(player.base);
  if (labLevel <= 0) {
    throw httpError(400, "需要先建造研究所");
  }

  const currentLevel = player.troopLevels[params.troopTypeId] ?? 1;
  const nextLevel = currentLevel + 1;
  if (nextLevel > MAX_TROOP_LEVEL) {
    throw httpError(400, "兵种已达最高等级");
  }
  if (nextLevel > labLevel) {
    throw httpError(400, `研究所需要达到${nextLevel}级`);
  }

  const cost = troopUpgradeCost(nextLevel, troop.housing);
  if (!hasResources(player, cost)) {
    throw httpError(400, "资源不足");
  }

  spendResources(PLAYER_ID, "troop_upgrade", cost);
  return saveTroopLevels(PLAYER_ID, {
    ...player.troopLevels,
    [params.troopTypeId]: nextLevel
  });
});

app.post("/campaign/:levelId/start", async (request) => {
  const params = z.object({ levelId: z.string() }).parse(request.params);
  const level = content.campaignLevels.find((candidate) => candidate.id === params.levelId);
  if (!level) {
    throw httpError(404, `未知战役关卡：${params.levelId}`);
  }

  const attacker = getPlayer(PLAYER_ID);
  const coreLevel = getCoreLevel(attacker.base);
  const barracksLevel = getBarracksLevel(attacker.base);
  const maxHousing = calculateMaxBattleHousing(coreLevel, barracksLevel);
  const army = createBattleArmy(attacker, maxHousing);
  const snapshot = createSnapshot(level.enemyBase);
  const battleId = createBattleId("campaign");
  const rewards = isCampaignCleared(PLAYER_ID, level.id) ? level.repeatRewards : level.firstClearRewards;
  const session = addAttackSession({
    battleId,
    mode: "campaign",
    seed: battleId,
    contentVersion: CONTENT_VERSION,
    maxTicks: content.economy.battleSeconds * content.economy.ticksPerSecond,
    maxHousing,
    coreLevel,
    barracksLevel,
    troopLevels: { ...attacker.troopLevels },
    base: snapshot,
    army,
    lootAvailable: rewards,
    lootPool: rewards,
    attackerId: PLAYER_ID,
    defenderId: "campaign",
    createdAt: new Date().toISOString(),
    status: "open"
  });

  return session;
});

app.post("/campaign/:levelId/submit", async (request) => {
  const params = z.object({ levelId: z.string() }).parse(request.params);
  const body = submitSchema.parse(request.body) satisfies BattleSubmitPayload;
  const session = getAttackSession(body.battleId);
  if (session.mode !== "campaign") {
    throw httpError(400, "该战斗不是战役场次");
  }

  const result = runBattle({ ...session, events: normalizeEvents(body.events) });
  const reward = result.loot;
  grantResources(PLAYER_ID, "campaign_reward", session.battleId, reward);
  spendTroopQuota(PLAYER_ID, result.deployedHousing);
  if (result.stars > 0) {
    markCampaignCleared(PLAYER_ID, params.levelId);
  }
  markSessionSubmitted(session.battleId);
  addReport({
    battleId: session.battleId,
    mode: "campaign",
    attackerId: PLAYER_ID,
    defenderId: "campaign",
    createdAt: new Date().toISOString(),
    result: { ...result, loot: reward },
    events: normalizeEvents(body.events)
  });

  return { result: { ...result, loot: reward }, player: getPlayer(PLAYER_ID) };
});

app.post("/pvp/match", async () => {
  const attacker = getPlayer(PLAYER_ID);
  const rival = getRivalPlayer(PLAYER_ID);
  const snapshot = createSnapshot(rival.base);
  const battleId = createBattleId("pvp");
  const lootPool = getLootPool(rival.resources);
  const coreLevel = getCoreLevel(attacker.base);
  const barracksLevel = getBarracksLevel(attacker.base);
  const maxHousing = calculateMaxBattleHousing(coreLevel, barracksLevel);
  const session = addAttackSession({
    battleId,
    mode: "pvp",
    seed: battleId,
    contentVersion: CONTENT_VERSION,
    maxTicks: content.economy.battleSeconds * content.economy.ticksPerSecond,
    maxHousing,
    coreLevel,
    barracksLevel,
    troopLevels: { ...attacker.troopLevels },
    base: snapshot,
    army: createBattleArmy(attacker, maxHousing),
    lootAvailable: lootPool,
    lootPool,
    attackerId: PLAYER_ID,
    defenderId: rival.id,
    createdAt: new Date().toISOString(),
    status: "open"
  });

  return session;
});

app.post("/pvp/attacks/:battleId/submit", async (request) => {
  const params = z.object({ battleId: z.string() }).parse(request.params);
  const body = submitSchema.parse(request.body) satisfies BattleSubmitPayload;
  if (body.battleId !== params.battleId) {
    throw httpError(400, "战斗编号不匹配");
  }

  const session = getAttackSession(params.battleId);
  if (session.mode !== "pvp") {
    throw httpError(400, "该战斗不是掠夺场次");
  }

  const events = normalizeEvents(body.events);
  const result = runBattle({ ...session, events });
  grantResources(PLAYER_ID, "pvp_loot", session.battleId, result.loot);
  spendResources(session.defenderId, "pvp_loot", result.loot);
  spendTroopQuota(PLAYER_ID, result.deployedHousing);
  settleMerit(PLAYER_ID, session.defenderId, result.stars, result.destructionPercent);
  if (result.destructionPercent > 0) {
    grantShield(session.defenderId, 240);
  }
  markSessionSubmitted(session.battleId);

  const report: BattleReport = {
    battleId: session.battleId,
    mode: "pvp",
    attackerId: PLAYER_ID,
    defenderId: session.defenderId,
    createdAt: new Date().toISOString(),
    result,
    events
  };
  addReport(report);

  return { result, player: getPlayer(PLAYER_ID) };
});

app.get("/pvp/reports", async () => getReportsForPlayer(PLAYER_ID));

app.setErrorHandler((error: FastifyError, _request, reply) => {
  const statusCode = typeof error.statusCode === "number" ? error.statusCode : 500;
  reply.status(statusCode).send({
    error: error.name,
    message: error.message
  });
});

await app.listen({ port: PORT, host: "0.0.0.0" });

function validateBaseLayout(base: BaseLayout, options: { enforceLimits?: boolean } = {}): void {
  const enforceLimits = options.enforceLimits ?? true;
  const occupied = new Set<string>();
  const typeById = new Map(content.buildings.map((building) => [building.id, building]));

  for (const building of base.buildings) {
    const type = typeById.get(building.typeId);
    if (!type) {
      throw httpError(400, `未知建筑类型：${building.typeId}`);
    }
    if (!content.progression.buildings[building.typeId]?.levelCosts[String(building.level)]) {
      throw httpError(400, `无效建筑等级：${building.id}`);
    }
    if (building.x + type.footprint.w > base.width || building.y + type.footprint.h > base.height) {
      throw httpError(400, `建筑超出边界：${building.id}`);
    }

    for (let y = building.y; y < building.y + type.footprint.h; y += 1) {
      for (let x = building.x; x < building.x + type.footprint.w; x += 1) {
        const key = `${x}:${y}`;
        if (occupied.has(key)) {
          throw httpError(400, `建筑位置重叠：${key}`);
        }
        occupied.add(key);
      }
    }
  }

  if (enforceLimits) {
  validateBuildingLimits(base, typeById);
  }
}

function requiredCoreLevelMet(requiredLevel: number, player: PlayerState): boolean {
  const coreLevel = player.base.buildings.find((building) => building.typeId === "core")?.level ?? 0;
  return coreLevel >= requiredLevel;
}

function hasResources(player: PlayerState, cost: ResourceAmount[]): boolean {
  return cost.every((resource) => (player.resources.find((owned) => owned.kind === resource.kind)?.amount ?? 0) >= resource.amount);
}

function canAddBuilding(base: BaseLayout, typeId: string): boolean {
  const coreLevel = getCoreLevel(base);
  const currentCount = base.buildings.filter((building) => building.typeId === typeId).length;
  return currentCount < getBuildingLimit(typeId, coreLevel);
}

function validateBuildingLimits(base: BaseLayout, typeById: Map<string, (typeof content.buildings)[number]>): void {
  const coreLevel = getCoreLevel(base);
  const buildingCounts = new Map<string, number>();

  for (const building of base.buildings) {
    const type = typeById.get(building.typeId);
    if (!type) {
      continue;
    }
    buildingCounts.set(building.typeId, (buildingCounts.get(building.typeId) ?? 0) + 1);
  }

  for (const [typeId, count] of buildingCounts) {
    const limit = getBuildingLimit(typeId, coreLevel);
    if (count > limit) {
      const displayName = typeById.get(typeId)?.displayName ?? typeId;
      throw httpError(400, `${displayName}数量超过当前大殿上限：${count}/${limit}`);
    }
  }
}

function getBuildingLimit(typeId: string, coreLevel: number): number {
  const availableLevels = Object.keys(content.buildingLimits.byCoreLevel)
    .map((level) => Number(level))
    .filter((level) => Number.isFinite(level) && level <= coreLevel)
    .sort((a, b) => b - a);
  const matchedLevel = availableLevels[0] ?? 0;
  return content.buildingLimits.byCoreLevel[String(matchedLevel)]?.[typeId] ?? 0;
}

function findPlacement(base: BaseLayout, typeId: string, w: number, h: number): { x: number; y: number } | undefined {
  for (let y = 0; y <= base.height - h; y += 1) {
    for (let x = 0; x <= base.width - w; x += 1) {
      const candidate: BaseLayout = {
        ...base,
        buildings: [
          ...base.buildings,
          {
            id: "placement-check",
            typeId,
            level: 1,
            x,
            y
          }
        ]
      };
      if (isValidLayout(candidate)) {
        return { x, y };
      }
    }
  }
  return undefined;
}

function isValidLayout(base: BaseLayout): boolean {
  try {
    validateBaseLayout(base, { enforceLimits: false });
    return true;
  } catch {
    return false;
  }
}

function levelCost(typeId: string, level: number): ResourceAmount[] {
  const cost = content.progression.buildings[typeId]?.levelCosts[String(level)];
  if (!cost) {
    return [];
  }
  return [
    { kind: "gold" as const, amount: cost.gold },
    { kind: "elixir" as const, amount: cost.elixir }
  ].filter((resource) => resource.amount > 0);
}

function normalizeEvents(events: DeploymentEvent[]): DeploymentEvent[] {
  return [...events].sort((a, b) => a.tick - b.tick);
}

function settleMerit(attackerId: string, defenderId: string, stars: number, destructionPercent: number): void {
  if (stars <= 0) {
    adjustMerit(attackerId, -15);
    if (destructionPercent > 0) {
      adjustMerit(defenderId, -5);
    }
    return;
  }

  const attackerGain = 10 + stars * 12 + Math.floor(destructionPercent / 10);
  adjustMerit(attackerId, attackerGain);
  adjustMerit(defenderId, -Math.max(8, Math.floor(attackerGain / 2)));
}

function getCoreLevel(base: BaseLayout): number {
  return base.buildings.find((building) => building.typeId === "core")?.level ?? 1;
}

function getBarracksLevel(base: BaseLayout): number {
  const barracksLevels = base.buildings
    .filter((building) => building.typeId === "barracks")
    .map((building) => building.level);
  if (barracksLevels.length === 0) {
    return 0;
  }
  return Math.max(...barracksLevels);
}

function getResearchLabLevel(base: BaseLayout): number {
  const levels = base.buildings.filter((building) => building.typeId === "research-lab").map((building) => building.level);
  return levels.length > 0 ? Math.max(...levels) : 0;
}

function calculateMaxBattleHousing(coreLevel: number, barracksLevel: number): number {
  if (barracksLevel <= 0) {
    return 0;
  }
  return 20 + coreLevel * 10 + barracksLevel * 10;
}

function limitArmyByHousing(army: ArmyItem[], maxHousing: number): ArmyItem[] {
  let remainingHousing = maxHousing;
  const limitedArmy: ArmyItem[] = [];

  for (const item of army) {
    const troop = content.troops.find((candidate) => candidate.id === item.troopTypeId);
    if (!troop || remainingHousing < troop.housing) {
      continue;
    }
    const count = Math.min(item.count, Math.floor(remainingHousing / troop.housing));
    if (count <= 0) {
      continue;
    }
    limitedArmy.push({ ...item, count });
    remainingHousing -= count * troop.housing;
  }

  return limitedArmy;
}

function createBattleArmy(player: PlayerState, maxHousing: number): ArmyItem[] {
  const availableHousing = Math.min(maxHousing, Math.floor(player.troopQuota.current));
  const army = limitArmyByHousing(player.army, availableHousing);
  if (army.length === 0) {
    throw httpError(400, "可用人口不足，请等待人口恢复或调整出征编队");
  }
  return army;
}

function normalizeArmy(army: ArmyItem[]): ArmyItem[] {
  const counts = new Map<string, number>();
  for (const item of army) {
    counts.set(item.troopTypeId, (counts.get(item.troopTypeId) ?? 0) + item.count);
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 0)
    .map(([troopTypeId, count]) => ({ troopTypeId, count }));
}

function validateArmy(player: PlayerState, army: ArmyItem[]): void {
  const coreLevel = getCoreLevel(player.base);
  const barracksLevel = getBarracksLevel(player.base);
  const maxHousing = calculateMaxBattleHousing(coreLevel, barracksLevel);
  let usedHousing = 0;

  for (const item of army) {
    const troop = content.troops.find((candidate) => candidate.id === item.troopTypeId);
    if (!troop) {
      throw httpError(400, `未知兵种类型：${item.troopTypeId}`);
    }
    if (troop.unlockRequiredBarracksLevel > barracksLevel) {
      throw httpError(400, `${troop.displayName}需要演武营${troop.unlockRequiredBarracksLevel}级`);
    }
    usedHousing += troop.housing * item.count;
  }

  if (usedHousing > maxHousing) {
    throw httpError(400, `编队人口超过上限：${usedHousing}/${maxHousing}`);
  }
}

function httpError(statusCode: number, message: string): Error & { statusCode: number } {
  const error = new Error(message) as Error & { statusCode: number };
  error.statusCode = statusCode;
  return error;
}
