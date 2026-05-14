import type { BattleStartPayload } from "@fabclan/shared";

export type AttackSession = BattleStartPayload & {
  attackerId: string;
  defenderId: string;
  createdAt: string;
  status: "open" | "submitted";
};
