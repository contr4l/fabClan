import type {
  BaseLayout,
  BattleLiveStats,
  BattleStartPayload,
  ContentBundle,
  DeploymentEvent
} from "@fabclan/shared";
import Phaser from "phaser";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { FabScene, type SceneMode } from "../game/FabScene";

type GameCanvasProps = {
  mode: SceneMode;
  base: BaseLayout;
  content?: ContentBundle;
  battle?: BattleStartPayload;
  combatActive?: boolean;
  battlePhase?: "scouting" | "combat";
  scoutRemainingSeconds?: number;
  battleStats?: BattleLiveStats | null;
  deploymentCounts?: Map<string, number>;
  pendingBuildingTypeId?: string;
  selectedTroopId?: string;
  selectedBuildingId?: string;
  onBaseChange?: (base: BaseLayout) => void;
  onBuildingSelect?: (buildingId: string) => void;
  onConfirmBuild?: (typeId: string, x: number, y: number) => boolean | Promise<boolean>;
  onCancelBuild?: () => void;
  onDeploy?: (event: DeploymentEvent) => void;
  onTroopSelect?: (troopTypeId: string) => void;
  onStartCombat?: () => void;
  onResearch?: () => void;
  onBattleStats?: (stats: BattleLiveStats) => void;
  onBattleEnd?: (stats: BattleLiveStats) => void;
  children?: ReactNode;
};

export function GameCanvas({
  mode,
  base,
  content,
  battle,
  combatActive,
  battlePhase,
  scoutRemainingSeconds,
  battleStats,
  deploymentCounts,
  pendingBuildingTypeId,
  selectedTroopId,
  selectedBuildingId,
  onBaseChange,
  onBuildingSelect,
  onConfirmBuild,
  onCancelBuild,
  onDeploy,
  onTroopSelect,
  onStartCombat,
  onResearch,
  onBattleStats,
  onBattleEnd,
  children
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const scene = new FabScene({
      mode,
      base,
      content,
      battle,
      pendingBuildingTypeId,
      selectedTroopId,
      selectedBuildingId,
      onBaseChange,
      onBuildingSelect,
      onConfirmBuild,
      onCancelBuild,
      onDeploy,
      combatActive,
      onCombatStart: onStartCombat,
      onBattleStats,
      onBattleEnd
    });

    gameRef.current = new Phaser.Game({
      type: Phaser.AUTO,
      parent: containerRef.current,
      width: 1200,
      height: 760,
      backgroundColor: "#eef3f8",
      scene,
      render: {
        pixelArt: false,
        antialias: true
      }
    });

    return () => {
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
  }, [base.id, battle?.battleId, content?.version, mode]);

  useEffect(() => {
    const scene = gameRef.current?.scene.getScene("fab-scene");
    if (scene instanceof FabScene) {
      scene.setSelectedTroop(selectedTroopId);
    }
  }, [selectedTroopId]);

  useEffect(() => {
    const scene = gameRef.current?.scene.getScene("fab-scene");
    if (scene instanceof FabScene) {
      scene.setSelectedBuilding(selectedBuildingId);
    }
  }, [selectedBuildingId]);

  useEffect(() => {
    const scene = gameRef.current?.scene.getScene("fab-scene");
    if (scene instanceof FabScene) {
      scene.setPendingBuilding(pendingBuildingTypeId);
    }
  }, [pendingBuildingTypeId]);

  useEffect(() => {
    const scene = gameRef.current?.scene.getScene("fab-scene");
    if (scene instanceof FabScene) {
      scene.setCombatActive(Boolean(combatActive));
    }
  }, [combatActive]);

  return (
    <div className="game-canvas-shell">
      <div className="game-canvas" ref={containerRef} />
      {mode === "battle" && battle && content && (
        <BattleBoardHud
          battle={battle}
          battleStats={battleStats}
          content={content}
          deploymentCounts={deploymentCounts}
          phase={battlePhase ?? "combat"}
          scoutRemainingSeconds={scoutRemainingSeconds ?? 0}
          selectedTroopId={selectedTroopId}
          submitting={Boolean(battleStats?.ended)}
          onTroopSelect={onTroopSelect}
          onResearch={onResearch}
        />
      )}
      {children}
    </div>
  );
}

