import { content, CONTENT_VERSION } from "@fabclan/content/server";
import { getBuildingEffectiveStats } from "@fabclan/shared";
import type {
  ArmyItem,
  BaseLayout,
  BaseSnapshot,
  BattleReport,
  PlayerState,
  ResourceAmount,
  ResourceLedgerEntry
} from "@fabclan/shared";
import type { AttackSession } from "./domain/types";
import { createGameRepository } from "./repositories";

export type { AttackSession } from "./domain/types";

const now = () => new Date().toISOString();
const TROOP_QUOTA_FULL_RECOVERY_MINUTES = 360;
const repository = createGameRepository();

const defaultBase: BaseLayout = {
  id: "base-player-dev",
  ownerId: "player-dev",
  width: 20,
  height: 20,
  buildings: [
    { id: "p-core", typeId: "core", level: 1, x: 8, y: 8 },
    { id: "p-cannon", typeId: "cannon", level: 1, x: 4, y: 5 },
    { id: "p-barracks", typeId: "barracks", level: 1, x: 13, y: 10 },
    { id: "p-gold", typeId: "gold-storage", level: 1, x: 12, y: 5 },
    { id: "p-elixir", typeId: "elixir-storage", level: 1, x: 7, y: 13 }
  ]
};

const rivalBase: BaseLayout = {
  id: "base-rival-dev",
  ownerId: "player-rival",
  width: 20,
  height: 20,
  buildings: [
    { id: "r-core", typeId: "core", level: 1, x: 8, y: 8 },
    { id: "r-cannon-a", typeId: "cannon", level: 1, x: 4, y: 6 },
    { id: "r-cannon-b", typeId: "cannon", level: 1, x: 13, y: 8 },
    { id: "r-barracks", typeId: "barracks", level: 1, x: 5, y: 13 },
    { id: "r-gold", typeId: "gold-storage", level: 1, x: 10, y: 4 },
    { id: "r-elixir", typeId: "elixir-storage", level: 1, x: 11, y: 13 }
  ]
};

seedRepository();

export function getPlayer(playerId = "player-dev"): PlayerState {
  const player = repository.getPlayer(playerId);
  if (!player) {
    throw new Error(`未知玩家：${playerId}`);
  }
  normalizePlayerState(player);
  recoverResources(player);
  recoverTroopQuota(player);
  repository.savePlayer(player);
  return player;
}

export function saveBase(playerId: string, base: BaseLayout): PlayerState {
  const player = getPlayer(playerId);
  player.base = {
    ...base,
    id: player.base.id,
    ownerId: player.id,
    width: player.base.width,
    height: player.base.height,
    buildings: base.buildings
  };
  syncTroopQuotaConfig(player);
  recoverResources(player);
  clampResourcesToCapacity(player);
  repository.savePlayer(player);
  return player;
}

export function saveArmy(playerId: string, army: ArmyItem[]): PlayerState {
  const player = getPlayer(playerId);
  player.army = cloneArmy(army);
  repository.savePlayer(player);
  return player;
}

export function saveTroopLevels(playerId: string, troopLevels: Record<string, number>): PlayerState {
  const player = getPlayer(playerId);
  player.troopLevels = { ...troopLevels };
  repository.savePlayer(player);
  return player;
}

export function createSnapshot(base: BaseLayout): BaseSnapshot {
  const snapshot: BaseSnapshot = {
    ...base,
    buildings: base.buildings.map((building) => ({ ...building })),
    snapshotId: createId("snapshot"),
    createdAt: now(),
    contentVersion: CONTENT_VERSION
  };
  repository.saveSnapshot(snapshot);
  return snapshot;
}

export function createBattleId(prefix = "battle"): string {
  return createId(prefix);
}

export function createEntityId(prefix = "entity"): string {
  return createId(prefix);
}

export function addAttackSession(session: AttackSession): AttackSession {
  repository.saveAttackSession(session);
  return session;
}

export function getAttackSession(battleId: string): AttackSession {
  const session = repository.getAttackSession(battleId);
  if (!session) {
    throw new Error(`未知战斗：${battleId}`);
  }
  return session;
}

export function markSessionSubmitted(battleId: string): void {
  const session = getAttackSession(battleId);
  session.status = "submitted";
  repository.saveAttackSession(session);
}

