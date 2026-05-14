import type { GameRepository } from "./types";
import { createSqliteGameRepository } from "./sqlite";

export type { GameRepository } from "./types";

export function createGameRepository(): GameRepository {
  const driver = process.env.FABCLAN_DB_DRIVER ?? "sqlite";

  switch (driver) {
    case "sqlite":
      return createSqliteGameRepository();
    default:
      throw new Error(`不支持的数据仓储：${driver}`);
  }
}
