# FabClan

Browser-based asynchronous attack-defense strategy game prototype.

## Run

```bash
npm install
npm run dev
```

Local services:

- Web: http://localhost:5173
- API: http://localhost:4000

## Current MVP

- Vite + React + Phaser web client.
- Fastify API.
- Shared deterministic battle simulation package.
- Base editor with draggable SVG buildings.
- Campaign and PvP battle session flow.
- Deployment event recording.
- Server-side battle replay and reward settlement.
- SQLite-backed API repository with base snapshots, battle reports, and resource ledger.

## Data Storage

The API writes local development data to `data/fabclan.sqlite` by default. Override this with `FABCLAN_DB_PATH=/absolute/path/to/fabclan.sqlite` when you need a different local database file.

The game code talks to a `GameRepository` interface under `apps/api/src/repositories`, so replacing SQLite with PostgreSQL should be a repository implementation and `FABCLAN_DB_DRIVER` switch rather than a route or simulation rewrite.

## Project Layout

```text
apps/
  web/
  api/
packages/
  shared/
  content/
  sim/
docs/
  game-design.md
```

## Next Technical Step

Add PostgreSQL-backed repositories while preserving the current route contracts and shared simulation boundary.