export function grantResources(playerId: string, reason: ResourceLedgerEntry["reason"], battleId: string, deltas: ResourceAmount[]): void {
  const player = getPlayer(playerId);

  for (const delta of deltas) {
    const current = player.resources.find((resource) => resource.kind === delta.kind);
    if (current) {
      current.amount += delta.amount;
    } else {
      player.resources.push({ ...delta });
    }
  }
  clampResourcesToCapacity(player);

  repository.savePlayer(player);
  repository.addLedgerEntry({
    id: createId("ledger"),
    playerId,
    reason,
    battleId,
    deltas: cloneResources(deltas),
    createdAt: now()
  });
}

export function spendResources(playerId: string, reason: ResourceLedgerEntry["reason"], deltas: ResourceAmount[]): void {
  const player = getPlayer(playerId);

  for (const delta of deltas) {
    const current = player.resources.find((resource) => resource.kind === delta.kind);
    if (!current || current.amount < delta.amount) {
      throw new Error(`${formatResourceKind(delta.kind)}不足`);
    }
  }

  for (const delta of deltas) {
    const current = player.resources.find((resource) => resource.kind === delta.kind);
    if (current) {
      current.amount -= delta.amount;
    }
  }

  repository.savePlayer(player);
  repository.addLedgerEntry({
    id: createId("ledger"),
    playerId,
    reason,
    deltas: deltas.map((delta) => ({ kind: delta.kind, amount: -delta.amount })),
    createdAt: now()
  });
}

export function addReport(report: BattleReport): void {
  repository.addReport(report);
}

export function getReportsForPlayer(playerId: string): BattleReport[] {
  return repository.listReports().filter((report) => report.attackerId === playerId || report.defenderId === playerId);
}

export function getCampaignRewardKey(playerId: string, levelId: string): string {
  return `${playerId}:${levelId}`;
}

export function markCampaignCleared(playerId: string, levelId: string): void {
  repository.markCampaignCleared(playerId, levelId);
}

export function isCampaignCleared(playerId: string, levelId: string): boolean {
  return repository.isCampaignCleared(playerId, levelId);
}

export function getRivalPlayer(attackerId: string): PlayerState {
  const currentTime = Date.now();
  const rival = repository.listPlayers().find((player) => {
    if (player.id === attackerId) {
      return false;
    }
    return !player.shieldExpiresAt || Date.parse(player.shieldExpiresAt) <= currentTime;
  });
  if (!rival) {
    throw new Error("没有可攻击的目标");
  }
  recoverTroopQuota(rival);
  repository.savePlayer(rival);
  return rival;
}

export function spendTroopQuota(playerId: string, amount: number): void {
  const player = getPlayer(playerId);
  if (amount <= 0) {
    return;
  }
  player.troopQuota.current = Math.max(0, player.troopQuota.current - amount);
  player.troopQuota.updatedAt = now();
  repository.savePlayer(player);
}

export function adjustMerit(playerId: string, delta: number): void {
  const player = getPlayer(playerId);
  player.meritPoints = Math.max(0, player.meritPoints + delta);
  player.level = calculatePlayerLevel(player.meritPoints);
  repository.savePlayer(player);
}

export function grantShield(playerId: string, minutes: number): void {
  const player = getPlayer(playerId);
  player.shieldExpiresAt = addMinutes(now(), minutes);
  repository.savePlayer(player);
}

export function getLootPool(resources: ResourceAmount[]): ResourceAmount[] {
  return resources.map((resource) => ({
    kind: resource.kind,
    amount: Math.floor(resource.amount * content.economy.defenderLootPercent)
  }));
}

function seedRepository(): void {
  if (!repository.getPlayer("player-dev")) {
    repository.savePlayer({
      id: "player-dev",
      name: "少寨主",
      level: 1,
      meritPoints: 1200,
      shieldExpiresAt: addMinutes(now(), 120),
      troopQuota: {
        current: content.economy.startingTroopQuota,
        max: calculateTroopQuotaMax(defaultBase),
        recoverPerMinute: calculateTroopQuotaRecoverPerMinute(defaultBase),
        updatedAt: now()
      },
      resources: cloneResources(content.economy.startingResources),
      resourcesUpdatedAt: now(),
      army: cloneArmy(content.economy.startingArmy),
      troopLevels: createDefaultTroopLevels(),
      base: defaultBase
    });
  }

  if (!repository.getPlayer("player-rival")) {
    repository.savePlayer({
      id: "player-rival",
      name: "敌方山寨",
      level: 2,
      meritPoints: 1180,
      shieldExpiresAt: undefined,
      troopQuota: {
        current: calculateTroopQuotaMax(rivalBase),
        max: calculateTroopQuotaMax(rivalBase),
        recoverPerMinute: calculateTroopQuotaRecoverPerMinute(rivalBase),
        updatedAt: now()
      },
      resources: [
        { kind: "gold", amount: 2400 },
        { kind: "elixir", amount: 1800 }
      ],
      resourcesUpdatedAt: now(),
      army: cloneArmy(content.economy.startingArmy),
      troopLevels: createDefaultTroopLevels(),
      base: rivalBase
    });
  }
}

