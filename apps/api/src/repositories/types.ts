import type {
  BaseSnapshot,
  BattleReport,
  PlayerState,
  ResourceLedgerEntry
} from "@fabclan/shared";
import type { AttackSession } from "../domain/types";

export type GameRepository = {
  getPlayer(playerId: string): PlayerState | undefined;
  listPlayers(): PlayerState[];
  savePlayer(player: PlayerState): void;
  saveSnapshot(snapshot: BaseSnapshot): void;
  saveAttackSession(session: AttackSession): void;
  getAttackSession(battleId: string): AttackSession | undefined;
  addReport(report: BattleReport): void;
  listReports(): BattleReport[];
  addLedgerEntry(entry: ResourceLedgerEntry): void;
  markCampaignCleared(playerId: string, levelId: string): void;
  isCampaignCleared(playerId: string, levelId: string): boolean;
};
