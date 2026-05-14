import { content } from "@fabclan/content";
import {
  getBuildingAssetKey,
  getBuildingEffectiveStats,
  getEffectiveTroopType
} from "@fabclan/shared";
import type {
  ArmyItem,
  BaseSnapshot,
  BattleBuildingState,
  BattleResult,
  BattleSimEvent,
  BattleStateSnapshot,
  BattleTroopState,
  BuildingCategory,
  BuildingInstance,
  BuildingType,
  DeploymentEvent,
  GridPoint,
  ResourceAmount,
  TroopType
} from "@fabclan/shared";

export type SimInput = {
  battleId: string;
  seed: string;
  contentVersion: string;
  base: BaseSnapshot;
  army: ArmyItem[];
  troopLevels?: Record<string, number>;
  events: DeploymentEvent[];
  maxTicks: number;
  lootAvailable: ResourceAmount[];
  lootPool?: ResourceAmount[];
};

export type BattleSimulation = {
  result: BattleResult;
  finalState: BattleStateSnapshot;
  events: BattleSimEvent[];
};

type ActiveBuilding = {
  instance: BuildingInstance;
  type: BuildingType;
  hp: number;
  nextAttackTick: number;
  status: "standing" | "ruined";
};

type ActiveTroop = {
  id: string;
  type: TroopType;
  hp: number;
  x: number;
  y: number;
  nextAttackTick: number;
  status: "alive" | "dead";
  targetBuildingId?: string;
  path: GridPoint[];
};

const EPSILON = 0.001;
const ORTHOGONAL_DIRECTIONS: GridPoint[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 }
];

export function runBattle(input: SimInput): BattleResult {
  return runBattleSimulation(input).result;
}

export function runBattleSimulation(input: SimInput): BattleSimulation {
  if (input.contentVersion !== content.version) {
    throw new Error(`不支持的内容版本：${input.contentVersion}`);
  }

  const buildingTypes = new Map(content.buildings.map((building) => [building.id, building]));
  const troopTypes = new Map(content.troops.map((troop) => [troop.id, troop]));
  const armyRemaining = new Map(input.army.map((item) => [item.troopTypeId, item.count]));
  const deploymentEvents = [...input.events].sort((a, b) => a.tick - b.tick);
  const simEvents: BattleSimEvent[] = [];
  const buildings = input.base.buildings.map((instance): ActiveBuilding => {
    const type = buildingTypes.get(instance.typeId);
    if (!type) {
      throw new Error(`快照中存在未知建筑：${instance.typeId}`);
    }

    return {
      instance,
      type,
      hp: getBuildingEffectiveStats(type, instance.level).maxHp,
      nextAttackTick: 0,
      status: "standing"
    };
  });

  const troops: ActiveTroop[] = [];
  let eventIndex = 0;
  let troopSerial = 0;
  let deployedHousing = 0;
  let lastTick = 0;

  for (let tick = 0; tick <= input.maxTicks; tick += 1) {
    lastTick = tick;

    while (eventIndex < deploymentEvents.length) {
      const event = deploymentEvents[eventIndex];
      if (!event || event.tick > tick) {
        break;
      }

      validateDeploymentEvent(event, input, troopTypes, armyRemaining);
      const baseTroopType = troopTypes.get(event.troopTypeId);
      if (!baseTroopType) {
        throw new Error(`未知兵种类型：${event.troopTypeId}`);
      }
      const troopLevel = input.troopLevels?.[event.troopTypeId] ?? 1;
      const troopType = getEffectiveTroopType(baseTroopType, troopLevel);

      for (let i = 0; i < event.count; i += 1) {
        const troop: ActiveTroop = {
          id: `${event.troopTypeId}-${troopSerial}`,
          type: troopType,
          hp: troopType.maxHp,
          x: event.x,
          y: event.y,
          nextAttackTick: tick,
          status: "alive",
          path: []
        };
        troops.push(troop);
        simEvents.push({
          kind: "troop_deployed",
          tick,
          troopId: troop.id,
          troopTypeId: troop.type.id,
          x: troop.x,
          y: troop.y,
          hp: troop.hp,
          maxHp: troop.type.maxHp
        });
        troopSerial += 1;
        deployedHousing += troopType.housing;
      }

      armyRemaining.set(event.troopTypeId, (armyRemaining.get(event.troopTypeId) ?? 0) - event.count);
      eventIndex += 1;
    }

    resolveDefenseAttacks(tick, buildings, troops, simEvents);
    resolveTroopActions(tick, input.base.width, input.base.height, buildings, troops, simEvents);

    if (allAttackTargetsDestroyed(buildings)) {
      break;
    }

    if (eventIndex >= deploymentEvents.length && aliveTroops(troops).length === 0) {
      break;
    }
  }

  const totalBuildings = buildings.length;
  const destroyedBuildings = buildings.filter((building) => building.status === "ruined");
  const destructionPercent = totalBuildings === 0 ? 100 : Math.round((destroyedBuildings.length / totalBuildings) * 100);
  const coreDestroyed = buildings.some((building) => building.type.category === "core" && building.status === "ruined");
  const stars = calculateStars(destructionPercent, coreDestroyed);
  const winner = stars > 0 ? "attacker" : eventIndex >= deploymentEvents.length && aliveTroops(troops).length === 0 ? "defender" : "timeout";
  const finalState = snapshotState(lastTick, buildings, troops);

  simEvents.push({
    kind: "battle_ended",
    tick: lastTick,
    winner,
    destructionPercent,
    stars
  });

  const result: BattleResult = {
    battleId: input.battleId,
    winner,
    destructionPercent,
    stars,
    loot: calculateLoot(input.lootPool ?? input.lootAvailable, destructionPercent, stars),
    deployedHousing,
    survivingTroops: summarizeTroops(troops),
    destroyedBuildingIds: destroyedBuildings.map((building) => building.instance.id),
    finalState,
    simEvents
  };

  return { result, finalState, events: simEvents };
}