type BattleBoardHudProps = {
  battle: BattleStartPayload;
  battleStats?: BattleLiveStats | null;
  content: ContentBundle;
  deploymentCounts?: Map<string, number>;
  phase: "scouting" | "combat";
  scoutRemainingSeconds: number;
  selectedTroopId?: string;
  submitting: boolean;
  onTroopSelect?: (troopTypeId: string) => void;
  onResearch?: () => void;
};

function BattleBoardHud({
  battle,
  battleStats,
  content,
  deploymentCounts = new Map(),
  phase,
  scoutRemainingSeconds,
  selectedTroopId,
  submitting,
  onTroopSelect,
  onResearch
}: BattleBoardHudProps) {
  const troopById = new Map(content.troops.map((troop) => [troop.id, troop]));
  const deployedHousing = battle.army.reduce((total, item) => {
    const troop = troopById.get(item.troopTypeId);
    return total + (deploymentCounts.get(item.troopTypeId) ?? 0) * (troop?.housing ?? 0);
  }, 0);
  const armyHousing = battle.army.reduce((total, item) => {
    const troop = troopById.get(item.troopTypeId);
    return total + item.count * (troop?.housing ?? 0);
  }, 0);
  const maxHousing = battle.maxHousing || armyHousing;
  const availableHousing = Math.min(maxHousing, armyHousing);
  const remainingHousing = Math.max(0, availableHousing - deployedHousing);
  const stars = battleStats?.stars ?? 0;
  const destructionPercent = battleStats?.destructionPercent ?? 0;

  return (
    <div className="battle-board-hud" aria-label="战斗棋盘操作">
      <div className="board-force-bar">
        <strong>{phase === "scouting" ? `侦察倒计时 ${scoutRemainingSeconds}秒` : `剩余兵力 ${remainingHousing}/${maxHousing}`}</strong>
        <span>{phase === "scouting" ? "放下第一个兵将开始战斗" : `大殿${battle.coreLevel}级 · 演武营${battle.barracksLevel}级`}</span>
      </div>

      {phase === "scouting" && battle.mode === "pvp" && (
        <div className="scout-action-bar">
          <button type="button" onClick={onResearch}>
            重新搜寻
          </button>
        </div>
      )}

      <div className="battle-troop-bar" aria-label="派兵">
        {battle.army.map((item) => {
          const troop = troopById.get(item.troopTypeId);
          if (!troop) {
            return null;
          }
          const deployed = deploymentCounts.get(item.troopTypeId) ?? 0;
          const remainingCount = Math.max(0, item.count - deployed);
          const deployableByHousing = Math.floor(remainingHousing / troop.housing);
          const deployableCount = Math.max(0, Math.min(remainingCount, deployableByHousing));
          const disabled = submitting || deployableCount === 0;
          return (
            <button
              className={selectedTroopId === troop.id ? "battle-troop-button selected" : "battle-troop-button"}
              disabled={disabled}
              key={troop.id}
              onClick={() => onTroopSelect?.(troop.id)}
              title={`${troop.displayName} · 人口 ${troop.housing} · 可派 ${deployableCount}`}
            >
              <img src={content.assets.sprites[troop.assetKey]} alt={troop.displayName} />
              <span className="troop-population">人{troop.housing}</span>
              <span className="troop-deployable">可{deployableCount}</span>
            </button>
          );
        })}
      </div>

      <div className="board-star-track" aria-label={`当前${stars}星`}>
        {[1, 2, 3].map((star) => (
          <span className={star <= stars ? "board-star filled" : "board-star"} key={star}>
            ★
          </span>
        ))}
      </div>

      <div className="board-destruction-meter" aria-label={`当前摧毁率${destructionPercent}%`}>
        <strong>{destructionPercent}%</strong>
        <span>摧毁率</span>
      </div>
    </div>
  );
}
