import { content } from "@fabclan/content";
import {
  getBuildingAssetKey,
  getBuildingEffectiveStats,
  getEffectiveTroopType
} from "@fabclan/shared";
import type {
  BaseLayout,
  BattleEndReason,
  BattleLiveStats,
  BattleStartPayload,
  BuildingInstance,
  BuildingType,
  ContentBundle,
  DeploymentEvent,
  TroopType
} from "@fabclan/shared";
import Phaser from "phaser";

export type SceneMode = "base" | "battle";

export type FabSceneOptions = {
  mode: SceneMode;
  base: BaseLayout;
  content?: ContentBundle;
  battle?: BattleStartPayload;
  pendingBuildingTypeId?: string;
  selectedTroopId?: string;
  selectedBuildingId?: string;
  onBaseChange?: (base: BaseLayout) => void;
  onBuildingSelect?: (buildingId: string) => void;
  onConfirmBuild?: (typeId: string, x: number, y: number) => boolean | Promise<boolean>;
  onCancelBuild?: () => void;
  onDeploy?: (event: DeploymentEvent) => void;
  combatActive?: boolean;
  onCombatStart?: () => void;
  onBattleStats?: (stats: BattleLiveStats) => void;
  onBattleEnd?: (stats: BattleLiveStats) => void;
};

const ISO_TILE_WIDTH = 56;
const ISO_TILE_HEIGHT = 28;
const MAP_ORIGIN_X = 600;
const MAP_ORIGIN_Y = 42;
const GRID_COLOR = 0xd9c493;
const VALID_COLOR = 0x57b26c;
const INVALID_COLOR = 0xb43a2e;
const BUILDING_SCALE = 0.62;
const INITIAL_CAMERA_MARGIN_X = 170;
const INITIAL_CAMERA_MARGIN_TOP = 150;
const INITIAL_CAMERA_MARGIN_BOTTOM = 90;
const HEALTH_BAR_WIDTH = 44;
const HEALTH_BAR_HEIGHT = 5;
const TROOP_SIZE = 38;
const EPSILON = 0.001;
const ORTHOGONAL_DIRECTIONS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 }
];

type BuildingView = {
  instance: BuildingInstance;
  type: BuildingType;
  image: Phaser.GameObjects.Image;
  healthBar?: Phaser.GameObjects.Graphics;
  hp: number;
  maxHp: number;
  nextAttackAt: number;
  ruined: boolean;
};

type TroopView = {
  id: string;
  type: TroopType;
  sprite: Phaser.GameObjects.Image;
  healthBar: Phaser.GameObjects.Graphics;
  tileX: number;
  tileY: number;
  hp: number;
  maxHp: number;
  nextAttackAt: number;
  attackFlashAt: number;
  dead: boolean;
  targetBuildingId?: string;
  path: Array<{ x: number; y: number }>;
};

type PendingBuildView = {
  type: BuildingType;
  x: number;
  y: number;
  image: Phaser.GameObjects.Image;
  footprint: Phaser.GameObjects.Graphics;
  confirm: Phaser.GameObjects.Container;
  cancel: Phaser.GameObjects.Container;
  valid: boolean;
  confirming: boolean;
};

export class FabScene extends Phaser.Scene {
  private options: FabSceneOptions;
  private gameContent: ContentBundle;
  private selectedTroopId?: string;
  private selectedBuildingId?: string;
  private localBase: BaseLayout;
  private buildingSprites = new Map<string, Phaser.GameObjects.Image>();
  private buildingViews = new Map<string, BuildingView>();
  private troops = new Map<string, TroopView>();
  private wallConnections?: Phaser.GameObjects.Graphics;
  private placementPreview?: Phaser.GameObjects.Graphics;
  private pendingBuild?: PendingBuildView;
  private battleStartedAt = 0;
  private combatActive = false;
  private deployedCounts = new Map<string, number>();
  private troopSerial = 0;
  private battleEnded = false;
  private lastBattleStatsEmitAt = Number.NEGATIVE_INFINITY;
  private lastBattleStatsSignature = "";

  constructor(options: FabSceneOptions) {
    super("fab-scene");
    this.options = options;
    this.gameContent = options.content ?? content;
    this.selectedTroopId = options.selectedTroopId;
    this.selectedBuildingId = options.selectedBuildingId;
    this.localBase = cloneBase(options.base);
  }