function validateDeploymentEvent(
  event: DeploymentEvent,
  input: SimInput,
  troopTypes: Map<string, TroopType>,
  armyRemaining: Map<string, number>
): void {
  if (event.tick < 0 || event.tick > input.maxTicks || !Number.isInteger(event.tick)) {
    throw new Error(`无效的部署时间：${event.tick}`);
  }
  if (event.count <= 0 || !Number.isInteger(event.count)) {
    throw new Error(`无效的部署数量：${event.count}`);
  }
  if (event.x < 0 || event.x >= input.base.width || event.y < 0 || event.y >= input.base.height) {
    throw new Error(`部署位置超出地图：${event.x},${event.y}`);
  }
  if (!troopTypes.has(event.troopTypeId)) {
    throw new Error(`未知兵种类型：${event.troopTypeId}`);
  }
  if ((armyRemaining.get(event.troopTypeId) ?? 0) < event.count) {
    throw new Error(`剩余兵力不足：${event.troopTypeId}`);
  }
  if (isInsideAnyBuilding(event.x, event.y, input.base)) {
    throw new Error(`不能部署在建筑占地内：${event.x},${event.y}`);
  }
  if (isInsideDefenseAlertZone(event.x, event.y, input.base)) {
    throw new Error(`不能部署在防御建筑警戒区内：${event.x},${event.y}`);
  }
}

function resolveDefenseAttacks(
  tick: number,
  buildings: ActiveBuilding[],
  troops: ActiveTroop[],
  simEvents: BattleSimEvent[]
): void {
  for (const building of buildings) {
    if (building.status === "ruined" || building.type.category !== "defense") {
      continue;
    }
    if (!building.type.range || !building.type.damage || !building.type.attackIntervalTicks || tick < building.nextAttackTick) {
      continue;
    }

    const center = buildingCenter(building);
    const target = nearestTroop(center.x, center.y, troops, building.type.range);
    if (!target) {
      continue;
    }

    target.hp = Math.max(0, target.hp - building.type.damage);
    simEvents.push({
      kind: "building_attack",
      tick,
      buildingId: building.instance.id,
      troopId: target.id,
      damage: building.type.damage,
      troopHp: target.hp
    });
    building.nextAttackTick = tick + building.type.attackIntervalTicks;
    markDeadTroop(tick, target, simEvents);
  }
}

function resolveTroopActions(
  tick: number,
  mapWidth: number,
  mapHeight: number,
  buildings: ActiveBuilding[],
  troops: ActiveTroop[],
  simEvents: BattleSimEvent[]
): void {
  const secondsPerTick = 1 / content.economy.ticksPerSecond;

  for (const troop of troops) {
    if (troop.status === "dead") {
      continue;
    }

    const target = chooseBuildingTarget(troop, buildings);
    if (!target) {
      setTroopTarget(tick, troop, undefined, simEvents);
      continue;
    }

    setTroopTarget(tick, troop, target.instance.id, simEvents);

    const distance = distanceToBuildingFootprint(troop.x, troop.y, target);
    if (distance <= troop.type.attackRange + EPSILON) {
      troop.path = [];
      if (tick >= troop.nextAttackTick) {
        target.hp = Math.max(0, target.hp - troop.type.attackDamage);
        simEvents.push({
          kind: "troop_attack",
          tick,
          troopId: troop.id,
          buildingId: target.instance.id,
          damage: troop.type.attackDamage,
          buildingHp: target.hp
        });
        troop.nextAttackTick = tick + troop.type.attackIntervalTicks;
        markRuinedBuilding(tick, target, troops, simEvents);
      }
      continue;
    }

    const moved = moveTroopTowardTarget(troop, target, buildings, mapWidth, mapHeight, secondsPerTick);
    if (moved) {
      simEvents.push({
        kind: "troop_moved",
        tick,
        troopId: troop.id,
        x: roundPosition(troop.x),
        y: roundPosition(troop.y),
        targetBuildingId: target.instance.id
      });
    }
  }
}