function normalizePlayerState(player: PlayerState): void {
  player.resourcesUpdatedAt ??= now();
  player.troopLevels ??= createDefaultTroopLevels();
  for (const troop of content.troops) {
    player.troopLevels[troop.id] ??= 1;
  }
  for (const kind of ["gold", "elixir"] as const) {
    if (!player.resources.some((resource) => resource.kind === kind)) {
      player.resources.push({ kind, amount: 0 });
    }
  }
  player.base = repairBaseLayout(player.base);
}

function repairBaseLayout(base: BaseLayout): BaseLayout {
  if (isBaseLayoutValid(base)) {
    return base;
  }

  const placed: BaseLayout["buildings"] = [];
  const orderedBuildings = [...base.buildings].sort((left, right) => {
    const leftType = content.buildings.find((building) => building.id === left.typeId);
    const rightType = content.buildings.find((building) => building.id === right.typeId);
    const leftPriority = leftType?.category === "core" ? 0 : leftType?.category === "wall" ? 2 : 1;
    const rightPriority = rightType?.category === "core" ? 0 : rightType?.category === "wall" ? 2 : 1;
    return leftPriority - rightPriority;
  });

  for (const building of orderedBuildings) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type) {
      continue;
    }
    const position = findNearestOpenPosition(base.width, base.height, placed, building.x, building.y, type.footprint.w, type.footprint.h);
    if (!position) {
      continue;
    }
    placed.push({ ...building, x: position.x, y: position.y });
  }

  return {
    ...base,
    buildings: placed
  };
}

function isBaseLayoutValid(base: BaseLayout): boolean {
  const occupied = new Set<string>();
  for (const building of base.buildings) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type || building.x < 0 || building.y < 0 || building.x + type.footprint.w > base.width || building.y + type.footprint.h > base.height) {
      return false;
    }
    for (let y = building.y; y < building.y + type.footprint.h; y += 1) {
      for (let x = building.x; x < building.x + type.footprint.w; x += 1) {
        const key = `${x}:${y}`;
        if (occupied.has(key)) {
          return false;
        }
        occupied.add(key);
      }
    }
  }
  return true;
}

function findNearestOpenPosition(
  width: number,
  height: number,
  placed: BaseLayout["buildings"],
  preferredX: number,
  preferredY: number,
  footprintW: number,
  footprintH: number
): { x: number; y: number } | undefined {
  const candidates: Array<{ x: number; y: number; distance: number }> = [];
  for (let y = 0; y <= height - footprintH; y += 1) {
    for (let x = 0; x <= width - footprintW; x += 1) {
      candidates.push({ x, y, distance: Math.abs(x - preferredX) + Math.abs(y - preferredY) });
    }
  }
  candidates.sort((left, right) => left.distance - right.distance);
  return candidates.find((candidate) => canPlaceAt(candidate.x, candidate.y, footprintW, footprintH, placed));
}

function canPlaceAt(x: number, y: number, footprintW: number, footprintH: number, placed: BaseLayout["buildings"]): boolean {
  for (const building of placed) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type) {
      continue;
    }
    const separated =
      x + footprintW <= building.x ||
      building.x + type.footprint.w <= x ||
      y + footprintH <= building.y ||
      building.y + type.footprint.h <= y;
    if (!separated) {
      return false;
    }
  }
  return true;
}

function recoverResources(player: PlayerState): void {
  const updatedAt = Date.parse(player.resourcesUpdatedAt);
  if (Number.isNaN(updatedAt)) {
    player.resourcesUpdatedAt = now();
    return;
  }

  const elapsedMinutes = Math.max(0, (Date.now() - updatedAt) / 60000);
  if (elapsedMinutes <= 0) {
    return;
  }

  const production = calculateResourceProduction(player.base);
  for (const resource of player.resources) {
    const perMinute = production.get(resource.kind) ?? 0;
    if (perMinute > 0) {
      resource.amount += Math.floor(perMinute * elapsedMinutes);
    }
  }
  clampResourcesToCapacity(player);
  player.resourcesUpdatedAt = now();
}

