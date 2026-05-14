import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { content as baseContent } from "./index";
import { parseProgressionYaml } from "./progression-yaml";

export * from "./index";

const progressionPath = fileURLToPath(new URL("../data/progression.yaml", import.meta.url));
const progressionYaml = readFileSync(progressionPath, "utf8");

export const progression = parseProgressionYaml(progressionYaml);

export const content = {
  ...baseContent,
  progression
};