function chooseBuildingTarget(troop: ActiveTroop, buildings: ActiveBuilding[]): ActiveBuilding | undefined {
  for (const category of troop.type.targetPriority) {
    const target = nearestBuilding(troop.x, troop.y, buildings, category);
    if (target) {
      return target;
    }
  }
  return nearestBuilding(troop.x, troop.y, buildings);
}

function nearestBuilding(
  x: number,
  y: number,
  buildings: ActiveBuilding[],
  category?: BuildingCategory
): ActiveBuilding | undefined {
  let best: ActiveBuilding | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const building of buildings) {
    if (building.status === "ruined" || (category && building.type.category !== category)) {
      continue;
    }

    const distance = distanceToBuildingFootprint(x, y, building);
    if (distance < bestDistance) {
      best = building;
      bestDistance = distance;
    }
  }

  return best;
}

function nearestTroop(x: number, y: number, troops: ActiveTroop[], range: number): ActiveTroop | undefined {
  let best: ActiveTroop | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const troop of troops) {
    if (troop.status === "dead") {
      continue;
    }

    const distance = getDistance(x, y, troop.x, troop.y);
    if (distance <= range && distance < bestDistance) {
      best = troop;
      bestDistance = distance;
    }
  }

  return best;
}

function setTroopTarget(
  tick: number,
  troop: ActiveTroop,
  targetBuildingId: string | undefined,
  simEvents: BattleSimEvent[]
): void {
  if (troop.targetBuildingId === targetBuildingId) {
    return;
  }

  troop.targetBuildingId = targetBuildingId;
  troop.path = [];
  simEvents.push({
    kind: "troop_target_changed",
    tick,
    troopId: troop.id,
    targetBuildingId
  });
}

function moveTroopTowardTarget(
  troop: ActiveTroop,
  target: ActiveBuilding,
  buildings: ActiveBuilding[],
  mapWidth: number,
  mapHeight: number,
  secondsPerTick: number
): boolean {
  if (troop.path.length === 0) {
    troop.path = findPathToAttackPosition(troop, target, buildings, mapWidth, mapHeight);
  }

  const waypoint = troop.path[0];
  const fallback = nearestPointOnBuilding(troop.x, troop.y, target);
  const next = waypoint ? { x: waypoint.x + 0.5, y: waypoint.y + 0.5 } : fallback;
  const distance = getDistance(troop.x, troop.y, next.x, next.y);
  if (distance <= EPSILON) {
    if (waypoint) {
      troop.path.shift();
      return true;
    }
    return false;
  }

  const distanceThisTick = troop.type.moveSpeedTilesPerSecond * secondsPerTick;
  const step = Math.min(distanceThisTick, distance);
  troop.x += ((next.x - troop.x) / distance) * step;
  troop.y += ((next.y - troop.y) / distance) * step;

  if (waypoint && getDistance(troop.x, troop.y, next.x, next.y) <= EPSILON) {
    troop.path.shift();
  }

  return step > 0;
}

