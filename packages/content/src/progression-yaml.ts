import type { ProgressionConfig } from "@fabclan/shared";

type ParsedYaml = Record<string, unknown>;

export function parseProgressionYaml(source: string): ProgressionConfig {
  const parsed = parseSimpleYaml(source);
  const rawBuildings = readRecord(parsed, "buildings");
  const buildings: ProgressionConfig["buildings"] = {};

  for (const [buildingId, rawRule] of Object.entries(rawBuildings)) {
    if (!isRecord(rawRule)) {
      throw new Error(`Invalid progression rule for ${buildingId}`);
    }

    const buildRequiredLevel = readNumber(rawRule, "build_required_level");
    const buildRequiredPlayerLevel = readOptionalNumber(rawRule, "build_required_player_level", 1);
    const rawLevelCosts = readRecord(rawRule, "level_costs");
    const levelCosts: ProgressionConfig["buildings"][string]["levelCosts"] = {};

    for (const [level, rawCost] of Object.entries(rawLevelCosts)) {
      if (!isRecord(rawCost)) {
        throw new Error(`Invalid level cost for ${buildingId} level ${level}`);
      }
      levelCosts[level] = {
        gold: readNumber(rawCost, "gold"),
        elixir: readNumber(rawCost, "elixir")
      };
    }

    buildings[buildingId] = {
      buildRequiredLevel,
      buildRequiredPlayerLevel,
      levelCosts
    };
  }

  return { buildings };
}

function parseSimpleYaml(source: string): ParsedYaml {
  const root: ParsedYaml = {};
  const stack: Array<{ indent: number; value: ParsedYaml }> = [{ indent: -1, value: root }];
  const lines = source.split(/\r?\n/);

  for (const line of lines) {
    const withoutComment = line.replace(/\s+#.*$/, "");
    if (!withoutComment.trim()) {
      continue;
    }

    const indent = withoutComment.match(/^ */)?.[0].length ?? 0;
    const trimmed = withoutComment.trim();
    const separatorIndex = trimmed.indexOf(":");
    if (separatorIndex === -1) {
      throw new Error(`Invalid YAML line: ${line}`);
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1]!.indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1]!.value;
    if (rawValue === "") {
      const child: ParsedYaml = {};
      parent[key] = child;
      stack.push({ indent, value: child });
    } else {
      parent[key] = parseScalar(rawValue);
    }
  }

  return root;
}

function parseScalar(value: string): ParsedYaml | string | number {
  if (value.startsWith("{") && value.endsWith("}")) {
    const record: ParsedYaml = {};
    const body = value.slice(1, -1).trim();
    if (!body) {
      return record;
    }

    for (const part of body.split(",")) {
      const separatorIndex = part.indexOf(":");
      if (separatorIndex === -1) {
        throw new Error(`Invalid inline YAML object: ${value}`);
      }
      const key = part.slice(0, separatorIndex).trim();
      const rawValue = part.slice(separatorIndex + 1).trim();
      record[key] = parseScalar(rawValue);
    }
    return record;
  }
  if (/^-?\d+(\.\d+)?$/.test(value)) {
    return Number(value);
  }
  return value.replace(/^["']|["']$/g, "");
}

function readRecord(parent: ParsedYaml, key: string): ParsedYaml {
  const value = parent[key];
  if (!isRecord(value)) {
    throw new Error(`Expected YAML object at ${key}`);
  }
  return value;
}

function readNumber(parent: ParsedYaml, key: string): number {
  const value = parent[key];
  if (typeof value !== "number") {
    throw new Error(`Expected YAML number at ${key}`);
  }
  return value;
}

function readOptionalNumber(parent: ParsedYaml, key: string, fallback: number): number {
  const value = parent[key];
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "number") {
    throw new Error(`Expected YAML number at ${key}`);
  }
  return value;
}

function isRecord(value: unknown): value is ParsedYaml {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
