import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  BaseSnapshot,
  BattleReport,
  PlayerState,
  ResourceLedgerEntry
} from "@fabclan/shared";
import type { AttackSession } from "../domain/types";
import type { GameRepository } from "./types";

type JsonRow = {
  json: string;
};

const defaultDbPath = fileURLToPath(new URL("../../../../data/fabclan.sqlite", import.meta.url));

export function createSqliteGameRepository(path = process.env.FABCLAN_DB_PATH ?? defaultDbPath): GameRepository {
  return new SqliteGameRepository(path);
}

class SqliteGameRepository implements GameRepository {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    this.migrate();
  }

  getPlayer(playerId: string): PlayerState | undefined {
    return this.getJson<PlayerState>("SELECT json FROM players WHERE id = ?", playerId);
  }

  listPlayers(): PlayerState[] {
    return this.allJson<PlayerState>("SELECT json FROM players ORDER BY id");
  }

  savePlayer(player: PlayerState): void {
    this.db
      .prepare(
        `INSERT INTO players (id, json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`
      )
      .run(player.id, serialize(player), new Date().toISOString());
  }

  saveSnapshot(snapshot: BaseSnapshot): void {
    this.db
      .prepare(
        `INSERT INTO base_snapshots (snapshot_id, base_id, owner_id, created_at, json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(snapshot_id) DO UPDATE SET json = excluded.json`
      )
      .run(snapshot.snapshotId, snapshot.id, snapshot.ownerId, snapshot.createdAt, serialize(snapshot));
  }

  saveAttackSession(session: AttackSession): void {
    this.db
      .prepare(
        `INSERT INTO attack_sessions (battle_id, attacker_id, defender_id, mode, status, created_at, json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(battle_id) DO UPDATE SET status = excluded.status, json = excluded.json`
      )
      .run(session.battleId, session.attackerId, session.defenderId, session.mode, session.status, session.createdAt, serialize(session));
  }

  getAttackSession(battleId: string): AttackSession | undefined {
    return this.getJson<AttackSession>("SELECT json FROM attack_sessions WHERE battle_id = ?", battleId);
  }

  addReport(report: BattleReport): void {
    this.db
      .prepare(
        `INSERT INTO battle_reports (battle_id, attacker_id, defender_id, mode, created_at, json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(battle_id) DO UPDATE SET json = excluded.json`
      )
      .run(report.battleId, report.attackerId, report.defenderId, report.mode, report.createdAt, serialize(report));
  }

  listReports(): BattleReport[] {
    return this.allJson<BattleReport>("SELECT json FROM battle_reports ORDER BY created_at DESC");
  }

  addLedgerEntry(entry: ResourceLedgerEntry): void {
    this.db
      .prepare(
        `INSERT INTO resource_ledger (id, player_id, battle_id, reason, created_at, json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET json = excluded.json`
      )
      .run(entry.id, entry.playerId, entry.battleId ?? null, entry.reason, entry.createdAt, serialize(entry));
  }

  markCampaignCleared(playerId: string, levelId: string): void {
    this.db
      .prepare(
        `INSERT INTO campaign_clears (player_id, level_id, cleared_at)
         VALUES (?, ?, ?)
         ON CONFLICT(player_id, level_id) DO NOTHING`
      )
      .run(playerId, levelId, new Date().toISOString());
  }

  isCampaignCleared(playerId: string, levelId: string): boolean {
    const row = this.db.prepare("SELECT 1 AS found FROM campaign_clears WHERE player_id = ? AND level_id = ?").get(playerId, levelId);
    return Boolean(row);
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS base_snapshots (
        snapshot_id TEXT PRIMARY KEY,
        base_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attack_sessions (
        battle_id TEXT PRIMARY KEY,
        attacker_id TEXT NOT NULL,
        defender_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS attack_sessions_attacker_idx ON attack_sessions(attacker_id);
      CREATE INDEX IF NOT EXISTS attack_sessions_defender_idx ON attack_sessions(defender_id);

      CREATE TABLE IF NOT EXISTS battle_reports (
        battle_id TEXT PRIMARY KEY,
        attacker_id TEXT NOT NULL,
        defender_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        created_at TEXT NOT NULL,
        json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS battle_reports_attacker_idx ON battle_reports(attacker_id);
      CREATE INDEX IF NOT EXISTS battle_reports_defender_idx ON battle_reports(defender_id);

      CREATE TABLE IF NOT EXISTS resource_ledger (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        battle_id TEXT,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL,
        json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS resource_ledger_player_idx ON resource_ledger(player_id);

      CREATE TABLE IF NOT EXISTS campaign_clears (
        player_id TEXT NOT NULL,
        level_id TEXT NOT NULL,
        cleared_at TEXT NOT NULL,
        PRIMARY KEY (player_id, level_id)
      );
    `);
  }

  private getJson<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    const row = this.db.prepare(sql).get(...params) as JsonRow | undefined;
    return row ? parseJson<T>(row.json) : undefined;
  }

  private allJson<T>(sql: string, ...params: SQLInputValue[]): T[] {
    const rows = this.db.prepare(sql).all(...params) as JsonRow[];
    return rows.map((row) => parseJson<T>(row.json));
  }
}

function serialize(value: unknown): string {
  return JSON.stringify(value);
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}