  preload(): void {
    for (const [key, path] of Object.entries(this.gameContent.assets.sprites)) {
      if (path.toLowerCase().endsWith(".svg")) {
        this.load.svg(key, path);
      } else {
        this.load.image(key, path);
      }
    }
    for (const [key, path] of Object.entries(this.gameContent.assets.audio)) {
      this.load.audio(key, path);
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#17110b");
    this.configureCameraZoom();
    this.drawSceneBackdrop();
    this.drawGrid();
    this.addSceneDecorations();

    if (this.options.mode === "base") {
      this.createBaseEditor();
      this.setPendingBuilding(this.options.pendingBuildingTypeId);
    } else {
      this.createBattleScene();
    }
  }

  setSelectedTroop(troopTypeId?: string): void {
    this.selectedTroopId = troopTypeId;
  }

  setSelectedBuilding(buildingId?: string): void {
    this.selectedBuildingId = buildingId;
    for (const [id, sprite] of this.buildingSprites.entries()) {
      if (id === buildingId) {
        sprite.setTint(0xffe08a);
      } else {
        sprite.clearTint();
      }
    }
  }

  setPendingBuilding(typeId?: string): void {
    if (this.options.mode !== "base") {
      return;
    }
    if (this.pendingBuild?.type.id === typeId) {
      return;
    }

    this.destroyPendingBuild();
    this.options.pendingBuildingTypeId = typeId;
    if (!typeId) {
      return;
    }

    const type = this.gameContent.buildings.find((candidate) => candidate.id === typeId);
    if (!type) {
      return;
    }

    const position = findPlacement(this.localBase, type, this.gameContent);
    if (!position) {
      this.flashFootprint(0, 0, type.footprint.w, type.footprint.h, INVALID_COLOR);
      return;
    }

    const imagePosition = buildingSpritePosition({ id: "pending", typeId, level: 1, x: position.x, y: position.y }, type);
    const image = this.add
      .image(imagePosition.x, imagePosition.y, getBuildingAssetKey(type, 1))
      .setOrigin(0.5, 1)
      .setAlpha(0.72)
      .setDepth(1200)
      .setInteractive({ draggable: true, cursor: "grab" });
    setBuildingDisplaySize(image, type);
    const footprint = this.add.graphics().setDepth(1190);
    const confirm = this.createPlacementButton(VALID_COLOR, true);
    const cancel = this.createPlacementButton(INVALID_COLOR, false);

    this.pendingBuild = {
      type,
      x: position.x,
      y: position.y,
      image,
      footprint,
      confirm,
      cancel,
      valid: true,
      confirming: false
    };
    this.input.setDraggable(image);
    image.on("drag", (pointer: Phaser.Input.Pointer) => {
      const tile = pointerToTile(pointer, this.cameras.main);
      this.movePendingBuild(
        Phaser.Math.Clamp(tile.x - Math.floor(type.footprint.w / 2), 0, this.localBase.width - type.footprint.w),
        Phaser.Math.Clamp(tile.y - Math.floor(type.footprint.h / 2), 0, this.localBase.height - type.footprint.h)
      );
    });
    confirm.on("pointerdown", () => void this.confirmPendingBuild());
    cancel.on("pointerdown", () => this.cancelPendingBuild());
    this.updatePendingBuild();
  }

  setCombatActive(active: boolean): void {
    if (this.options.mode !== "battle" || this.combatActive === active) {
      return;
    }
    this.combatActive = active;
    this.options.combatActive = active;
    if (active) {
      this.battleStartedAt = this.time.now;
      this.emitBattleStats(true);
      this.evaluateBattleEnd(this.time.now);
    }
  }

  private drawGrid(): void {
    this.drawBoardFoundation();

    const grid = this.add.graphics();
    for (let y = 0; y < this.localBase.height; y += 1) {
      for (let x = 0; x < this.localBase.width; x += 1) {
        const tile = tilePolygon(x, y);
        grid.fillStyle((x + y) % 2 === 0 ? 0x6f6856 : 0x5e584a, 0.5);
        grid.fillPoints(tile, true);
        grid.lineStyle(1, GRID_COLOR, 0.22);
        grid.strokePoints(tile, true);
      }
    }
    grid.setDepth(0);
    this.drawBoardDetails();
  }

  private drawBoardFoundation(): void {
    const top = tileToScreen(0, 0);
    const right = tileToScreen(this.localBase.width, 0);
    const bottom = tileToScreen(this.localBase.width, this.localBase.height);
    const left = tileToScreen(0, this.localBase.height);
    const drop = 62;
    const shadow = this.add.graphics().setDepth(-18);
    shadow.fillStyle(0x160f09, 0.56);
    shadow.fillPoints(
      [
        new Phaser.Math.Vector2(top.x, top.y + 34),
        new Phaser.Math.Vector2(right.x + 24, right.y + 42),
        new Phaser.Math.Vector2(bottom.x, bottom.y + drop + 52),
        new Phaser.Math.Vector2(left.x - 24, left.y + 42)
      ],
      true
    );

    const foundation = this.add.graphics().setDepth(-8);
    foundation.fillStyle(0x372a1e, 0.96);
    foundation.fillPoints(
      [
        new Phaser.Math.Vector2(left.x, left.y),
        new Phaser.Math.Vector2(bottom.x, bottom.y),
        new Phaser.Math.Vector2(bottom.x, bottom.y + drop),
        new Phaser.Math.Vector2(left.x, left.y + drop)
      ],
      true
    );
    foundation.fillStyle(0x463527, 0.98);
    foundation.fillPoints(
      [
        new Phaser.Math.Vector2(right.x, right.y),
        new Phaser.Math.Vector2(bottom.x, bottom.y),
        new Phaser.Math.Vector2(bottom.x, bottom.y + drop),
        new Phaser.Math.Vector2(right.x, right.y + drop)
      ],
      true
    );
    foundation.fillStyle(0x5b5448, 1);
    foundation.fillPoints([top, right, bottom, left].map((point) => new Phaser.Math.Vector2(point.x, point.y)), true);
    foundation.lineStyle(4, 0xe5c87a, 0.34);
    foundation.strokePoints([top, right, bottom, left].map((point) => new Phaser.Math.Vector2(point.x, point.y)), true);
    foundation.lineStyle(2, 0xa63b2f, 0.24);
    foundation.strokePoints([top, right, bottom, left].map((point) => new Phaser.Math.Vector2(point.x, point.y)), true);
  }

  private drawBoardDetails(): void {
    const details = this.add.graphics().setDepth(0.5);
    const size = this.localBase.width;

    details.lineStyle(4, 0xb89a52, 0.24);
    drawBoardLine(details, 0, Math.floor(size / 2), size, Math.floor(size / 2));
    drawBoardLine(details, Math.floor(size / 2), 0, Math.floor(size / 2), size);
    details.lineStyle(2, 0x79b58a, 0.28);
    for (let offset = 4; offset < size; offset += 6) {
      drawBoardLine(details, offset, 0, size, size - offset);
      drawBoardLine(details, 0, offset, size - offset, size);
    }

    details.fillStyle(0x9bd6a1, 0.72);
    const nodes = [
      { x: 0, y: 0 },
      { x: size, y: 0 },
      { x: size, y: size },
      { x: 0, y: size },
      { x: size / 2, y: size / 2 },
      { x: size / 2, y: 0 },
      { x: size, y: size / 2 },
      { x: size / 2, y: size },
      { x: 0, y: size / 2 }
    ];
    for (const node of nodes) {
      const screen = tileToScreen(node.x, node.y);
      details.fillCircle(screen.x, screen.y, 4);
      details.lineStyle(2, 0xd8b862, 0.2);
      details.strokeCircle(screen.x, screen.y, 11);
    }

    details.fillStyle(0x8f7d42, 0.22);
    for (let i = 0; i < 16; i += 1) {
      const x = (i * 7) % (size - 2);
      const y = (i * 11 + 3) % (size - 2);
      const tile = tilePolygon(x, y);
      details.fillPoints(tile, true);
    }
  }

  private drawSceneBackdrop(): void {
    if (this.textures.exists("scene.background")) {
      this.add.image(600, 380, "scene.background").setDisplaySize(1200, 760).setDepth(-30);
    }
  }

  private addSceneDecorations(): void {
    const decorations = [
      { key: "decoration.crystal", x: 2, y: 16, size: 74 },
      { key: "decoration.arch", x: 15, y: 2, size: 84 },
      { key: "decoration.shrub", x: 17, y: 15, size: 64 }
    ];

    for (const decoration of decorations) {
      if (!this.textures.exists(decoration.key)) {
        continue;
      }
      const position = tileCenterToScreen(decoration.x, decoration.y);
      this.add
        .image(position.x, position.y, decoration.key)
        .setOrigin(0.5, 1)
        .setDisplaySize(decoration.size, decoration.size)
        .setDepth(troopDepth(decoration.x, decoration.y) - 8)
        .setAlpha(0.95);
    }
  }

  private createBaseEditor(): void {
    for (const building of this.localBase.buildings) {
      this.addBuildingSprite(building, true);
    }
    this.drawWallConnections();
  }

  private createBattleScene(): void {
    this.combatActive = Boolean(this.options.combatActive);
    this.battleStartedAt = this.combatActive ? this.time.now : 0;
    for (const building of this.localBase.buildings) {
      this.addBuildingSprite(building, false);
    }
    this.drawWallConnections();

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.battleEnded || !this.selectedTroopId || !this.options.battle) {
        return;
      }

      const tile = pointerToTile(pointer, this.cameras.main);
      if (!this.isDeployTile(tile.x, tile.y)) {
        this.flashFootprint(tile.x, tile.y, 1, 1, INVALID_COLOR);
        return;
      }

      const baseTroop = this.gameContent.troops.find((candidate) => candidate.id === this.selectedTroopId);
      if (!baseTroop || !this.hasTroopRemaining(baseTroop.id)) {
        this.flashFootprint(tile.x, tile.y, 1, 1, INVALID_COLOR);
        return;
      }
      const troop = this.getEffectiveTroop(baseTroop);

      if (!this.combatActive) {
        this.setCombatActive(true);
        this.options.onCombatStart?.();
      }

      const event: DeploymentEvent = {
        tick: Math.floor((this.time.now - this.battleStartedAt) / (1000 / this.gameContent.economy.ticksPerSecond)),
        troopTypeId: troop.id,
        x: tile.x,
        y: tile.y,
        count: 1
      };

      this.deployedCounts.set(troop.id, (this.deployedCounts.get(troop.id) ?? 0) + 1);
      this.options.onDeploy?.(event);
      this.addTroopSprite(troop, tile.x, tile.y);
      this.flashFootprint(tile.x, tile.y, 1, 1, VALID_COLOR);
      this.emitBattleStats(true);
    });
    if (this.combatActive) {
      this.emitBattleStats(true);
      this.evaluateBattleEnd(this.time.now);
    }
  }

  private createPlacementButton(color: number, confirm: boolean): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0).setDepth(1300).setSize(34, 34);
    const background = this.add.graphics();
    background.fillStyle(0x21160f, 0.9);
    background.fillCircle(0, 0, 17);
    background.lineStyle(2, color, 1);
    background.strokeCircle(0, 0, 17);

    const icon = this.add.graphics();
    icon.lineStyle(4, color, 1);
    if (confirm) {
      icon.lineBetween(-8, 0, -2, 7);
      icon.lineBetween(-2, 7, 10, -8);
    } else {
      icon.lineBetween(-8, -8, 8, 8);
      icon.lineBetween(8, -8, -8, 8);
    }

    container.add([background, icon]);
    container.setInteractive(new Phaser.Geom.Circle(0, 0, 19), Phaser.Geom.Circle.Contains);
    container.on("pointerover", () => container.setScale(1.08));
    container.on("pointerout", () => container.setScale(1));
    return container;
  }

  private configureCameraZoom(): void {
    const camera = this.cameras.main;
    const top = tileToScreen(0, 0);
    const right = tileToScreen(this.localBase.width, 0);
    const bottom = tileToScreen(this.localBase.width, this.localBase.height);
    const left = tileToScreen(0, this.localBase.height);
    const minX = Math.min(top.x, right.x, bottom.x, left.x) - INITIAL_CAMERA_MARGIN_X;
    const maxX = Math.max(top.x, right.x, bottom.x, left.x) + INITIAL_CAMERA_MARGIN_X;
    const minY = Math.min(top.y, right.y, bottom.y, left.y) - INITIAL_CAMERA_MARGIN_TOP;
    const maxY = Math.max(top.y, right.y, bottom.y, left.y) + INITIAL_CAMERA_MARGIN_BOTTOM;
    const fitZoom = Math.min(camera.width / (maxX - minX), camera.height / (maxY - minY), 1);
    camera.setZoom(Phaser.Math.Clamp(fitZoom, 0.72, 1));
    camera.centerOn((minX + maxX) / 2, (minY + maxY) / 2);
  }

  private movePendingBuild(x: number, y: number): void {
    if (!this.pendingBuild) {
      return;
    }
    this.pendingBuild.x = x;
    this.pendingBuild.y = y;
    this.updatePendingBuild();
  }

  private updatePendingBuild(): void {
    const pending = this.pendingBuild;
    if (!pending) {
      return;
    }

    const instance = pendingBuildInstance(pending);
    const position = buildingSpritePosition(instance, pending.type);
    pending.valid = this.isPendingBuildValid();
    pending.image
      .setPosition(position.x, position.y)
      .setDepth(buildingDepth(instance, pending.type) + 900)
      .setTint(pending.valid ? 0xffffff : INVALID_COLOR);

    pending.footprint.clear();
    pending.footprint.fillStyle(pending.valid ? VALID_COLOR : INVALID_COLOR, 0.22);
    pending.footprint.lineStyle(3, pending.valid ? VALID_COLOR : INVALID_COLOR, 0.92);
    drawFootprintTiles(pending.footprint, pending.x, pending.y, pending.type.footprint.w, pending.type.footprint.h);

    const bottom = tileToScreen(pending.x + pending.type.footprint.w, pending.y + pending.type.footprint.h);
    pending.confirm.setPosition(bottom.x - 26, bottom.y + 24).setAlpha(pending.valid ? 1 : 0.45);
    pending.cancel.setPosition(bottom.x + 26, bottom.y + 24);
  }

  private isPendingBuildValid(): boolean {
    if (!this.pendingBuild) {
      return false;
    }
    const nextBase = {
      ...this.localBase,
      buildings: [...this.localBase.buildings, pendingBuildInstance(this.pendingBuild)]
    };
    return isValidBase(nextBase, this.gameContent);
  }

  private async confirmPendingBuild(): Promise<void> {
    const pending = this.pendingBuild;
    if (!pending || pending.confirming) {
      return;
    }
    if (!pending.valid) {
      this.flashFootprint(pending.x, pending.y, pending.type.footprint.w, pending.type.footprint.h, INVALID_COLOR);
      return;
    }

    pending.confirming = true;
    pending.image.setAlpha(0.5);
    const accepted = (await this.options.onConfirmBuild?.(pending.type.id, pending.x, pending.y)) ?? true;
    if (accepted) {
      this.destroyPendingBuild();
      return;
    }
    pending.confirming = false;
    pending.image.setAlpha(0.72);
  }

  private cancelPendingBuild(): void {
    this.options.onCancelBuild?.();
    this.destroyPendingBuild();
  }

  private destroyPendingBuild(): void {
    this.pendingBuild?.image.destroy();
    this.pendingBuild?.footprint.destroy();
    this.pendingBuild?.confirm.destroy();
    this.pendingBuild?.cancel.destroy();
    this.pendingBuild = undefined;
  }

  update(time: number, delta: number): void {
    if (this.options.mode !== "battle") {
      return;
    }
    if (!this.combatActive) {
      return;
    }
    if (this.battleEnded) {
      return;
    }

    const deltaSeconds = delta / 1000;
    this.resolveDefenseAttacks(time);
    this.resolveTroopActions(time, deltaSeconds);
    this.updateTroopDepths();
    this.evaluateBattleEnd(time);
    this.emitBattleStats();
  }

  private evaluateBattleEnd(time: number): void {
    if (this.battleEnded) {
      return;
    }

    if (this.areAttackTargetsDestroyed()) {
      this.endBattle("enemy_destroyed");
      return;
    }

    if (time - this.battleStartedAt >= this.getBattleDurationMs()) {
      this.endBattle("time_expired");
      return;
    }

    if (this.getRemainingTroopCount() === 0 && this.troops.size === 0) {
      this.endBattle("army_depleted");
    }
  }

  private endBattle(reason: BattleEndReason): void {
    if (this.battleEnded) {
      return;
    }

    this.battleEnded = true;
    const stats = this.buildBattleStats(true, reason);
    this.emitBattleStats(true, stats);
    this.options.onBattleEnd?.(stats);
  }

  private emitBattleStats(force = false, stats = this.buildBattleStats()): void {
    if (!this.options.onBattleStats) {
      return;
    }

    const signature = [
      stats.remainingSeconds,
      stats.destructionPercent,
      stats.stars,
      stats.destroyedBuildingCount,
      stats.deployedTroopCount,
      stats.remainingTroopCount,
      stats.activeTroopCount,
      stats.ended,
      stats.endReason ?? ""
    ].join(":");
    const shouldEmit = force || signature !== this.lastBattleStatsSignature || this.time.now - this.lastBattleStatsEmitAt >= 250;
    if (!shouldEmit) {
      return;
    }

    this.lastBattleStatsSignature = signature;
    this.lastBattleStatsEmitAt = this.time.now;
    this.options.onBattleStats(stats);
  }

  private buildBattleStats(ended = this.battleEnded, endReason?: BattleEndReason): BattleLiveStats {
    const totalBuildingCount = this.buildingViews.size;
    const destroyedBuildingCount = [...this.buildingViews.values()].filter((building) => building.ruined).length;
    const destructionPercent = totalBuildingCount === 0 ? 100 : Math.round((destroyedBuildingCount / totalBuildingCount) * 100);
    const coreDestroyed = [...this.buildingViews.values()].some(
      (building) => building.type.category === "core" && building.ruined
    );
    const elapsedMs = this.combatActive ? Math.max(0, this.time.now - this.battleStartedAt) : 0;
    const durationMs = this.getBattleDurationMs();

    return {
      elapsedSeconds: Math.min(Math.floor(elapsedMs / 1000), Math.ceil(durationMs / 1000)),
      remainingSeconds: Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000)),
      destructionPercent,
      stars: calculateStars(destructionPercent, coreDestroyed),
      destroyedBuildingCount,
      totalBuildingCount,
      deployedTroopCount: this.getDeployedTroopCount(),
      remainingTroopCount: this.getRemainingTroopCount(),
      activeTroopCount: this.troops.size,
      totalTroopCount: this.getTotalTroopCount(),
      ended,
      endReason
    };
  }

  private getBattleDurationMs(): number {
    const maxTicks = this.options.battle?.maxTicks;
    if (typeof maxTicks === "number" && maxTicks > 0) {
      return ticksToMs(maxTicks, this.gameContent);
    }
    return this.gameContent.economy.battleSeconds * 1000;
  }

  private getTotalTroopCount(): number {
    return (this.options.battle?.army ?? []).reduce((total, item) => total + item.count, 0);
  }

  private getDeployedTroopCount(): number {
    let deployed = 0;
    for (const count of this.deployedCounts.values()) {
      deployed += count;
    }
    return deployed;
  }

  private getRemainingTroopCount(): number {
    return Math.max(0, this.getTotalTroopCount() - this.getDeployedTroopCount());
  }

  private areAttackTargetsDestroyed(): boolean {
    for (const building of this.buildingViews.values()) {
      if (!building.ruined && building.type.category !== "wall") {
        return false;
      }
    }
    return true;
  }

  private addBuildingSprite(building: BuildingInstance, draggable: boolean): void {
    const type = this.getBuildingType(building.typeId);
    const position = buildingSpritePosition(building, type);
    const image = this.add
      .image(position.x, position.y, getBuildingAssetKey(type, building.level))
      .setOrigin(0.5, 1)
      .setDepth(buildingDepth(building, type))
      .setData("buildingId", building.id);
    setBuildingDisplaySize(image, type);

    this.buildingSprites.set(building.id, image);
    const healthBar = this.options.mode === "battle" ? this.add.graphics().setDepth(buildingDepth(building, type) + 1) : undefined;
    const view: BuildingView = {
      instance: building,
      type,
      image,
      healthBar,
      hp: getBuildingEffectiveStats(type, building.level).maxHp,
      maxHp: getBuildingEffectiveStats(type, building.level).maxHp,
      nextAttackAt: 0,
      ruined: false
    };
    this.buildingViews.set(building.id, view);
    this.drawBuildingHealth(view);

    if (building.id === this.selectedBuildingId) {
      image.setTint(0xffe08a);
    }

    if (!draggable) {
      return;
    }

    image.setInteractive({ draggable: true, cursor: "grab" });
    this.input.setDraggable(image);
    image.on("pointerdown", () => {
      this.options.onBuildingSelect?.(building.id);
      this.setSelectedBuilding(building.id);
    });

    image.on("dragstart", () => {
      this.drawFootprintPreview(building.x, building.y, type, true);
    });

    image.on("drag", (pointer: Phaser.Input.Pointer) => {
      const tile = pointerToTile(pointer, this.cameras.main);
      const nextX = Phaser.Math.Clamp(tile.x - Math.floor(type.footprint.w / 2), 0, this.localBase.width - type.footprint.w);
      const nextY = Phaser.Math.Clamp(tile.y - Math.floor(type.footprint.h / 2), 0, this.localBase.height - type.footprint.h);
      const nextBuilding = { ...building, x: nextX, y: nextY };
      const nextBuildings = this.localBase.buildings.map((candidate) => (candidate.id === building.id ? nextBuilding : candidate));
      const nextBase = { ...this.localBase, buildings: nextBuildings };
      const valid = isValidBase(nextBase, this.gameContent);
      const nextPosition = buildingSpritePosition(nextBuilding, type);

      image.setPosition(nextPosition.x, nextPosition.y);
      image.setDepth(buildingDepth(nextBuilding, type));
      const view = this.buildingViews.get(building.id);
      if (view) {
        view.instance = nextBuilding;
        this.drawBuildingHealth(view);
      }
      image.setData("pendingX", nextX);
      image.setData("pendingY", nextY);
      this.drawFootprintPreview(nextX, nextY, type, valid);
    });

    image.on("dragend", () => {
      const rawX = image.getData("pendingX");
      const rawY = image.getData("pendingY");
      const nextX = typeof rawX === "number" ? rawX : building.x;
      const nextY = typeof rawY === "number" ? rawY : building.y;
      const nextBuilding = { ...building, x: nextX, y: nextY };
      const nextBuildings = this.localBase.buildings.map((candidate) => (candidate.id === building.id ? nextBuilding : candidate));
      const nextBase = { ...this.localBase, buildings: nextBuildings };
      this.clearFootprintPreview();

      if (!isValidBase(nextBase, this.gameContent)) {
        image.setTint(INVALID_COLOR);
        this.time.delayedCall(180, () => image.clearTint());
        const previousPosition = buildingSpritePosition(building, type);
        image.setPosition(previousPosition.x, previousPosition.y);
        image.setDepth(buildingDepth(building, type));
        const view = this.buildingViews.get(building.id);
        if (view) {
          view.instance = building;
          this.drawBuildingHealth(view);
        }
        return;
      }

      building.x = nextX;
      building.y = nextY;
      this.localBase = nextBase;
      const finalPosition = buildingSpritePosition(building, type);
      image.setPosition(finalPosition.x, finalPosition.y);
      image.setDepth(buildingDepth(building, type));
      const view = this.buildingViews.get(building.id);
      if (view) {
        view.instance = building;
        this.drawBuildingHealth(view);
      }
      this.drawWallConnections();
      this.options.onBaseChange?.(cloneBase(this.localBase));
    });
  }

  private drawWallConnections(): void {
    this.wallConnections?.destroy();
    const walls = [...this.buildingViews.values()].filter((building) => building.type.category === "wall" && !building.ruined);
    if (walls.length === 0) {
      this.wallConnections = undefined;
      return;
    }

    const wallByTile = new Map(walls.map((wall) => [pointKey(wall.instance.x, wall.instance.y), wall]));
    const graphics = this.add.graphics().setDepth(9);

    for (const wall of walls) {
      const neighbors = [
        { x: wall.instance.x + 1, y: wall.instance.y },
        { x: wall.instance.x, y: wall.instance.y + 1 }
      ];
      for (const neighbor of neighbors) {
        if (!wallByTile.has(pointKey(neighbor.x, neighbor.y))) {
          continue;
        }
        drawWallConnector(graphics, wall.instance.x, wall.instance.y, neighbor.x, neighbor.y);
      }
    }

    this.wallConnections = graphics;
  }

  private addTroopSprite(troop: TroopType, x: number, y: number): void {
    const position = tileCenterToScreen(x, y);
    const id = `${troop.id}-${this.troopSerial}`;
    this.troopSerial += 1;
    const sprite = this.add
      .image(position.x, position.y, troop.assetKey)
      .setOrigin(0.5, 1)
      .setDisplaySize(TROOP_SIZE, TROOP_SIZE)
      .setDepth(troopDepth(x, y));

    const healthBar = this.add.graphics().setDepth(sprite.depth + 1);
    const view: TroopView = {
      id,
      type: troop,
      sprite,
      healthBar,
      tileX: x,
      tileY: y,
      hp: troop.maxHp,
      maxHp: troop.maxHp,
      nextAttackAt: this.time.now,
      attackFlashAt: 0,
      dead: false,
      path: []
    };
    this.troops.set(id, view);
    this.drawTroopHealth(view);
    this.tweens.add({
      targets: sprite,
      scaleX: 1.08,
      scaleY: 0.92,
      duration: 130,
      yoyo: true,
      ease: "Sine.easeOut"
    });
  }

  private resolveDefenseAttacks(time: number): void {
    for (const building of this.buildingViews.values()) {
      if (building.ruined || building.type.category !== "defense" || time < building.nextAttackAt) {
        continue;
      }
      if (!building.type.range || !building.type.damage || !building.type.attackIntervalTicks) {
        continue;
      }

      const center = buildingCenterTile(building.instance, building.type);
      const target = this.nearestTroop(center.x, center.y, building.type.range);
      if (!target) {
        continue;
      }

      this.damageTroop(target, building.type.damage);
      building.nextAttackAt = time + ticksToMs(building.type.attackIntervalTicks, this.gameContent);
      this.playDefenseAttack(building, target);
    }
  }

  private resolveTroopActions(time: number, deltaSeconds: number): void {
    for (const troop of this.troops.values()) {
      if (troop.dead) {
        continue;
      }

      const target = this.chooseBuildingTarget(troop);
      if (!target) {
        troop.targetBuildingId = undefined;
        troop.path = [];
        continue;
      }

      if (troop.targetBuildingId !== target.instance.id) {
        troop.targetBuildingId = target.instance.id;
        troop.path = [];
      }

      const distance = distanceToBuildingFootprint(troop.tileX, troop.tileY, target);
      if (distance <= troop.type.attackRange + EPSILON) {
        troop.path = [];
        if (time >= troop.nextAttackAt) {
          this.damageBuilding(target, troop.type.attackDamage);
          troop.nextAttackAt = time + ticksToMs(troop.type.attackIntervalTicks, this.gameContent);
          this.playTroopAttack(troop, target);
        }
        continue;
      }

      const next = this.nextTroopWaypoint(troop, target);
      const center = buildingCenterTile(target.instance, target.type);
      const step = Math.min(troop.type.moveSpeedTilesPerSecond * deltaSeconds, distance);
      const waypointDistance = Phaser.Math.Distance.Between(troop.tileX, troop.tileY, next.x, next.y);
      if (waypointDistance > EPSILON) {
        const waypointStep = Math.min(step, waypointDistance);
        troop.tileX += ((next.x - troop.tileX) / waypointDistance) * waypointStep;
        troop.tileY += ((next.y - troop.tileY) / waypointDistance) * waypointStep;
        const screen = tileCenterToScreen(troop.tileX, troop.tileY);
        troop.sprite.setPosition(screen.x, screen.y);
        troop.sprite.setFlipX(center.x < troop.tileX);
        if (time > troop.attackFlashAt) {
          troop.sprite.setAngle(Math.sin(time / 90) * 2.5);
        }
        this.drawTroopHealth(troop);
      }

      if (troop.path[0] && Phaser.Math.Distance.Between(troop.tileX, troop.tileY, next.x, next.y) <= 0.08) {
        troop.path.shift();
      }
    }
  }

  private nextTroopWaypoint(troop: TroopView, target: BuildingView): { x: number; y: number } {
    if (troop.path.length === 0) {
      troop.path = this.findPathToAttackPosition(troop, target);
    }

    const waypoint = troop.path[0];
    if (waypoint) {
      return { x: waypoint.x + 0.5, y: waypoint.y + 0.5 };
    }
    return nearestPointOnBuilding(troop.tileX, troop.tileY, target);
  }

  private findPathToAttackPosition(troop: TroopView, target: BuildingView): Array<{ x: number; y: number }> {
    const start = clampGridPoint({ x: Math.floor(troop.tileX), y: Math.floor(troop.tileY) }, this.localBase.width, this.localBase.height);
    const goals = new Set(
      this.getAttackPositionCandidates(target, troop.type.attackRange).map((point) => pointKey(point.x, point.y))
    );
    if (goals.size === 0 || goals.has(pointKey(start.x, start.y))) {
      return [];
    }

    const blocked = this.buildBlockedSet();
    blocked.delete(pointKey(start.x, start.y));
    const open = [start];
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[pointKey(start.x, start.y), 0]]);
    const goalPoints = [...goals].map(parsePointKey);

    while (open.length > 0) {
      open.sort((a, b) => pathScore(a, gScore, goalPoints) - pathScore(b, gScore, goalPoints));
      const current = open.shift();
      if (!current) {
        break;
      }
      const currentKey = pointKey(current.x, current.y);
      if (goals.has(currentKey)) {
        return reconstructPath(cameFrom, currentKey).slice(1);
      }

      for (const direction of ORTHOGONAL_DIRECTIONS) {
        const next = { x: current.x + direction.x, y: current.y + direction.y };
        if (next.x < 0 || next.y < 0 || next.x >= this.localBase.width || next.y >= this.localBase.height) {
          continue;
        }
        const nextKey = pointKey(next.x, next.y);
        if (blocked.has(nextKey)) {
          continue;
        }
        const tentativeScore = (gScore.get(currentKey) ?? Number.POSITIVE_INFINITY) + 1;
        if (tentativeScore >= (gScore.get(nextKey) ?? Number.POSITIVE_INFINITY)) {
          continue;
        }
        cameFrom.set(nextKey, currentKey);
        gScore.set(nextKey, tentativeScore);
        if (!open.some((point) => point.x === next.x && point.y === next.y)) {
          open.push(next);
        }
      }
    }

    return [];
  }

  private getAttackPositionCandidates(target: BuildingView, attackRange: number): Array<{ x: number; y: number }> {
    const blocked = this.buildBlockedSet();
    const candidates: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < this.localBase.height; y += 1) {
      for (let x = 0; x < this.localBase.width; x += 1) {
        if (blocked.has(pointKey(x, y))) {
          continue;
        }
        if (distanceToBuildingFootprint(x + 0.5, y + 0.5, target) <= attackRange + EPSILON) {
          candidates.push({ x, y });
        }
      }
    }
    return candidates;
  }

  private buildBlockedSet(): Set<string> {
    const blocked = new Set<string>();
    for (const building of this.buildingViews.values()) {
      if (building.ruined) {
        continue;
      }
      for (let y = building.instance.y; y < building.instance.y + building.type.footprint.h; y += 1) {
        for (let x = building.instance.x; x < building.instance.x + building.type.footprint.w; x += 1) {
          blocked.add(pointKey(x, y));
        }
      }
    }
    return blocked;
  }

  private chooseBuildingTarget(troop: TroopView): BuildingView | undefined {
    for (const category of troop.type.targetPriority) {
      const target = this.nearestBuilding(troop.tileX, troop.tileY, category);
      if (target) {
        return target;
      }
    }
    return this.nearestBuilding(troop.tileX, troop.tileY);
  }

  private nearestBuilding(x: number, y: number, category?: BuildingType["category"]): BuildingView | undefined {
    let best: BuildingView | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const building of this.buildingViews.values()) {
      if (building.ruined || (category && building.type.category !== category)) {
        continue;
      }
      const center = buildingCenterTile(building.instance, building.type);
      const distance = Phaser.Math.Distance.Between(x, y, center.x, center.y);
      if (distance < bestDistance) {
        best = building;
        bestDistance = distance;
      }
    }

    return best;
  }

  private nearestTroop(x: number, y: number, range: number): TroopView | undefined {
    let best: TroopView | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const troop of this.troops.values()) {
      if (troop.dead) {
        continue;
      }
      const distance = Phaser.Math.Distance.Between(x, y, troop.tileX, troop.tileY);
      if (distance <= range && distance < bestDistance) {
        best = troop;
        bestDistance = distance;
      }
    }

    return best;
  }

  private damageBuilding(building: BuildingView, amount: number): void {
    if (building.ruined) {
      return;
    }

    building.hp = Math.max(0, building.hp - amount);
    this.drawBuildingHealth(building);
    this.tweens.add({
      targets: building.image,
      alpha: 0.72,
      duration: 60,
      yoyo: true
    });

    if (building.hp <= 0) {
      this.ruinBuilding(building);
    }
  }

  private damageTroop(troop: TroopView, amount: number): void {
    if (troop.dead) {
      return;
    }

    troop.hp = Math.max(0, troop.hp - amount);
    this.drawTroopHealth(troop);
    troop.sprite.setTint(0xffb3a0);
    this.time.delayedCall(90, () => {
      if (!troop.dead) {
        troop.sprite.clearTint();
      }
    });

    if (troop.hp <= 0) {
      this.killTroop(troop);
    }
  }

  private ruinBuilding(building: BuildingView): void {
    building.ruined = true;
    building.healthBar?.destroy();
    building.healthBar = undefined;
    building.image.clearTint();
    building.image.setTexture(building.type.ruinedAssetKey ?? building.type.assetKey);
    setRuinDisplaySize(building.image, building.type);
    building.image.setAlpha(0.9);
    building.image.setAngle(0);
    building.image.setDepth(building.image.depth - 1);
    this.tweens.add({
      targets: building.image,
      scaleX: building.image.scaleX * 1.05,
      scaleY: building.image.scaleY * 0.9,
      duration: 160,
      yoyo: true,
      ease: "Back.easeOut"
    });
    this.flashFootprint(building.instance.x, building.instance.y, building.type.footprint.w, building.type.footprint.h, INVALID_COLOR);
    if (building.type.category === "wall") {
      this.drawWallConnections();
    }
  }

  private killTroop(troop: TroopView): void {
    troop.dead = true;
    troop.healthBar.destroy();
    this.troops.delete(troop.id);
    this.tweens.killTweensOf(troop.sprite);
    const x = troop.sprite.x;
    const y = troop.sprite.y;
    troop.sprite.setTint(0x6f7784);
    this.tweens.add({
      targets: troop.sprite,
      alpha: 0,
      y: y + 8,
      duration: 180,
      onComplete: () => troop.sprite.destroy()
    });
    this.addTombstone(x, y, troop.sprite.depth);
  }

  private playTroopAttack(troop: TroopView, target: BuildingView): void {
    troop.attackFlashAt = this.time.now + 150;
    troop.sprite.setAngle(troop.sprite.flipX ? -10 : 10);
    this.tweens.add({
      targets: troop.sprite,
      angle: 0,
      duration: 150,
      ease: "Back.easeOut"
    });
  }

  private playDefenseAttack(building: BuildingView, target: TroopView): void {
    if (building.type.id === "laser-tower") {
      this.playLaserAttack(building, target);
    } else if (building.type.id === "arrow-tower") {
      this.playArrowAttack(building, target);
    } else if (building.type.id === "catapult") {
      this.playCatapultAttack(building, target);
    } else {
      this.playCannonAttack(building, target);
    }
  }

  private playCannonAttack(building: BuildingView, target: TroopView): void {
    const from = this.defenseFirePoint(building, 0.42);
    const to = this.troopHitPoint(target);
    const angle = Phaser.Math.Angle.Between(from.x, from.y, to.x, to.y);
    const flash = this.add.graphics().setDepth(901);
    flash.fillStyle(0xffd36a, 0.95);
    flash.fillTriangle(
      from.x + Math.cos(angle) * 6,
      from.y + Math.sin(angle) * 6,
      from.x + Math.cos(angle - 0.42) * 26,
      from.y + Math.sin(angle - 0.42) * 26,
      from.x + Math.cos(angle + 0.42) * 26,
      from.y + Math.sin(angle + 0.42) * 26
    );
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scale: 1.35,
      duration: 110,
      onComplete: () => flash.destroy()
    });

    const shell = this.add.graphics().setDepth(902);
    shell.lineStyle(3, 0xf6bd55, 0.65);
    shell.lineBetween(-18, 0, -5, 0);
    shell.fillStyle(0x251913, 1);
    shell.fillCircle(0, 0, 5);
    shell.lineStyle(1, 0xffe6a2, 0.85);
    shell.strokeCircle(0, 0, 5);
    shell.setPosition(from.x, from.y);
    this.tweens.add({
      targets: shell,
      x: to.x,
      y: to.y,
      duration: 170,
      ease: "Quad.easeIn",
      onComplete: () => {
        shell.destroy();
        this.playImpactSpark(to.x, to.y, 0xffc761, target.sprite.depth + 4);
      }
    });
    this.pulseDefenseBuilding(building, 1.05, 4);
  }

  private playArrowAttack(building: BuildingView, target: TroopView): void {
    const from = this.defenseFirePoint(building, 0.72);
    const to = this.troopHitPoint(target);
    const angle = Phaser.Math.Angle.Between(from.x, from.y, to.x, to.y);
    const arrow = this.add.graphics().setDepth(902);
    arrow.lineStyle(5, 0x251913, 0.52);
    arrow.lineBetween(from.x, from.y + 2, to.x, to.y + 2);
    arrow.lineStyle(3, 0xffdf90, 1);
    arrow.lineBetween(from.x, from.y, to.x, to.y);
    arrow.lineStyle(1, 0xffffff, 0.9);
    arrow.lineBetween(from.x + Math.cos(angle) * 10, from.y + Math.sin(angle) * 10, to.x, to.y);
    arrow.fillStyle(0xffdf90, 1);
    arrow.fillTriangle(
      to.x,
      to.y,
      to.x - Math.cos(angle - 0.5) * 14,
      to.y - Math.sin(angle - 0.5) * 14,
      to.x - Math.cos(angle + 0.5) * 14,
      to.y - Math.sin(angle + 0.5) * 14
    );
    this.tweens.add({
      targets: arrow,
      alpha: 0,
      duration: 130,
      onComplete: () => arrow.destroy()
    });
    this.playImpactSpark(to.x, to.y, 0xffdf90, target.sprite.depth + 4);
    this.pulseDefenseBuilding(building, 1.03, -3);
  }

  private playCatapultAttack(building: BuildingView, target: TroopView): void {
    const from = this.defenseFirePoint(building, 0.5);
    const to = this.troopHitPoint(target);
    const apex = new Phaser.Math.Vector2((from.x + to.x) / 2, Math.min(from.y, to.y) - 92);
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(from.x, from.y),
      apex,
      new Phaser.Math.Vector2(to.x, to.y)
    );
    const rock = this.add.graphics().setDepth(902);
    rock.fillStyle(0x5d5042, 1);
    rock.fillCircle(0, 0, 8);
    rock.fillStyle(0x8d7b66, 0.9);
    rock.fillTriangle(-5, -4, 2, -8, 6, -1);
    rock.lineStyle(2, 0x2c241d, 0.55);
    rock.lineBetween(-6, 2, 5, -3);
    rock.setPosition(from.x, from.y);

    const flight = { t: 0 };
    this.tweens.add({
      targets: flight,
      t: 1,
      duration: 420,
      ease: "Sine.easeInOut",
      onUpdate: () => {
        const point = curve.getPoint(flight.t);
        rock.setPosition(point.x, point.y);
        rock.rotation += 0.18;
      },
      onComplete: () => {
        rock.destroy();
        this.playImpactSpark(to.x, to.y, 0xb59a73, target.sprite.depth + 4);
      }
    });
    this.pulseDefenseBuilding(building, 1.06, 6);
  }

  private playLaserAttack(building: BuildingView, target: TroopView): void {
    const from = this.defenseFirePoint(building, 0.64);
    const to = this.troopHitPoint(target);
    const beam = this.add.graphics().setDepth(902);
    const points = jaggedBeamPoints(from, to, 7, 10);
    beam.lineStyle(8, 0x18c9ff, 0.34);
    drawPolyline(beam, points);
    beam.lineStyle(4, 0x73fff1, 0.95);
    drawPolyline(beam, points);
    beam.lineStyle(1, 0xffffff, 1);
    drawPolyline(beam, points);
    this.tweens.add({
      targets: beam,
      alpha: 0,
      duration: 160,
      onComplete: () => beam.destroy()
    });
    target.sprite.setTint(0x9bfff2);
    this.time.delayedCall(80, () => {
      if (!target.dead) {
        target.sprite.clearTint();
      }
    });
    this.playImpactSpark(to.x, to.y, 0x73fff1, target.sprite.depth + 4);
    this.pulseDefenseBuilding(building, 1.06, 0);
  }

  private defenseFirePoint(building: BuildingView, heightRatio: number): { x: number; y: number } {
    const center = buildingCenterScreen(building.instance, building.type);
    return {
      x: center.x,
      y: center.y - Math.max(28, building.image.displayHeight * heightRatio)
    };
  }

  private troopHitPoint(troop: TroopView): { x: number; y: number } {
    return {
      x: troop.sprite.x,
      y: troop.sprite.y - TROOP_SIZE * 0.62
    };
  }

  private pulseDefenseBuilding(building: BuildingView, scale: number, angle: number): void {
    this.tweens.add({
      targets: building.image,
      scaleX: building.image.scaleX * scale,
      scaleY: building.image.scaleY * scale,
      angle,
      duration: 70,
      yoyo: true,
      ease: "Sine.easeOut"
    });
  }

  private playImpactSpark(x: number, y: number, color: number, depth: number): void {
    const spark = this.add.graphics().setDepth(depth);
    spark.lineStyle(3, color, 0.95);
    for (let index = 0; index < 7; index += 1) {
      const angle = -Math.PI / 2 + (index - 3) * 0.42;
      const inner = 3 + (index % 2) * 2;
      const outer = 12 + (index % 3) * 3;
      spark.lineBetween(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner, x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
    }
    spark.lineStyle(1, 0xffffff, 0.9);
    spark.lineBetween(x - 8, y - 2, x + 9, y - 8);
    spark.lineBetween(x - 5, y - 10, x + 7, y + 3);
    this.tweens.add({
      targets: spark,
      alpha: 0,
      scale: 1.35,
      duration: 170,
      onComplete: () => spark.destroy()
    });
  }

  private drawBuildingHealth(building: BuildingView): void {
    if (!building.healthBar || building.ruined) {
      return;
    }

    const position = buildingSpritePosition(building.instance, building.type);
    const ratio = Phaser.Math.Clamp(building.hp / building.maxHp, 0, 1);
    const width = Math.max(HEALTH_BAR_WIDTH, building.type.footprint.w * 22);
    const x = position.x - width / 2;
    const y = position.y - building.image.displayHeight - 12;
    building.healthBar.clear();
    building.healthBar.fillStyle(0x20140d, 0.72);
    building.healthBar.fillRoundedRect(x - 1, y - 1, width + 2, HEALTH_BAR_HEIGHT + 2, 2);
    building.healthBar.fillStyle(ratio > 0.45 ? 0x68c16f : ratio > 0.2 ? 0xf0b94e : 0xde554f, 1);
    building.healthBar.fillRoundedRect(x, y, width * ratio, HEALTH_BAR_HEIGHT, 2);
  }

  private drawTroopHealth(troop: TroopView): void {
    const ratio = Phaser.Math.Clamp(troop.hp / troop.maxHp, 0, 1);
    troop.healthBar.clear();
    troop.healthBar.fillStyle(0x20140d, 0.68);
    troop.healthBar.fillRoundedRect(troop.sprite.x - 18, troop.sprite.y - TROOP_SIZE - 8, 36, HEALTH_BAR_HEIGHT + 2, 2);
    troop.healthBar.fillStyle(ratio > 0.45 ? 0x68c16f : ratio > 0.2 ? 0xf0b94e : 0xde554f, 1);
    troop.healthBar.fillRoundedRect(troop.sprite.x - 17, troop.sprite.y - TROOP_SIZE - 7, 34 * ratio, HEALTH_BAR_HEIGHT, 2);
    troop.healthBar.setDepth(troop.sprite.depth + 1);
  }

  private addTombstone(x: number, y: number, depth: number): void {
    if (this.textures.exists("effect.tombstone")) {
      const stone = this.add
        .image(x, y, "effect.tombstone")
        .setOrigin(0.5, 1)
        .setDisplaySize(34, 34)
        .setDepth(depth)
        .setAlpha(0.95);
      this.tweens.add({
        targets: stone,
        alpha: 0.68,
        duration: 600,
        yoyo: true,
        repeat: 2
      });
      return;
    }

    const stone = this.add.graphics().setDepth(depth);
    stone.fillStyle(0x716250, 0.92);
    stone.fillRoundedRect(x - 8, y - 18, 16, 18, 7);
    stone.fillRect(x - 10, y - 3, 20, 5);
    stone.lineStyle(2, 0x3c2f24, 0.9);
    stone.lineBetween(x, y - 14, x, y - 5);
    stone.lineBetween(x - 4, y - 10, x + 4, y - 10);
    this.tweens.add({
      targets: stone,
      alpha: 0.65,
      duration: 600,
      yoyo: true,
      repeat: 2
    });
  }

  private updateTroopDepths(): void {
    for (const troop of this.troops.values()) {
      troop.sprite.setDepth(troopDepth(troop.tileX, troop.tileY));
      troop.healthBar.setDepth(troop.sprite.depth + 1);
    }
  }

  private isDeployTile(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.localBase.width || y >= this.localBase.height) {
      return false;
    }

    return !this.localBase.buildings.some((building) => {
      const type = this.getBuildingType(building.typeId);
      if (x >= building.x && x < building.x + type.footprint.w && y >= building.y && y < building.y + type.footprint.h) {
        return true;
      }
      if (type.category !== "defense") {
        return false;
      }
      return x >= building.x - 1 && x < building.x + type.footprint.w + 1 && y >= building.y - 1 && y < building.y + type.footprint.h + 1;
    });
  }

  private hasTroopRemaining(troopTypeId: string): boolean {
    const army = this.options.battle?.army ?? [];
    const total = army.find((item) => item.troopTypeId === troopTypeId)?.count ?? 0;
    const deployed = this.deployedCounts.get(troopTypeId) ?? 0;
    return deployed < total;
  }

  private flashFootprint(x: number, y: number, w: number, h: number, color: number): void {
    const graphic = this.add.graphics().setDepth(1);
    graphic.fillStyle(color, 0.28);
    graphic.lineStyle(2, color, 0.9);
    drawFootprintTiles(graphic, x, y, w, h);
    this.tweens.add({
      targets: graphic,
      alpha: 0,
      duration: 250,
      onComplete: () => graphic.destroy()
    });
  }

  private drawFootprintPreview(x: number, y: number, type: BuildingType, valid: boolean): void {
    this.clearFootprintPreview();
    const color = valid ? VALID_COLOR : INVALID_COLOR;
    this.placementPreview = this.add.graphics().setDepth(1000);
    this.placementPreview.fillStyle(color, 0.26);
    this.placementPreview.lineStyle(3, color, 0.95);
    drawFootprintTiles(this.placementPreview, x, y, type.footprint.w, type.footprint.h);
  }

  private clearFootprintPreview(): void {
    this.placementPreview?.destroy();
    this.placementPreview = undefined;
  }

  private getBuildingType(typeId: string): BuildingType {
    const type = this.gameContent.buildings.find((candidate) => candidate.id === typeId);
    if (!type) {
      throw new Error(`未知建筑类型：${typeId}`);
    }
    return type;
  }

  private getEffectiveTroop(troop: TroopType): TroopType {
    return getEffectiveTroopType(troop, this.options.battle?.troopLevels?.[troop.id] ?? 1);
  }
}

