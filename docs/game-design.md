# Web Async Strategy Game Design

## Goal

Build a browser-based asynchronous multiplayer attack-defense strategy game inspired by base-building games, starting with the smallest playable system:

1. Players build and arrange a base.
2. Players earn resources from single-player campaign battles.
3. Players attack other players' saved base snapshots to loot resources.
4. During attack, players deploy different troop types at different times and positions.

The first version should prioritize a reliable game loop, deterministic combat resolution, and clean extension points for art, audio, and balance data.

## Recommended Stack

### Frontend

- TypeScript
- Vite
- React
- Phaser

Use React for account screens, base management panels, battle reports, inventory, and meta-game UI. Use Phaser for the actual 2D interactive game scenes: base layout editor, campaign battle, PvP battle playback, deployment input, animations, camera movement, tile interaction, and effects.

Avoid server-side rendering for the MVP. This is primarily an authenticated game app, not a content site, so a single-page app is simpler and fits the runtime model better.

### Backend

- TypeScript
- Fastify
- PostgreSQL
- Prisma or Drizzle
- Zod

Use Fastify for explicit game APIs and deterministic battle resolution endpoints. PostgreSQL stores accounts, resources, layouts, battles, battle logs, reward ledgers, and content versions. Use Prisma if you want a mature ORM workflow and schema migrations; use Drizzle if you prefer lighter SQL-first TypeScript.

Supabase can be used as managed PostgreSQL, Auth, and Storage if you want faster MVP operations. Keep the game API as a separate TypeScript service so combat simulation, validation, and reward transactions remain under your control.

### Realtime

Do not add a realtime multiplayer framework for the MVP.

This game design is asynchronous: the defender does not need to be online during an attack. The attacker plays locally, submits a deployment log, and the server replays the battle to calculate the official result.

Add Colyseus or a similar realtime server later only if you introduce features like live spectating, real-time clan war coordination, co-op attacks, or synchronous PvP.

### Monorepo Layout

```text
apps/
  web/                 # Vite + React + Phaser client
  api/                 # Fastify API service
packages/
  sim/                 # deterministic battle simulation shared by client and server
  content/             # buildings, troops, campaign, economy data schemas and JSON
  shared/              # shared TypeScript types, validators, constants
  assets/              # generated asset manifest types and asset loading helpers
docs/
  game-design.md
```

## Core Architecture

### Authoritative Model

The client is responsible for interaction and presentation. The server is responsible for truth.

The client may run the same simulation locally for instant visual feedback, but the server must recompute every battle result from:

- base snapshot
- attacker army
- deterministic random seed
- deployment event log
- content version

The server never trusts the client-submitted battle result.

### Deterministic Battle Flow

1. Attacker asks for a target.
2. Server creates an attack session with:
   - defender base snapshot
   - lootable resource snapshot
   - attacker army snapshot
   - content version
   - random seed
   - battle time limit
3. Client plays the battle and records deployment events:
   - tick
   - troop type
   - position
   - quantity
4. Client submits only the deployment log.
5. Server validates the log.
6. Server replays the simulation deterministically.
7. Server writes the reward, damage, report, and replay in a database transaction.

### Combat Simulation

Use a fixed-tick simulation instead of real-time floating physics.

Initial recommendation:

- 10 simulation ticks per second.
- Tile-based map.
- Buildings occupy rectangular footprints.
- Troops move across walkable tiles.
- Turrets choose targets by deterministic priority rules.
- Troops choose targets by deterministic priority rules.
- Randomness only comes from a seeded RNG.
- Floating-point behavior should be minimized or isolated.

This makes server replay, client preview, tests, and anti-cheat much easier.

### Deployment Rules

For the MVP:

- Troops can be deployed only on valid deployment tiles.
- Valid deployment tiles are outside building footprints and outside blocked terrain.
- Optionally restrict deployment to map edges or an outer ring.
- Each deployment event is validated against army capacity and battle time.
- Different troop types can have different deploy constraints later.

## Game Systems

### Base Building

Minimum features:

- Grid map.
- Building placement, move, rotate if needed, remove.
- Building footprint validation.
- Save/load base layout.
- Building types:
  - resource storage
  - resource collector
  - defensive tower
  - core/town hall equivalent
  - wall or blocker, optional for MVP

Save layout as building instances:

```ts
type BuildingInstance = {
  id: string;
  typeId: string;
  level: number;
  x: number;
  y: number;
  rotation?: 0 | 90 | 180 | 270;
};
```

### Single-Player Campaign

Campaign battles are predefined defender layouts with fixed reward tables.

Use this system to bootstrap resources before PvP is fun:

- level id
- enemy base layout
- allowed army or recommended army
- first-clear rewards
- repeat rewards, if enabled
- star thresholds

All rewards must go through the same resource ledger as PvP rewards.

### PvP Attack

The first PvP system should be simple:

- Match the attacker against an eligible saved base snapshot.
- Lock an attack session.
- Resolve the official result after submission or timeout.
- Loot is capped by defender available resources and game balance rules.
- Defender receives a battle report.
- Optional shield or cooldown can be added later.

### Replay

Store replay as:

- base snapshot id
- content version
- seed
- deployment events
- final result summary

Do not store full per-tick world state unless debugging. Full state is expensive and unnecessary if the simulation is deterministic.

## Data Model Draft

### Accounts And Progression

- `users`
- `player_profiles`
- `player_resources`
- `player_progression`
- `troop_inventory`
- `building_inventory`