function findPathToAttackPosition(
  troop: ActiveTroop,
  target: ActiveBuilding,
  buildings: ActiveBuilding[],
  mapWidth: number,
  mapHeight: number
): GridPoint[] {
  const start = clampGridPoint({ x: Math.floor(troop.x), y: Math.floor(troop.y) }, mapWidth, mapHeight);
  const goals = new Set(
    getAttackPositionCandidates(target, troop.type.attackRange, buildings, mapWidth, mapHeight).map(pointKey)
  );

  if (goals.size === 0 || goals.has(pointKey(start))) {
    return [];
  }

  const blocked = buildBlockedSet(buildings);
  blocked.delete(pointKey(start));
  const open: GridPoint[] = [start];
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[pointKey(start), 0]]);
  const goalPoints = [...goals].map(parsePointKey);

  while (open.length > 0) {
    open.sort((a, b) => pathScore(a, gScore, goalPoints) - pathScore(b, gScore, goalPoints));
    const current = open.shift();
    if (!current) {
      break;
    }

    const currentKey = pointKey(current);
    if (goals.has(currentKey)) {
      return reconstructPath(cameFrom, currentKey).slice(1);
    }

    for (const direction of ORTHOGONAL_DIRECTIONS) {
      const next = { x: current.x + direction.x, y: current.y + direction.y };
      if (!isInsideMap(next, mapWidth, mapHeight)) {
        continue;
      }

      const nextKey = pointKey(next);
      if (blocked.has(nextKey)) {
        continue;
      }

      const tentativeScore = (gScore.get(currentKey) ?? Number.POSITIVE_INFINITY) + 1;
      if (tentativeScore >= (gScore.get(nextKey) ?? Number.POSITIVE_INFINITY)) {
        continue;
      }

      cameFrom.set(nextKey, currentKey);
      gScore.set(nextKey, tentativeScore);
      if (!open.some((point) => pointKey(point) === nextKey)) {
        open.push(next);
      }
    }
  }

  return [];
}

function getAttackPositionCandidates(
  target: ActiveBuilding,
  attackRange: number,
  buildings: ActiveBuilding[],
  mapWidth: number,
  mapHeight: number
): GridPoint[] {
  const blocked = buildBlockedSet(buildings);
  const candidates: GridPoint[] = [];
  for (let y = 0; y < mapHeight; y += 1) {
    for (let x = 0; x < mapWidth; x += 1) {
      const point = { x, y };
      if (blocked.has(pointKey(point))) {
        continue;
      }
      if (distanceToBuildingFootprint(x + 0.5, y + 0.5, target) <= attackRange + EPSILON) {
        candidates.push(point);
      }
    }
  }
  return candidates;
}

function markRuinedBuilding(
  tick: number,
  building: ActiveBuilding,
  troops: ActiveTroop[],
  simEvents: BattleSimEvent[]
): void {
  if (building.hp > 0 || building.status === "ruined") {
    return;
  }

  building.status = "ruined";
  building.hp = 0;
  simEvents.push({
    kind: "building_ruined",
    tick,
    buildingId: building.instance.id,
    typeId: building.type.id,
    ruinedAssetKey: building.type.ruinedAssetKey
  });

  for (const troop of troops) {
    if (troop.targetBuildingId === building.instance.id) {
      troop.targetBuildingId = undefined;
      troop.path = [];
    }
  }
}

function markDeadTroop(tick: number, troop: ActiveTroop, simEvents: BattleSimEvent[]): void {
  if (troop.hp > 0 || troop.status === "dead") {
    return;
  }

  troop.status = "dead";
  troop.hp = 0;
  troop.path = [];
  simEvents.push({
    kind: "troop_died",
    tick,
    troopId: troop.id,
    troopTypeId: troop.type.id
  });
}

function allAttackTargetsDestroyed(buildings: ActiveBuilding[]): boolean {
  return buildings.every((building) => building.status === "ruined" || building.type.category === "wall");
}

function calculateStars(destructionPercent: number, coreDestroyed: boolean): number {
  let stars = 0;
  if (destructionPercent >= 50) {
    stars += 1;
  }
  if (coreDestroyed) {
    stars += 1;
  }
  if (destructionPercent >= 100) {
    stars += 1;
  }
  return stars;
}

function calculateLoot(lootAvailable: ResourceAmount[], destructionPercent: number, stars: number): ResourceAmount[] {
  const multiplier = Math.min(
    1,
    (destructionPercent / 100) * content.economy.lootDestructionWeight + stars * content.economy.lootStarWeight
  );
  return lootAvailable.map((resource) => ({
    kind: resource.kind,
    amount: Math.floor(resource.amount * multiplier)
  }));
}

function summarizeTroops(troops: ActiveTroop[]): ArmyItem[] {
  const counts = new Map<string, number>();
  for (const troop of troops) {
    if (troop.status === "alive") {
      counts.set(troop.type.id, (counts.get(troop.type.id) ?? 0) + 1);
    }
  }

  return [...counts.entries()].map(([troopTypeId, count]) => ({ troopTypeId, count }));
}

