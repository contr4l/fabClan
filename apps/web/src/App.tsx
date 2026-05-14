import { content } from "@fabclan/content";
import {
  getBuildingAssetKey,
  getBuildingEffectiveStats,
  getTroopEffectiveStats,
  MAX_TROOP_LEVEL
} from "@fabclan/shared";
import type {
  ArmyItem,
  BaseLayout,
  BattleEndReason,
  BattleLiveStats,
  BattleReport,
  BattleResult,
  BattleStartPayload,
  BuildingType,
  CampaignLevel,
  DeploymentEvent,
  BuildingInstance,
  ContentBundle,
  PlayerState,
  ResourceAmount,
  TroopType
} from "@fabclan/shared";
import { ArrowUp, CheckCircle2, Crosshair, FileText, Hammer, Info, Lock, Map as MapIcon, Minus, Plus, Save, ScrollText, Star, Swords, Trophy, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api/client";
import { GameCanvas } from "./components/GameCanvas";
import { cloneBase } from "./game/FabScene";

type View = "base" | "campaign" | "pvp" | "reports";
type BuildingPanelMode = "actions" | "details" | "upgrade";

type ActiveBattle = {
  levelId?: string;
  session: BattleStartPayload;
  events: DeploymentEvent[];
  phase: "scouting" | "combat";
  scoutEndsAt: number;
};

const resourceOrder: ResourceAmount["kind"][] = ["gold", "elixir"];
const SCOUT_SECONDS = 15;

function createScoutingBattle(session: BattleStartPayload, levelId?: string): ActiveBattle {
  return {
    levelId,
    session,
    events: [],
    phase: "scouting",
    scoutEndsAt: Date.now() + SCOUT_SECONDS * 1000
  };
}

export function App() {
  const [view, setView] = useState<View>("base");
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [baseDraft, setBaseDraft] = useState<BaseLayout | null>(null);
  const [activeBattle, setActiveBattle] = useState<ActiveBattle | null>(null);
  const [selectedTroopId, setSelectedTroopId] = useState("infantry");
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | undefined>();
  const [lastResult, setLastResult] = useState<BattleResult | null>(null);
  const [battleStats, setBattleStats] = useState<BattleLiveStats | null>(null);
  const [reports, setReports] = useState<BattleReport[]>([]);
  const [status, setStatus] = useState("加载中");
  const [gameContent, setGameContent] = useState<ContentBundle>(content);
  const [pendingBuildingTypeId, setPendingBuildingTypeId] = useState<string | undefined>();
  const [buildPaletteOpen, setBuildPaletteOpen] = useState(false);
  const [buildingPanelMode, setBuildingPanelMode] = useState<BuildingPanelMode>("actions");
  const [sceneRevision, setSceneRevision] = useState(0);
  const [completedCampaignLevelIds, setCompletedCampaignLevelIds] = useState<Set<string>>(() => new Set());
  const activeBattleRef = useRef<ActiveBattle | null>(null);
  const submittingBattleRef = useRef(false);
  const [submittingBattle, setSubmittingBattle] = useState(false);
  const [savingArmy, setSavingArmy] = useState(false);
  const [scoutClock, setScoutClock] = useState(Date.now());

  activeBattleRef.current = activeBattle;

  useEffect(() => {
    void loadPlayer();
  }, []);

  const battleBase = activeBattle?.session.base;
  const deploymentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of activeBattle?.events ?? []) {
      counts.set(event.troopTypeId, (counts.get(event.troopTypeId) ?? 0) + event.count);
    }
    return counts;
  }, [activeBattle?.events]);
  const scoutRemainingSeconds =
    activeBattle?.phase === "scouting" ? Math.max(0, Math.ceil((activeBattle.scoutEndsAt - scoutClock) / 1000)) : 0;

  useEffect(() => {
    if (!activeBattle || activeBattle.phase !== "scouting") {
      return;
    }
    const timer = window.setInterval(() => setScoutClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [activeBattle?.session.battleId, activeBattle?.phase]);

  useEffect(() => {
    if (!activeBattle || activeBattle.phase !== "scouting" || scoutRemainingSeconds > 0) {
      return;
    }
    beginCombat();
  }, [activeBattle?.session.battleId, activeBattle?.phase, scoutRemainingSeconds]);

  async function loadPlayer() {
    try {
      const [nextPlayer, nextContent] = await Promise.all([api.getMe(), api.getContent()]);
      setGameContent(nextContent);
      setPlayer(nextPlayer);
      setBaseDraft(cloneBase(nextPlayer.base));
      setStatus("就绪");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }

  async function saveBase() {
    if (!baseDraft) {
      return;
    }

    setStatus("正在保存阵型");
    try {
      const nextPlayer = await api.saveBase(baseDraft);
      setPlayer(nextPlayer);
      setBaseDraft(cloneBase(nextPlayer.base));
      setStatus("阵型已保存");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }

  function openCampaign() {
    setPendingBuildingTypeId(undefined);
    setBuildPaletteOpen(false);
    setView("campaign");
    setStatus("战役地图");
    setBattleStats(null);
    setActiveBattle((current) => {
      const next = current?.session.mode === "campaign" ? current : null;
      activeBattleRef.current = next;
      return next;
    });
  }

  async function startCampaign(levelId: string) {
    setStatus("正在进入战役");
    setPendingBuildingTypeId(undefined);
    setBuildPaletteOpen(false);
    setView("campaign");
    setLastResult(null);
    setBattleStats(null);
    activeBattleRef.current = null;
    setActiveBattle(null);
    try {
      const session = await api.startCampaign(levelId);
      const nextBattle = createScoutingBattle(session, levelId);
      activeBattleRef.current = nextBattle;
      setActiveBattle(nextBattle);
      setSelectedTroopId(session.army[0]?.troopTypeId ?? "infantry");
      setStatus("战役已准备");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }

  async function startPvp() {
    setStatus("正在搜索目标");
    setPendingBuildingTypeId(undefined);
    setBuildPaletteOpen(false);
    setView("pvp");
    setLastResult(null);
    setBattleStats(null);
    activeBattleRef.current = null;
    setActiveBattle(null);
    try {
      const session = await api.matchPvp();
      const nextBattle = createScoutingBattle(session);
      activeBattleRef.current = nextBattle;
      setActiveBattle(nextBattle);
      setSelectedTroopId(session.army[0]?.troopTypeId ?? "infantry");
      setStatus("掠夺目标已载入");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }

  async function submitBattle(endReason?: BattleEndReason) {
    const battle = activeBattleRef.current;
    if (!battle || submittingBattleRef.current) {
      return;
    }

    submittingBattleRef.current = true;
    setSubmittingBattle(true);
    setStatus(endReason ? `${formatBattleEndReason(endReason)}，正在结算战斗` : "正在结算战斗");
    try {
      const payload = {
        battleId: battle.session.battleId,
        events: battle.events
      };
      const resolvedCampaignLevelId = battle.session.mode === "campaign" ? battle.levelId : undefined;
      const response = resolvedCampaignLevelId
        ? await api.submitCampaign(resolvedCampaignLevelId, payload)
        : await api.submitPvp(payload);

      setPlayer(response.player);
      setLastResult(response.result);
      activeBattleRef.current = null;
      setActiveBattle(null);
      if (resolvedCampaignLevelId) {
        setCompletedCampaignLevelIds((current) => new Set(current).add(resolvedCampaignLevelId));
      }
      setStatus("战斗已结算");
    } catch (error) {
      setStatus(getErrorMessage(error));
    } finally {
      submittingBattleRef.current = false;
      setSubmittingBattle(false);
    }
  }

  async function loadReports() {
    setView("reports");
    setStatus("正在加载战报");
    try {
      setReports(await api.getReports());
      setStatus("战报已加载");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }

  function recordDeployment(event: DeploymentEvent) {
    setActiveBattle((current) => {
      if (!current) {
        return current;
      }
      const next = {
        ...current,
        phase: "combat" as const,
        events: [...current.events, event]
      };
      activeBattleRef.current = next;
      return next;
    });
  }

  const handleBattleStats = useCallback((stats: BattleLiveStats) => {
    setBattleStats(stats);
  }, []);

  const handleBattleEnd = useCallback((stats: BattleLiveStats) => {
    setBattleStats(stats);
    void submitBattle(stats.endReason);
  }, []);

  const beginCombat = useCallback(() => {
    setActiveBattle((current) => {
      if (!current || current.phase === "combat") {
        return current;
      }
      const next = { ...current, phase: "combat" as const };
      activeBattleRef.current = next;
      return next;
    });
    setBattleStats(null);
    setStatus("战斗开始");
  }, []);

  const baseForCanvas = view === "base" ? baseDraft : battleBase;
  const selectedBuilding = baseDraft?.buildings.find((building) => building.id === selectedBuildingId);
  const campaignLevels = useMemo(() => getOrderedCampaignLevels(gameContent.campaignLevels), [gameContent.campaignLevels]);

  return (
    <main className="app-shell">
      <aside className="side-panel">
        <div className="brand-row">
          <div className="brand-mark">铸</div>
          <div>
            <h1>铸寨</h1>
            <p>{status}</p>
          </div>
        </div>

        <section className="resource-strip" aria-label="资源">
          {resourceOrder.map((kind) => (
            <div className="resource" key={kind}>
              <img src={gameContent.assets.sprites[`ui.${kind}`] ?? `/assets/ui/${kind}.png`} alt="" />
              <span>{player?.resources.find((resource) => resource.kind === kind)?.amount ?? 0}</span>
            </div>
          ))}
        </section>

        {player && (
          <section className="commander-strip" aria-label="玩家状态">
            <div>
              <strong>{Math.floor(player.troopQuota.current)}/{player.troopQuota.max}</strong>
              <span>可用人口</span>
            </div>
            <div>
              <strong>{player.meritPoints}</strong>
              <span>功勋 · {player.level}级</span>
            </div>
            <div>
              <strong>{formatShieldTime(player.shieldExpiresAt)}</strong>
              <span>护盾</span>
            </div>
          </section>
        )}

        <nav className="nav-stack" aria-label="主导航">
          <button className={view === "base" ? "active" : ""} onClick={() => setView("base")}>
            <Hammer size={18} /> 主城
          </button>
          <button className={view === "campaign" ? "active" : ""} onClick={openCampaign}>
            <Swords size={18} /> 战役
          </button>
          <button className={view === "pvp" ? "active" : ""} onClick={startPvp}>
            <Crosshair size={18} /> 掠夺
          </button>
          <button className={view === "reports" ? "active" : ""} onClick={loadReports}>
            <ScrollText size={18} /> 战报
          </button>
        </nav>

        {view === "base" && (
          <section className="tool-section">
            <button className="primary-action" onClick={saveBase}>
              <Save size={18} /> 保存阵型
            </button>
          </section>
        )}

        {view === "campaign" && !activeBattle && (
          <section className="tool-section campaign-brief">
            <h2>战役</h2>
            <div className="campaign-mini-list">
              {campaignLevels.map((level, index) => {
                const availability = getCampaignLevelAvailability(level, index, campaignLevels, completedCampaignLevelIds);
                const difficulty = getCampaignDifficulty(level, index);
                return (
                  <button
                    className={`campaign-mini-row ${availability}`}
                    disabled={availability === "locked"}
                    key={level.id}
                    onClick={() => void startCampaign(level.id)}
                  >
                    <span className="campaign-mini-index">{index + 1}</span>
                    <span>
                      <strong>{level.displayName}</strong>
                      <small>{difficulty.label} · {formatCost(level.firstClearRewards)}</small>
                    </span>
                    {availability === "locked" ? <Lock size={15} /> : <Swords size={15} />}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {(view === "campaign" || view === "pvp") && activeBattle && (
          <section className="tool-section">
            <h2>{activeBattle.phase === "scouting" ? "侦察" : "战斗"}</h2>
            {activeBattle.phase === "scouting" ? (
              <>
                <div className="battle-stats" aria-label="侦察状态">
                  <div className="battle-stat-main">
                    <span>{scoutRemainingSeconds}</span>
                    <small>侦察倒计时</small>
                  </div>
                </div>
                {activeBattle.session.mode === "pvp" && (
                  <button className="primary-action" onClick={startPvp}>
                    <Crosshair size={18} /> 重新搜寻
                  </button>
                )}
                <p className="muted-copy">放下第一个兵即可开始进攻；倒计时结束后自动开战。</p>
              </>
            ) : (
              <>
                {battleStats && <BattleStatsPanel stats={battleStats} />}
                <button className="primary-action" disabled={submittingBattle} onClick={() => void submitBattle()}>
                  <FileText size={18} /> {submittingBattle ? "结算中" : "结算战斗"}
                </button>
              </>
            )}
          </section>
        )}

        {lastResult && (
          <section className="result-panel">
            <h2>上次战果</h2>
            <p>{lastResult.stars}星，摧毁率 {lastResult.destructionPercent}%</p>
            <div className="loot-row">
              {lastResult.loot.map((loot) => (
                <span key={loot.kind}>{formatResourceKind(loot.kind)}：{loot.amount}</span>
              ))}
            </div>
          </section>
        )}
      </aside>

      <section className="stage">
        {view === "reports" ? (
          <ReportsView reports={reports} />
        ) : view === "campaign" && !activeBattle ? (
          <CampaignMap
            content={gameContent}
            levels={campaignLevels}
            completedLevelIds={completedCampaignLevelIds}
            onStart={(levelId) => void startCampaign(levelId)}
          />
        ) : baseForCanvas ? (
          <GameCanvas
            key={`${view}-${activeBattle?.session.battleId ?? `${baseForCanvas.id}-${sceneRevision}`}`}
            mode={view === "base" ? "base" : "battle"}
            base={baseForCanvas}
            content={gameContent}
            battle={activeBattle?.session}
            combatActive={activeBattle?.phase === "combat"}
            battlePhase={activeBattle?.phase}
            scoutRemainingSeconds={scoutRemainingSeconds}
            battleStats={battleStats}
            deploymentCounts={deploymentCounts}
            pendingBuildingTypeId={view === "base" ? pendingBuildingTypeId : undefined}
            selectedTroopId={selectedTroopId}
            selectedBuildingId={selectedBuildingId}
            onBaseChange={setBaseDraft}
            onBuildingSelect={selectBuilding}
            onConfirmBuild={confirmBuildingPlacement}
            onCancelBuild={cancelBuildingPlacement}
            onDeploy={recordDeployment}
            onTroopSelect={setSelectedTroopId}
            onStartCombat={beginCombat}
            onResearch={activeBattle?.session.mode === "pvp" ? startPvp : undefined}
            onBattleStats={handleBattleStats}
            onBattleEnd={handleBattleEnd}
          >
            {view === "base" && player && baseDraft && (
              <BaseBoardHud
                buildings={gameContent.buildings}
                base={baseDraft}
                player={player}
                gameContent={gameContent}
                paletteOpen={buildPaletteOpen}
                pendingBuildingTypeId={pendingBuildingTypeId}
                selectedBuilding={selectedBuilding}
                panelMode={buildingPanelMode}
                onTogglePalette={() => {
                  setBuildPaletteOpen((open) => !open);
                  setSelectedBuildingId(undefined);
                  setBuildingPanelMode("actions");
                }}
                onSelectBuild={(typeId) => beginBuildingPlacement(typeId)}
                onCancelBuild={cancelBuildingPlacement}
                onCloseBuilding={() => setSelectedBuildingId(undefined)}
                onShowDetails={() => setBuildingPanelMode("details")}
                onShowUpgrade={() => setBuildingPanelMode("upgrade")}
                onBackToActions={() => setBuildingPanelMode("actions")}
                onConfirmUpgrade={() => selectedBuilding && void upgradeBuilding(selectedBuilding.id)}
                onTroopUpgrade={(troopTypeId) => void upgradeTroop(troopTypeId)}
                savingArmy={savingArmy}
                onArmyChange={(troopTypeId, delta) => void updateArmy(troopTypeId, delta)}
              />
            )}
          </GameCanvas>
        ) : (
          <StageMessage title={view === "pvp" ? "正在搜索目标" : "加载中"} />
        )}
      </section>
    </main>
  );

  function selectBuilding(buildingId: string) {
    setPendingBuildingTypeId(undefined);
    setBuildPaletteOpen(false);
    setSelectedBuildingId(buildingId);
    setBuildingPanelMode("actions");
  }

  function beginBuildingPlacement(typeId: string) {
    const building = gameContent.buildings.find((candidate) => candidate.id === typeId);
    setView("base");
    setSelectedBuildingId(undefined);
    setBuildingPanelMode("actions");
    setBuildPaletteOpen(false);
    setPendingBuildingTypeId(typeId);
    setStatus(`放置${building?.displayName ?? typeId}`);
  }

  function cancelBuildingPlacement() {
    setPendingBuildingTypeId(undefined);
    setStatus("已取消建造");
  }

  async function confirmBuildingPlacement(typeId: string, x: number, y: number): Promise<boolean> {
    setStatus("正在建造");
    try {
      const nextPlayer = await api.buildBuilding(typeId, { x, y });
      setPlayer(nextPlayer);
      setBaseDraft(cloneBase(nextPlayer.base));
      setPendingBuildingTypeId(undefined);
      setSelectedBuildingId(nextPlayer.base.buildings[nextPlayer.base.buildings.length - 1]?.id);
      setBuildingPanelMode("actions");
      setSceneRevision((revision) => revision + 1);
      setStatus("建筑已放置");
      return true;
    } catch (error) {
      setStatus(getErrorMessage(error));
      return false;
    }
  }

  async function upgradeBuilding(buildingId: string) {
    setStatus("正在升级");
    try {
      const nextPlayer = await api.upgradeBuilding(buildingId);
      setPlayer(nextPlayer);
      setBaseDraft(cloneBase(nextPlayer.base));
      setSelectedBuildingId(buildingId);
      setBuildingPanelMode("actions");
      setSceneRevision((revision) => revision + 1);
      setStatus("升级完成");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }

  async function updateArmy(troopTypeId: string, delta: number) {
    if (!player || savingArmy) {
      return;
    }

    const troop = gameContent.troops.find((candidate) => candidate.id === troopTypeId);
    if (!troop) {
      return;
    }

    const currentCount = player.army.find((item) => item.troopTypeId === troopTypeId)?.count ?? 0;
    const nextCount = Math.max(0, currentCount + delta);
    const nextArmy = player.army
      .filter((item) => item.troopTypeId !== troopTypeId)
      .concat(nextCount > 0 ? [{ troopTypeId, count: nextCount }] : [])
      .sort((left, right) => getTroopOrder(left.troopTypeId, gameContent) - getTroopOrder(right.troopTypeId, gameContent));

    setSavingArmy(true);
    setStatus("正在整编部队");
    try {
      const nextPlayer = await api.saveArmy({ army: nextArmy });
      setPlayer(nextPlayer);
      setStatus("编队已更新");
    } catch (error) {
      setStatus(getErrorMessage(error));
    } finally {
      setSavingArmy(false);
    }
  }

  async function upgradeTroop(troopTypeId: string) {
    setStatus("正在研究兵种");
    try {
      const nextPlayer = await api.upgradeTroop(troopTypeId);
      setPlayer(nextPlayer);
      setBaseDraft(cloneBase(nextPlayer.base));
      setStatus("兵种研究完成");
    } catch (error) {
      setStatus(getErrorMessage(error));
    }
  }
}

function BaseBoardHud({
  buildings,
  base,
  player,
  gameContent,
  paletteOpen,
  pendingBuildingTypeId,
  selectedBuilding,
  panelMode,
  onTogglePalette,
  onSelectBuild,
  onCancelBuild,
  onCloseBuilding,
  onShowDetails,
  onShowUpgrade,
  onBackToActions,
  onConfirmUpgrade,
  onTroopUpgrade,
  savingArmy,
  onArmyChange
}: {
  buildings: BuildingType[];
  base: BaseLayout;
  player: PlayerState;
  gameContent: ContentBundle;
  paletteOpen: boolean;
  pendingBuildingTypeId?: string;
  selectedBuilding?: BuildingInstance;
  panelMode: BuildingPanelMode;
  onTogglePalette: () => void;
  onSelectBuild: (typeId: string) => void;
  onCancelBuild: () => void;
  onCloseBuilding: () => void;
  onShowDetails: () => void;
  onShowUpgrade: () => void;
  onBackToActions: () => void;
  onConfirmUpgrade: () => void;
  onTroopUpgrade: (troopTypeId: string) => void;
  savingArmy: boolean;
  onArmyChange: (troopTypeId: string, delta: number) => void;
}) {
  const pendingType = pendingBuildingTypeId ? buildings.find((building) => building.id === pendingBuildingTypeId) : undefined;

  return (
    <div className="base-board-hud" aria-label="主城棋盘操作">
      <button className="board-build-fab" disabled={Boolean(pendingType)} type="button" onClick={onTogglePalette}>
        {paletteOpen ? <X size={18} /> : <Hammer size={18} />}
        <span>{paletteOpen ? "关闭" : "建造"}</span>
      </button>

      {pendingType && (
        <div className="board-placement-hint">
          <div>
            <strong>放置{pendingType.displayName}</strong>
            <span>拖动预览到棋盘位置，点击绿色确认按钮完成建造。</span>
          </div>
          <button type="button" onClick={onCancelBuild}>
            <X size={16} /> 取消
          </button>
        </div>
      )}

      {paletteOpen && !pendingType && (
        <section className="board-build-palette" aria-label="选择建筑">
          <div className="board-panel-header">
            <div>
              <h2>选择建筑</h2>
              <span>选择后在棋盘上确认建造位置</span>
            </div>
          </div>
          <div className="board-build-list">
            {buildings.map((building) => {
              const enabled = canBuild(player, base, building.id, gameContent);
              return (
                <button
                  className="board-build-option"
                  disabled={!enabled}
                  key={building.id}
                  onClick={() => onSelectBuild(building.id)}
                  type="button"
                >
                  <img src={gameContent.assets.sprites[getBuildingAssetKey(building, 1)]} alt="" />
                  <span>
                    <strong>{building.displayName}</strong>
                    <small>{formatBuildOptionSummary(building, base, gameContent)}</small>
                  </span>
                  {enabled ? <Plus size={16} /> : <Lock size={15} />}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {selectedBuilding && !paletteOpen && !pendingType && (
        <BuildingActionPanel
          building={selectedBuilding}
          player={player}
          gameContent={gameContent}
          mode={panelMode}
          onClose={onCloseBuilding}
          onShowDetails={onShowDetails}
          onShowUpgrade={onShowUpgrade}
          onBack={onBackToActions}
          onConfirmUpgrade={onConfirmUpgrade}
          onTroopUpgrade={onTroopUpgrade}
          savingArmy={savingArmy}
          onArmyChange={onArmyChange}
        />
      )}
    </div>
  );
}

function BuildingActionPanel({
  building,
  player,
  gameContent,
  mode,
  onClose,
  onShowDetails,
  onShowUpgrade,
  onBack,
  onConfirmUpgrade,
  onTroopUpgrade,
  savingArmy,
  onArmyChange
}: {
  building: BuildingInstance;
  player: PlayerState;
  gameContent: ContentBundle;
  mode: BuildingPanelMode;
  onClose: () => void;
  onShowDetails: () => void;
  onShowUpgrade: () => void;
  onBack: () => void;
  onConfirmUpgrade: () => void;
  onTroopUpgrade: (troopTypeId: string) => void;
  savingArmy: boolean;
  onArmyChange: (troopTypeId: string, delta: number) => void;
}) {
  const type = gameContent.buildings.find((candidate) => candidate.id === building.typeId);
  const nextLevel = building.level + 1;
  const upgradeCost = levelCost(building.typeId, nextLevel, gameContent);
  const hasNextLevel = upgradeCost.length > 0;
  const locked = !requiredCoreLevelMet(building.typeId, player, gameContent);
  const affordable = hasResources(player, upgradeCost);
  const stats = type ? getBuildingEffectiveStats(type, building.level) : undefined;
  const nextStats = type && hasNextLevel ? getBuildingEffectiveStats(type, nextLevel) : undefined;

  if (!type || !stats) {
    return null;
  }

  return (
    <section className={`building-action-panel ${mode}`} aria-label="建筑操作">
      <div className="board-panel-header">
        <div className="selected-building compact">
          <img src={gameContent.assets.sprites[getBuildingAssetKey(type, building.level)]} alt="" />
          <div>
            <strong>{type.displayName}</strong>
            <span>{building.level}级</span>
          </div>
        </div>
        <button className="icon-action subtle" type="button" onClick={onClose} title="关闭">
          <X size={15} />
        </button>
      </div>

      {mode === "actions" && (
        <div className="building-quick-actions">
          <button type="button" onClick={onShowUpgrade}>
            <ArrowUp size={18} /> 升级
          </button>
          <button type="button" onClick={onShowDetails}>
            <Info size={18} /> 详情
          </button>
        </div>
      )}

      {mode === "details" && (
        <>
          <div className="detail-list">
            <span>占地 {type.footprint.w}x{type.footprint.h}</span>
            <span>血量 {stats.maxHp}</span>
            <span>{type.damage ? `攻击 ${type.damage}（${formatAttackType(type.attackType)}）· 射程 ${type.range}` : "无攻击能力"}</span>
            {type.id === "barracks" && <span>出征人口上限 +10/级，当前参与总上限 {calculateMaxBattleHousing(getCoreLevel(player.base), building.level)}</span>}
            {type.id === "research-lab" && <span>研究等级上限 {building.level}级</span>}
            {stats.productionPerMinute !== undefined && <span>产出 {formatResourceKind(type.stores ?? "gold")} {stats.productionPerMinute}/分钟</span>}
            {stats.storageCapacity !== undefined && <span>储存上限 {formatResourceKind(type.stores ?? "gold")} {stats.storageCapacity}</span>}
            {type.id === "spell-factory" && <span>法术系统暂未开放，当前仅保留建筑位。</span>}
          </div>
          {type.id === "research-lab" && (
            <ResearchPanel player={player} gameContent={gameContent} labLevel={building.level} onTroopUpgrade={onTroopUpgrade} />
          )}
          {type.id === "barracks" && (
            <ArmyPanel player={player} gameContent={gameContent} saving={savingArmy} onChange={onArmyChange} />
          )}
          <button className="secondary-action" type="button" onClick={onBack}>
            返回
          </button>
        </>
      )}

      {mode === "upgrade" && (
        <>
          {hasNextLevel ? (
            <>
              <div className="upgrade-confirm-summary">
                <strong>升至 {nextLevel} 级</strong>
                <span>消耗 {formatCost(upgradeCost)}</span>
              </div>
              <div className="detail-list">
                <span>血量 {stats.maxHp} {"->"} {nextStats?.maxHp}</span>
                {type.id === "barracks" && <span>出征人口上限 +10</span>}
                {nextStats?.productionPerMinute !== undefined && stats.productionPerMinute !== undefined && (
                  <span>产出 {stats.productionPerMinute}/分钟 {"->"} {nextStats.productionPerMinute}/分钟</span>
                )}
                {nextStats?.storageCapacity !== undefined && stats.storageCapacity !== undefined && (
                  <span>储存上限 {stats.storageCapacity} {"->"} {nextStats.storageCapacity}</span>
                )}
                {type.id === "research-lab" && <span>兵种研究等级上限 {building.level} {"->"} {nextLevel}</span>}
              </div>
              {locked && <p className="muted-copy">议事大殿等级不足。</p>}
              {!locked && !affordable && <p className="muted-copy">资源不足。</p>}
              <div className="building-confirm-actions">
                <button className="secondary-action" type="button" onClick={onBack}>
                  返回
                </button>
                <button className="primary-action" disabled={locked || !affordable} type="button" onClick={onConfirmUpgrade}>
                  <ArrowUp size={18} /> 确认开始升级
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="muted-copy">已达最高等级。</p>
              <button className="secondary-action" type="button" onClick={onBack}>
                返回
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}

function BattleStatsPanel({ stats }: { stats: BattleLiveStats }) {
  return (
    <section className="battle-stats" aria-label="战斗状态">
      <div className="battle-stat-main">
        <span>{formatBattleTime(stats.remainingSeconds)}</span>
        <small>{stats.ended && stats.endReason ? formatBattleEndReason(stats.endReason) : "剩余时间"}</small>
      </div>
      <div className="battle-stat-grid">
        <span>
          <strong>{stats.stars}</strong>
          <small>星级</small>
        </span>
        <span>
          <strong>{stats.destructionPercent}%</strong>
          <small>摧毁率</small>
        </span>
        <span>
          <strong>{stats.remainingTroopCount}</strong>
          <small>预备队</small>
        </span>
        <span>
          <strong>{stats.activeTroopCount}</strong>
          <small>场上部队</small>
        </span>
      </div>
    </section>
  );
}

function formatBattleTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

function formatBattleEndReason(reason: BattleEndReason): string {
  switch (reason) {
    case "army_depleted":
      return "兵力耗尽";
    case "time_expired":
      return "时间耗尽";
    case "enemy_destroyed":
      return "敌军全灭";
    default:
      return "战斗结束";
  }
}

function CampaignMap({
  content,
  levels,
  completedLevelIds,
  onStart
}: {
  content: ContentBundle;
  levels: CampaignLevel[];
  completedLevelIds: Set<string>;
  onStart: (levelId: string) => void;
}) {
  const completedCount = levels.filter((level) => completedLevelIds.has(level.id)).length;

  return (
    <div className="campaign-view">
      <div className="campaign-header">
        <div>
          <h2>战役路线</h2>
          <h3>边关征途</h3>
        </div>
        <div className="campaign-count">
          <MapIcon size={18} />
          <span>{completedCount}/{levels.length}</span>
        </div>
      </div>

      <div className="campaign-route" aria-label="战役关卡">
        {levels.length === 0 ? (
          <StageMessage title="暂无战役关卡" />
        ) : (
          levels.map((level, index) => {
            const availability = getCampaignLevelAvailability(level, index, levels, completedLevelIds);
            const difficulty = getCampaignDifficulty(level, index);
            return (
              <button
                className={`campaign-node ${availability}`}
                disabled={availability === "locked"}
                key={level.id}
                onClick={() => onStart(level.id)}
              >
                <span className="campaign-node-marker">
                  {availability === "completed" ? <CheckCircle2 size={24} /> : availability === "locked" ? <Lock size={22} /> : <Swords size={24} />}
                </span>
                <span className="campaign-node-body">
                  <span className="campaign-node-topline">
                    <strong>{index + 1}. {level.displayName}</strong>
                    <em>{getAvailabilityLabel(availability)}</em>
                  </span>
                  <span className="campaign-node-stats">
                    <span><Star size={14} /> {difficulty.label}</span>
                    <span><Trophy size={14} /> {formatCost(level.firstClearRewards)}</span>
                    <span>重复奖励 {formatCost(level.repeatRewards)}</span>
                  </span>
                  <span className="campaign-army">{formatArmy(level, content)}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

function ArmyPanel({
  player,
  gameContent,
  saving,
  onChange
}: {
  player: PlayerState;
  gameContent: ContentBundle;
  saving: boolean;
  onChange: (troopTypeId: string, delta: number) => void;
}) {
  const barracksLevel = getBarracksLevel(player.base);
  const coreLevel = getCoreLevel(player.base);
  const maxHousing = calculateMaxBattleHousing(coreLevel, barracksLevel);
  const usedHousing = getArmyHousing(player.army, gameContent);

  return (
    <section className="army-panel">
      <div className="army-panel-header">
        <div>
          <h2>出征编队</h2>
          <span>携带人口 {usedHousing}/{maxHousing} · 人口池 {Math.floor(player.troopQuota.current)}/{player.troopQuota.max} · 演武营{barracksLevel}级</span>
        </div>
      </div>
      <div className="army-list">
        {gameContent.troops.map((troop) => {
          const count = player.army.find((item) => item.troopTypeId === troop.id)?.count ?? 0;
          const unlocked = troop.unlockRequiredBarracksLevel <= barracksLevel;
          const canAdd = unlocked && usedHousing + troop.housing <= maxHousing;
          return (
            <div className={unlocked ? "army-row" : "army-row locked"} key={troop.id}>
              <img src={gameContent.assets.sprites[troop.assetKey]} alt="" />
              <div>
                <strong>{troop.displayName}</strong>
                <span>
                  人口{troop.housing} · {unlocked ? formatTroopSummary(troop) : `演武营${troop.unlockRequiredBarracksLevel}级解锁`}
                </span>
              </div>
              <div className="army-count-controls">
                <button
                  className="icon-action"
                  disabled={saving || count <= 0}
                  onClick={() => onChange(troop.id, -1)}
                  title={`减少${troop.displayName}`}
                >
                  <Minus size={14} />
                </button>
                <strong>{count}</strong>
                <button
                  className="icon-action"
                  disabled={saving || !canAdd}
                  onClick={() => onChange(troop.id, 1)}
                  title={`增加${troop.displayName}`}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ResearchPanel({
  player,
  gameContent,
  labLevel,
  onTroopUpgrade
}: {
  player: PlayerState;
  gameContent: ContentBundle;
  labLevel: number;
  onTroopUpgrade: (troopTypeId: string) => void;
}) {
  return (
    <section className="research-panel">
      <h2>兵种研究</h2>
      <div className="army-list">
        {gameContent.troops.map((troop) => {
          const level = player.troopLevels[troop.id] ?? 1;
          const nextLevel = level + 1;
          const stats = getTroopEffectiveStats(troop, level);
          const nextStats = nextLevel <= MAX_TROOP_LEVEL ? getTroopEffectiveStats(troop, nextLevel) : undefined;
          const cost = troopUpgradeCost(nextLevel, troop);
          const canUpgrade = nextLevel <= MAX_TROOP_LEVEL && nextLevel <= labLevel && hasResources(player, cost);
          return (
            <div className="army-row" key={troop.id}>
              <img src={gameContent.assets.sprites[troop.assetKey]} alt="" />
              <div>
                <strong>{troop.displayName} · {level}级</strong>
                <span>
                  血量 {stats.maxHp}{nextStats ? ` -> ${nextStats.maxHp}` : ""} · 攻击 {stats.attackDamage}{nextStats ? ` -> ${nextStats.attackDamage}` : ""}
                </span>
                {nextLevel <= MAX_TROOP_LEVEL && <small>{nextLevel > labLevel ? `研究所${nextLevel}级解锁` : formatCost(cost)}</small>}
              </div>
              <button
                className="icon-action"
                disabled={!canUpgrade}
                onClick={() => onTroopUpgrade(troop.id)}
                title={`升级${troop.displayName}`}
              >
                <ArrowUp size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StageMessage({ title }: { title: string }) {
  return (
    <div className="stage-message">
      <strong>{title}</strong>
    </div>
  );
}

function getCampaignLevelAvailability(
  level: CampaignLevel,
  index: number,
  levels: CampaignLevel[],
  completedLevelIds: Set<string>
): "available" | "completed" | "locked" {
  if (completedLevelIds.has(level.id)) {
    return "completed";
  }
  if (index === 0 || completedLevelIds.has(levels[index - 1]?.id ?? "")) {
    return "available";
  }
  return "locked";
}

function getAvailabilityLabel(availability: "available" | "completed" | "locked"): string {
  if (availability === "completed") {
    return "已通关";
  }
  if (availability === "locked") {
    return "未解锁";
  }
  return "可挑战";
}

function getOrderedCampaignLevels(levels: CampaignLevel[]): CampaignLevel[] {
  return [...levels].sort((left, right) => {
    const leftOrder = Number.isFinite(left.order) ? left.order : levels.indexOf(left) + 1;
    const rightOrder = Number.isFinite(right.order) ? right.order : levels.indexOf(right) + 1;
    return leftOrder - rightOrder;
  });
}

function getCampaignDifficulty(level: CampaignLevel, index: number): { label: string; score: number } {
  if (level.difficulty) {
    return { label: formatDifficulty(level.difficulty), score: index + 1 };
  }

  const score = level.enemyBase.buildings.reduce((total, building) => total + building.level, 0)
    + level.enemyBase.buildings.length
    + index * 2;

  if (score <= 8) {
    return { label: "简单", score };
  }
  if (score <= 14) {
    return { label: "普通", score };
  }
  if (score <= 20) {
    return { label: "困难", score };
  }
  return { label: "精英", score };
}

function formatDifficulty(value: CampaignLevel["difficulty"]): string {
  const labels: Record<CampaignLevel["difficulty"], string> = {
    easy: "简单",
    normal: "普通",
    hard: "困难",
    elite: "精英"
  };
  return labels[value];
}

function formatArmy(level: CampaignLevel, content: ContentBundle): string {
  return `建议兵力 ${level.startingArmy
    .map((item) => {
      const troop = content.troops.find((candidate) => candidate.id === item.troopTypeId);
      return `${item.count} ${troop?.displayName ?? item.troopTypeId}`;
    })
    .join(" · ")}`;
}

function formatBuildOptionSummary(building: BuildingType, base: BaseLayout, gameContent: ContentBundle): string {
  const buildCost = formatCost(levelCost(building.id, 1, gameContent));
  const stats = getBuildingEffectiveStats(building, 1);
  const coreLevel = getCoreLevel(base);
  const currentCount = base.buildings.filter((candidate) => candidate.typeId === building.id).length;
  const limit = getBuildingLimit(building.id, coreLevel, gameContent);
  const output =
    stats.productionPerMinute !== undefined
      ? ` · 产出 ${stats.productionPerMinute}/分`
      : stats.storageCapacity !== undefined
        ? ` · 容量 ${stats.storageCapacity}`
        : building.damage
          ? ` · 攻击 ${building.damage}`
          : "";
  return `${building.footprint.w}x${building.footprint.h} · ${buildCost} · ${currentCount}/${limit} · 血量 ${stats.maxHp}${output}`;
}

function formatTroopSummary(troop: TroopType): string {
  return `${formatUnitType(troop.unitType)} · 血量 ${troop.maxHp} · 攻击 ${troop.attackDamage} · 速度 ${troop.moveSpeedTilesPerSecond} · 射程 ${troop.attackRange} · 人口 ${troop.housing}`;
}

function getArmyHousing(army: ArmyItem[], gameContent: ContentBundle): number {
  return army.reduce((total, item) => {
    const troop = gameContent.troops.find((candidate) => candidate.id === item.troopTypeId);
    return total + item.count * (troop?.housing ?? 0);
  }, 0);
}

function getTroopOrder(troopTypeId: string, gameContent: ContentBundle): number {
  const index = gameContent.troops.findIndex((troop) => troop.id === troopTypeId);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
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

function formatShieldTime(expiresAt?: string): string {
  if (!expiresAt) {
    return "无";
  }
  const remainingMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return "无";
  }
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}时${minutes}分` : `${minutes}分`;
}

function canBuild(player: PlayerState, base: BaseLayout, typeId: string, gameContent: ContentBundle): boolean {
  const rule = gameContent.progression.buildings[typeId];
  const building = gameContent.buildings.find((candidate) => candidate.id === typeId);
  if (!rule) {
    return false;
  }
  if (typeId === "core" && base.buildings.some((building) => building.typeId === "core")) {
    return false;
  }
  if (building && !canAddBuilding(base, typeId, gameContent)) {
    return false;
  }
  return (
    requiredCoreLevelMet(typeId, player, gameContent) &&
    player.level >= rule.buildRequiredPlayerLevel &&
    hasResources(player, levelCost(typeId, 1, gameContent))
  );
}

function canAddBuilding(base: BaseLayout, typeId: string, gameContent: ContentBundle): boolean {
  const coreLevel = getCoreLevel(base);
  const currentCount = base.buildings.filter((building) => building.typeId === typeId).length;
  return currentCount < getBuildingLimit(typeId, coreLevel, gameContent);
}

function getBuildingLimit(typeId: string, coreLevel: number, gameContent: ContentBundle): number {
  const availableLevels = Object.keys(gameContent.buildingLimits.byCoreLevel)
    .map((level) => Number(level))
    .filter((level) => Number.isFinite(level) && level <= coreLevel)
    .sort((a, b) => b - a);
  const matchedLevel = availableLevels[0] ?? 0;
  return gameContent.buildingLimits.byCoreLevel[String(matchedLevel)]?.[typeId] ?? 0;
}

function requiredCoreLevelMet(typeId: string, player: PlayerState, gameContent: ContentBundle): boolean {
  const requiredLevel = gameContent.progression.buildings[typeId]?.buildRequiredLevel ?? Number.POSITIVE_INFINITY;
  const coreLevel = player.base.buildings.find((building) => building.typeId === "core")?.level ?? 0;
  return coreLevel >= requiredLevel;
}

function hasResources(player: PlayerState, cost: ResourceAmount[]): boolean {
  return cost.every((resource) => getResourceAmount(player, resource.kind) >= resource.amount);
}

function getResourceAmount(player: PlayerState, kind: ResourceAmount["kind"]): number {
  return player.resources.find((resource) => resource.kind === kind)?.amount ?? 0;
}

function formatCost(cost: ResourceAmount[]): string {
  if (cost.length === 0) {
    return "免费";
  }
  return cost.map((resource) => `${resource.amount} ${formatResourceKind(resource.kind)}`).join("，");
}

function formatResourceKind(kind: ResourceAmount["kind"]): string {
  const labels: Record<ResourceAmount["kind"], string> = {
    gold: "金币",
    elixir: "圣水"
  };
  return labels[kind];
}

function formatAttackType(type: BuildingType["attackType"]): string {
  switch (type) {
    case "beam":
      return "持续雷光";
    case "splash":
      return "范围打击";
    case "single":
      return "单体";
    case "none":
    default:
      return "无";
  }
}

function formatUnitType(type: TroopType["unitType"]): string {
  return type === "air" ? "空中" : "地面";
}

function levelCost(typeId: string, level: number, gameContent: ContentBundle): ResourceAmount[] {
  const cost = gameContent.progression.buildings[typeId]?.levelCosts[String(level)];
  if (!cost) {
    return [];
  }
  return [
    { kind: "gold" as const, amount: cost.gold },
    { kind: "elixir" as const, amount: cost.elixir }
  ].filter((resource) => resource.amount > 0);
}

function troopUpgradeCost(level: number, troop: TroopType): ResourceAmount[] {
  if (level < 2 || level > MAX_TROOP_LEVEL) {
    return [];
  }
  return [{ kind: "gold", amount: Math.round(180 * Math.max(1, troop.housing) * Math.pow(1.6, level - 2)) }];
}

function ReportsView({ reports }: { reports: BattleReport[] }) {
  return (
    <div className="reports-view">
      <h2>战斗记录</h2>
      {reports.length === 0 ? (
        <p>暂无战报。</p>
      ) : (
        <div className="reports-list">
          {reports.map((report) => (
            <article className="report-row" key={report.battleId}>
              <strong>{formatBattleMode(report.mode)}</strong>
              <span>{new Date(report.createdAt).toLocaleString()}</span>
              <span>{report.result.stars}星</span>
              <span>摧毁率 {report.result.destructionPercent}%</span>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "未知错误";
}

function formatBattleMode(mode: BattleReport["mode"]): string {
  return mode === "campaign" ? "战役" : "掠夺";
}