export function isValidBase(base: BaseLayout, gameContent: ContentBundle = content): boolean {
  const occupied = new Set<string>();
  for (const building of base.buildings) {
    const type = getBuildingType(building.typeId, gameContent);
    if (building.x < 0 || building.y < 0 || building.x + type.footprint.w > base.width || building.y + type.footprint.h > base.height) {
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

export function cloneBase(base: BaseLayout): BaseLayout {
  return {
    ...base,
    buildings: base.buildings.map((building) => ({ ...building }))
  };
}

function pointerToTile(pointer: Phaser.Input.Pointer, camera: Phaser.Cameras.Scene2D.Camera): { x: number; y: number } {
  const worldPoint = camera.getWorldPoint(pointer.x, pointer.y);
  return screenToTile(worldPoint.x, worldPoint.y);
}

function getBuildingType(typeId: string, gameContent: ContentBundle = content): BuildingType {
  const type = gameContent.buildings.find((candidate) => candidate.id === typeId);
  if (!type) {
    throw new Error(`未知建筑类型：${typeId}`);
  }
  return type;
}

function tileToScreen(x: number, y: number): { x: number; y: number } {
  return {
    x: MAP_ORIGIN_X + (x - y) * (ISO_TILE_WIDTH / 2),
    y: MAP_ORIGIN_Y + (x + y) * (ISO_TILE_HEIGHT / 2)
  };
}

function screenToTile(screenX: number, screenY: number): { x: number; y: number } {
  const localX = (screenX - MAP_ORIGIN_X) / (ISO_TILE_WIDTH / 2);
  const localY = (screenY - MAP_ORIGIN_Y) / (ISO_TILE_HEIGHT / 2);
  return {
    x: Math.floor((localY + localX) / 2),
    y: Math.floor((localY - localX) / 2)
  };
}

function tileCenterToScreen(x: number, y: number): { x: number; y: number } {
  return tileRectCenterToScreen(x, y, 1, 1);
}

function tileRectCenterToScreen(x: number, y: number, w: number, h: number): { x: number; y: number } {
  const top = tileToScreen(x, y);
  const right = tileToScreen(x + w, y);
  const bottom = tileToScreen(x + w, y + h);
  const left = tileToScreen(x, y + h);
  return {
    x: (top.x + right.x + bottom.x + left.x) / 4,
    y: (top.y + right.y + bottom.y + left.y) / 4
  };
}

function tilePolygon(x: number, y: number): Phaser.Math.Vector2[] {
  return footprintPolygon(x, y, 1, 1);
}

function footprintPolygon(x: number, y: number, w: number, h: number): Phaser.Math.Vector2[] {
  const top = tileToScreen(x, y);
  const right = tileToScreen(x + w, y);
  const bottom = tileToScreen(x + w, y + h);
  const left = tileToScreen(x, y + h);
  return [
    new Phaser.Math.Vector2(top.x, top.y),
    new Phaser.Math.Vector2(right.x, right.y),
    new Phaser.Math.Vector2(bottom.x, bottom.y),
    new Phaser.Math.Vector2(left.x, left.y)
  ];
}

function buildingSpritePosition(building: BuildingInstance, type: BuildingType): { x: number; y: number } {
  const base = tileToScreen(building.x + type.footprint.w, building.y + type.footprint.h);
  return {
    x: base.x,
    y: base.y
  };
}

function setBuildingDisplaySize(image: Phaser.GameObjects.Image, type: BuildingType): void {
  const source = image.texture.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
  const sourceWidth = source?.width || 1;
  const sourceHeight = source?.height || sourceWidth;
  const aspectRatio = sourceHeight / sourceWidth;
  const displayWidth = type.footprint.w * ISO_TILE_WIDTH * BUILDING_SCALE;
  image.setDisplaySize(displayWidth, displayWidth * aspectRatio);
}

function setRuinDisplaySize(image: Phaser.GameObjects.Image, type: BuildingType): void {
  const source = image.texture.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
  const sourceWidth = source?.width || 1;
  const sourceHeight = source?.height || sourceWidth;
  const aspectRatio = sourceHeight / sourceWidth;
  const normalWidth = type.footprint.w * ISO_TILE_WIDTH * BUILDING_SCALE;
  const shrink = type.category === "wall" ? 0.62 : type.category === "core" ? 0.58 : 0.56;
  const maxWidth = type.category === "wall" ? 34 : type.category === "core" ? 86 : 68;
  const displayWidth = Math.min(normalWidth * shrink, maxWidth);
  image.setDisplaySize(displayWidth, displayWidth * aspectRatio);
}

function pendingBuildInstance(pending: PendingBuildView): BuildingInstance {
  return {
    id: "__pending_build__",
    typeId: pending.type.id,
    level: 1,
    x: pending.x,
    y: pending.y
  };
}

function findPlacement(base: BaseLayout, type: BuildingType, gameContent: ContentBundle = content): { x: number; y: number } | undefined {
  const centerX = Math.floor((base.width - type.footprint.w) / 2);
  const centerY = Math.floor((base.height - type.footprint.h) / 2);
  const candidates: Array<{ x: number; y: number; distance: number }> = [];
  for (let y = 0; y <= base.height - type.footprint.h; y += 1) {
    for (let x = 0; x <= base.width - type.footprint.w; x += 1) {
      candidates.push({ x, y, distance: Math.abs(x - centerX) + Math.abs(y - centerY) });
    }
  }

  candidates.sort((a, b) => a.distance - b.distance);
  for (const candidate of candidates) {
    const nextBase = {
      ...base,
      buildings: [
        ...base.buildings,
        {
          id: "__pending_build__",
          typeId: type.id,
          level: 1,
          x: candidate.x,
          y: candidate.y
        }
      ]
    };
    if (isValidBase(nextBase, gameContent)) {
      return { x: candidate.x, y: candidate.y };
    }
  }
  return undefined;
}

function buildingDepth(building: BuildingInstance, type: BuildingType): number {
  return 10 + (building.x + type.footprint.w + building.y + type.footprint.h) * 4;
}

function troopDepth(x: number, y: number): number {
  return 40 + Math.floor((x + y) * 4);
}

function buildingCenterTile(building: BuildingInstance, type: BuildingType): { x: number; y: number } {
  return {
    x: building.x + type.footprint.w / 2,
    y: building.y + type.footprint.h / 2
  };
}

function nearestPointOnBuilding(x: number, y: number, building: BuildingView): { x: number; y: number } {
  return {
    x: clamp(x, building.instance.x, building.instance.x + building.type.footprint.w),
    y: clamp(y, building.instance.y, building.instance.y + building.type.footprint.h)
  };
}

function distanceToBuildingFootprint(x: number, y: number, building: BuildingView): number {
  const nearest = nearestPointOnBuilding(x, y, building);
  return Phaser.Math.Distance.Between(x, y, nearest.x, nearest.y);
}

function buildingCenterScreen(building: BuildingInstance, type: BuildingType): { x: number; y: number } {
  return tileRectCenterToScreen(building.x, building.y, type.footprint.w, type.footprint.h);
}

function jaggedBeamPoints(
  from: { x: number; y: number },
  to: { x: number; y: number },
  segmentCount: number,
  amplitude: number
): Array<{ x: number; y: number }> {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const normalX = -dy / length;
  const normalY = dx / length;
  const points = [from];
  for (let index = 1; index < segmentCount; index += 1) {
    const t = index / segmentCount;
    const offset = (index % 2 === 0 ? -1 : 1) * amplitude * (0.72 + (index % 3) * 0.16);
    points.push({
      x: from.x + dx * t + normalX * offset,
      y: from.y + dy * t + normalY * offset
    });
  }
  points.push(to);
  return points;
}

function drawPolyline(graphic: Phaser.GameObjects.Graphics, points: Array<{ x: number; y: number }>): void {
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    if (!previous || !current) {
      continue;
    }
    graphic.lineBetween(previous.x, previous.y, current.x, current.y);
  }
}

function ticksToMs(ticks: number, gameContent: ContentBundle): number {
  return (ticks / gameContent.economy.ticksPerSecond) * 1000;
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

function drawFootprintTiles(graphic: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  for (let tileY = y; tileY < y + h; tileY += 1) {
    for (let tileX = x; tileX < x + w; tileX += 1) {
      const tile = tilePolygon(tileX, tileY);
      graphic.fillPoints(tile, true);
      graphic.strokePoints(tile, true);
    }
  }
}

function drawWallConnector(graphic: Phaser.GameObjects.Graphics, fromX: number, fromY: number, toX: number, toY: number): void {
  const from = tileCenterToScreen(fromX, fromY);
  const to = tileCenterToScreen(toX, toY);
  graphic.lineStyle(18, 0x34261d, 0.88);
  graphic.lineBetween(from.x, from.y, to.x, to.y);
  graphic.lineStyle(12, 0x776b5d, 1);
  graphic.lineBetween(from.x, from.y - 1, to.x, to.y - 1);
  graphic.lineStyle(4, 0xd1b56c, 0.9);
  graphic.lineBetween(from.x, from.y - 6, to.x, to.y - 6);
}

function drawBoardLine(graphic: Phaser.GameObjects.Graphics, fromX: number, fromY: number, toX: number, toY: number): void {
  const from = tileToScreen(fromX, fromY);
  const to = tileToScreen(toX, toY);
  graphic.lineBetween(from.x, from.y, to.x, to.y);
}

function clampGridPoint(point: { x: number; y: number }, width: number, height: number): { x: number; y: number } {
  return {
    x: clamp(Math.floor(point.x), 0, width - 1),
    y: clamp(Math.floor(point.y), 0, height - 1)
  };
}

function pointKey(x: number, y: number): string {
  return `${x},${y}`;
}

function parsePointKey(key: string): { x: number; y: number } {
  const [rawX, rawY] = key.split(",");
  return {
    x: Number(rawX),
    y: Number(rawY)
  };
}

function reconstructPath(cameFrom: Map<string, string>, currentKey: string): Array<{ x: number; y: number }> {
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

function pathScore(
  point: { x: number; y: number },
  gScore: Map<string, number>,
  goals: Array<{ x: number; y: number }>
): number {
  return (gScore.get(pointKey(point.x, point.y)) ?? Number.POSITIVE_INFINITY) + nearestManhattanDistance(point, goals);
}

function nearestManhattanDistance(point: { x: number; y: number }, goals: Array<{ x: number; y: number }>): number {
  let best = Number.POSITIVE_INFINITY;
  for (const goal of goals) {
    best = Math.min(best, Math.abs(point.x - goal.x) + Math.abs(point.y - goal.y));
  }
  return best;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