function snapshotState(tick: number, buildings: ActiveBuilding[], troops: ActiveTroop[]): BattleStateSnapshot {
  return {
    tick,
    buildings: buildings.map(
      (building): BattleBuildingState => ({
        id: building.instance.id,
        typeId: building.type.id,
        category: building.type.category,
        x: building.instance.x,
        y: building.instance.y,
        hp: building.hp,
        maxHp: getBuildingEffectiveStats(building.type, building.instance.level).maxHp,
        status: building.status,
        assetKey:
          building.status === "ruined" && building.type.ruinedAssetKey
            ? building.type.ruinedAssetKey
            : getBuildingAssetKey(building.type, building.instance.level),
        ruinedAssetKey: building.type.ruinedAssetKey
      })
    ),
    troops: troops.map(
      (troop): BattleTroopState => ({
        id: troop.id,
        typeId: troop.type.id,
        x: roundPosition(troop.x),
        y: roundPosition(troop.y),
        hp: troop.hp,
        maxHp: troop.type.maxHp,
        status: troop.status,
        targetBuildingId: troop.targetBuildingId
      })
    )
  };
}

function buildingCenter(building: ActiveBuilding): { x: number; y: number } {
  return {
    x: building.instance.x + building.type.footprint.w / 2,
    y: building.instance.y + building.type.footprint.h / 2
  };
}

function nearestPointOnBuilding(x: number, y: number, building: ActiveBuilding): { x: number; y: number } {
  return {
    x: clamp(x, building.instance.x, building.instance.x + building.type.footprint.w),
    y: clamp(y, building.instance.y, building.instance.y + building.type.footprint.h)
  };
}

function distanceToBuildingFootprint(x: number, y: number, building: ActiveBuilding): number {
  const nearest = nearestPointOnBuilding(x, y, building);
  return getDistance(x, y, nearest.x, nearest.y);
}

function isInsideAnyBuilding(x: number, y: number, base: BaseSnapshot): boolean {
  for (const building of base.buildings) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type) {
      continue;
    }
    const insideX = x >= building.x && x < building.x + type.footprint.w;
    const insideY = y >= building.y && y < building.y + type.footprint.h;
    if (insideX && insideY) {
      return true;
    }
  }
  return false;
}

function isInsideDefenseAlertZone(x: number, y: number, base: BaseSnapshot): boolean {
  for (const building of base.buildings) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type || type.category !== "defense") {
      continue;
    }
    const insideX = x >= building.x - 1 && x < building.x + type.footprint.w + 1;
    const insideY = y >= building.y - 1 && y < building.y + type.footprint.h + 1;
    if (insideX && insideY) {
      return true;
    }
  }
  return false;
}

function buildBlockedSet(buildings: ActiveBuilding[]): Set<string> {
  const blocked = new Set<string>();
  for (const building of buildings) {
    if (building.status === "ruined") {
      continue;
    }
    for (let y = building.instance.y; y < building.instance.y + building.type.footprint.h; y += 1) {
      for (let x = building.instance.x; x < building.instance.x + building.type.footprint.w; x += 1) {
        blocked.add(pointKey({ x, y }));
      }
    }
  }
  return blocked;
}

function reconstructPath(cameFrom: Map<string, string>, currentKey: string): GridPoint[] {
  const path = [parsePointKey(currentKey)];
  let cursor = currentKey;
  while (cameFrom.has(cursor)) {
    const previous = cameFrom.get(cursor);
    if (!previous) {
      break;
    }
    path.unshift(parsePointKey(previous));
    cursor = previous;
  }
  return path;
}

function pathScore(point: GridPoint, gScore: Map<string, number>, goals: GridPoint[]): number {
  return (gScore.get(pointKey(point)) ?? Number.POSITIVE_INFINITY) + nearestManhattanDistance(point, goals);
}

function nearestManhattanDistance(point: GridPoint, goals: GridPoint[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const goal of goals) {
    best = Math.min(best, Math.abs(point.x - goal.x) + Math.abs(point.y - goal.y));
  }
  return best;
}

function aliveTroops(troops: ActiveTroop[]): ActiveTroop[] {
  return troops.filter((troop) => troop.status === "alive");
}

function isInsideMap(point: GridPoint, width: number, height: number): boolean {
  return point.x >= 0 && point.x < width && point.y >= 0 && point.y < height;
}

function clampGridPoint(point: GridPoint, width: number, height: number): GridPoint {
  return {
    x: clamp(Math.floor(point.x), 0, width - 1),
    y: clamp(Math.floor(point.y), 0, height - 1)
  };
}

function pointKey(point: GridPoint): string {
  return `${point.x},${point.y}`;
}

function parsePointKey(key: string): GridPoint {
  const [rawX, rawY] = key.split(",");
  return {
    x: Number(rawX),
    y: Number(rawY)
  };
}

function getDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundPosition(value: number): number {
  return Math.round(value * 1000) / 1000;
}