### Base

- `base_layouts`
- `base_buildings`
- `base_snapshots`

Snapshots are important because a defender may edit their base after being matched. An attack should resolve against the exact base that was offered.

### Battle

- `attack_sessions`
- `battle_reports`
- `battle_events`
- `campaign_results`

### Economy

- `resource_ledger`

All resource changes should be append-only ledger entries first, with current balances updated transactionally. This makes debugging, rollback, and anti-cheat review easier.

### Content

- `content_versions`
- `asset_manifests`

Balance data should be versioned because old replays must resolve against the old stats they were played with.

## Content And Extension Interfaces

### Balance Data

Keep balance data out of hardcoded gameplay logic.

```text
packages/content/data/
  buildings.json
  troops.json
  projectiles.json
  campaign-levels.json
  economy.json
```

Example troop config:

```json
{
  "id": "grunt",
  "displayName": "Grunt",
  "housing": 1,
  "hp": 120,
  "moveSpeedTilesPerSecond": 1.4,
  "attackDamage": 18,
  "attackIntervalTicks": 10,
  "targetPriority": ["defense", "resource", "core", "any"],
  "assetKey": "troop.grunt",
  "sfxDeploy": "sfx.deploy.grunt",
  "sfxAttack": "sfx.attack.melee"
}
```

### Art Assets

Use asset keys, not file paths, inside game data.

```json
{
  "sprites": {
    "building.cannon.level1": "/assets/buildings/cannon-l1.png",
    "troop.grunt": "/assets/troops/grunt.png"
  },
  "atlases": {},
  "audio": {
    "music.battle.default": "/assets/audio/music-battle-default.ogg",
    "sfx.deploy.grunt": "/assets/audio/sfx-deploy-grunt.wav"
  }
}
```

The renderer loads assets by key. The simulation only knows logical ids and stats.

### Audio

Add an `AudioManager` interface early, even if the first implementation only plays placeholder sounds:

```ts
interface GameAudio {
  playMusic(key: string, options?: { loop?: boolean; volume?: number }): void;
  stopMusic(key?: string): void;
  playSfx(key: string, options?: { volume?: number; rate?: number }): void;
  setBusVolume(bus: "music" | "sfx" | "ui", volume: number): void;
}
```

### Simulation Interface

The simulation package should be renderer-agnostic:

```ts
type SimInput = {
  seed: string;
  contentVersion: string;
  base: BaseSnapshot;
  army: ArmySnapshot;
  events: DeploymentEvent[];
  maxTicks: number;
};

type SimResult = {
  winner: "attacker" | "defender" | "timeout";
  destructionPercent: number;
  stars: number;
  loot: ResourceAmount[];
  survivingTroops: TroopSummary[];
};

function runBattle(input: SimInput): SimResult;
```

## Anti-Cheat Principles

- Server validates every deployment event.
- Server recomputes every battle result.
- Server performs reward writes in database transactions.
- Client never sends final loot, stars, or damage as trusted values.
- Content version and base snapshot are immutable for each battle.
- Add rate limits to target search, battle start, battle submit, and reward claim endpoints.
- Store suspicious logs for review when validation fails.

## API Draft

### Base

- `GET /me/base`
- `PUT /me/base`
- `POST /me/base/snapshot`

### Campaign

- `GET /campaign/levels`
- `POST /campaign/:levelId/start`
- `POST /campaign/:levelId/submit`

### PvP

- `POST /pvp/match`
- `POST /pvp/attacks/:attackId/start`
- `POST /pvp/attacks/:attackId/submit`
- `GET /pvp/reports`
- `GET /pvp/replays/:battleId`

### Content

- `GET /content/latest`
- `GET /content/:version`
- `GET /assets/manifest`

## MVP Milestones

### Milestone 1: Project Foundation

- Monorepo scaffold.
- Web app shell.
- Phaser scene bootstrapping.
- API service.
- Database schema and migrations.
- Shared content schema validation.

### Milestone 2: Base Editor

- Grid renderer.
- Building palette.
- Drag/place/move/remove buildings.
- Placement validation.
- Save/load base.

### Milestone 3: Deterministic Battle Sim

- Shared `packages/sim`.
- Basic pathing.
- Basic troop attack behavior.
- Basic tower attack behavior.
- Seeded RNG.
- Unit tests for repeatability.

### Milestone 4: Campaign

- Static campaign layouts.
- Battle start/submit flow.
- Server-side replay and reward grant.
- Campaign result UI.

### Milestone 5: Async PvP

- Target matching.
- Base snapshots.
- Attack session lifecycle.
- Server-side replay.
- Loot calculation.
- Battle reports.

### Milestone 6: Polish Hooks

- Asset manifest.
- Audio manager.
- Balance data editor workflow or JSON validation.
- Replay viewer.
- Basic telemetry and admin inspection.

## Decisions To Defer

- Clans/guilds.
- Global leaderboard.
- Building upgrade timers.
- Monetization.
- Live PvP.
- Complex wall-breaking and advanced pathfinding.
- Large-scale asset pipeline.
- Mobile native packaging.

## Main Technical Risks

1. Deterministic simulation drift between client and server.
2. Pathfinding performance when many troops are active.
3. Economy exploits if rewards are not ledgered and transactional.
4. PvP matchmaking feeling unfair with a small player pool.
5. Content versioning mistakes breaking old replays.

Treat the simulation package and reward ledger as the highest-risk parts of the MVP.
