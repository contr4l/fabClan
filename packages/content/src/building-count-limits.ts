import type { BuildingLimitConfig } from "@fabclan/shared";

export const buildingLimits: BuildingLimitConfig = {
  byCoreLevel: {
    "1": {
      core: 1,
      barracks: 1,
      "research-lab": 1,
      "gold-mine": 2,
      "elixir-collector": 2,
      "gold-storage": 1,
      "elixir-storage": 1,
      "spell-factory": 0,
      cannon: 2,
      "arrow-tower": 1,
      "laser-tower": 0,
      catapult: 0,
      wall: 25
    },
    "2": {
      core: 1,
      barracks: 2,
      "research-lab": 1,
      "gold-mine": 3,
      "elixir-collector": 3,
      "gold-storage": 2,
      "elixir-storage": 2,
      "spell-factory": 1,
      cannon: 3,
      "arrow-tower": 2,
      "laser-tower": 1,
      catapult: 1,
      wall: 50
    },
    "3": {
      core: 1,
      barracks: 3,
      "research-lab": 1,
      "gold-mine": 4,
      "elixir-collector": 4,
      "gold-storage": 3,
      "elixir-storage": 3,
      "spell-factory": 1,
      cannon: 4,
      "arrow-tower": 3,
      "laser-tower": 2,
      catapult: 2,
      wall: 75
    },
    "4": {
      core: 1,
      barracks: 4,
      "research-lab": 1,
      "gold-mine": 5,
      "elixir-collector": 5,
      "gold-storage": 4,
      "elixir-storage": 4,
      "spell-factory": 1,
      cannon: 5,
      "arrow-tower": 4,
      "laser-tower": 3,
      catapult: 2,
      wall: 100
    },
    "5": {
      core: 1,
      barracks: 5,
      "research-lab": 1,
      "gold-mine": 6,
      "elixir-collector": 6,
      "gold-storage": 5,
      "elixir-storage": 5,
      "spell-factory": 2,
      cannon: 6,
      "arrow-tower": 5,
      "laser-tower": 4,
      catapult: 3,
      wall: 125
    }
  }
};

export function getBuildingLimit(typeId: string, coreLevel: number): number {
  const availableLevels = Object.keys(buildingLimits.byCoreLevel)
    .map((level) => Number(level))
    .filter((level) => Number.isFinite(level) && level <= coreLevel)
    .sort((a, b) => b - a);
  const matchedLevel = availableLevels[0] ?? 0;
  return buildingLimits.byCoreLevel[String(matchedLevel)]?.[typeId] ?? 0;
}