function clampResourcesToCapacity(player: PlayerState): void {
  const capacity = calculateResourceCapacity(player.base);
  for (const resource of player.resources) {
    resource.amount = Math.max(0, Math.min(resource.amount, capacity.get(resource.kind) ?? resource.amount));
  }
}

function calculateResourceProduction(base: BaseLayout): Map<ResourceAmount["kind"], number> {
  const production = new Map<ResourceAmount["kind"], number>();
  for (const building of base.buildings) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type?.stores || !type.productionPerMinute) {
      continue;
    }
    const stats = getBuildingEffectiveStats(type, building.level);
    production.set(type.stores, (production.get(type.stores) ?? 0) + (stats.productionPerMinute ?? 0));
  }
  return production;
}

function calculateResourceCapacity(base: BaseLayout): Map<ResourceAmount["kind"], number> {
  const capacity = new Map<ResourceAmount["kind"], number>([
    ["gold", 2000],
    ["elixir", 2000]
  ]);
  for (const building of base.buildings) {
    const type = content.buildings.find((candidate) => candidate.id === building.typeId);
    if (!type?.stores || !type.storageCapacity) {
      continue;
    }
    const stats = getBuildingEffectiveStats(type, building.level);
    capacity.set(type.stores, (capacity.get(type.stores) ?? 0) + (stats.storageCapacity ?? 0));
  }
  return capacity;
}

function createDefaultTroopLevels(): Record<string, number> {
  return Object.fromEntries(content.troops.map((troop) => [troop.id, 1]));
}

function createId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function recoverTroopQuota(player: PlayerState): void {
  syncTroopQuotaConfig(player);
  const updatedAt = Date.parse(player.troopQuota.updatedAt);
  if (Number.isNaN(updatedAt)) {
    player.troopQuota.updatedAt = now();
    return;
  }

  const elapsedMinutes = Math.max(0, (Date.now() - updatedAt) / 60000);
  if (elapsedMinutes <= 0 || player.troopQuota.current >= player.troopQuota.max) {
    return;
  }

  const recovered = elapsedMinutes * player.troopQuota.recoverPerMinute;
  const nextCurrent = Math.min(player.troopQuota.max, player.troopQuota.current + recovered);
  if (nextCurrent > player.troopQuota.current) {
    player.troopQuota.current = nextCurrent;
    player.troopQuota.updatedAt = now();
  }
}

function syncTroopQuotaConfig(player: PlayerState): void {
  const max = calculateTroopQuotaMax(player.base);
  player.troopQuota.max = max;
  player.troopQuota.recoverPerMinute = calculateTroopQuotaRecoverPerMinute(player.base);
  player.troopQuota.current = Math.min(player.troopQuota.current, max);
}

function calculateTroopQuotaMax(base: BaseLayout): number {
  return calculateMaxBattleHousing(getCoreLevel(base), getBarracksLevel(base)) * 3;
}

function calculateTroopQuotaRecoverPerMinute(base: BaseLayout): number {
  return calculateTroopQuotaMax(base) / TROOP_QUOTA_FULL_RECOVERY_MINUTES;
}

function getCoreLevel(base: BaseLayout): number {
  return base.buildings.find((building) => building.typeId === "core")?.level ?? 1;
}

function getBarracksLevel(base: BaseLayout): number {
  const levels = base.buildings.filter((building) => building.typeId === "barracks").map((building) => building.level);
  return levels.length > 0 ? Math.max(...levels) : 0;
}

function calculateMaxBattleHousing(coreLevel: number, barracksLevel: number): number {
  if (barracksLevel <= 0) {
    return 0;
  }
  return 20 + coreLevel * 10 + barracksLevel * 10;
}

function calculatePlayerLevel(meritPoints: number): number {
  return Math.max(1, Math.floor(meritPoints / 500) + 1);
}

function addMinutes(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60000).toISOString();
}

function cloneResources(resources: ResourceAmount[]): ResourceAmount[] {
  return resources.map((resource) => ({ ...resource }));
}

function cloneArmy(army: ArmyItem[]): ArmyItem[] {
  return army.map((item) => ({ ...item }));
}

function formatResourceKind(kind: ResourceAmount["kind"]): string {
  return kind === "gold" ? "金币" : "圣水";
}
