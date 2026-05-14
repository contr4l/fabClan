import type {
  ArmyUpdatePayload,
  BaseLayout,
  BattleReport,
  BattleResult,
  BattleStartPayload,
  BattleSubmitPayload,
  ContentBundle,
  PlayerState
} from "@fabclan/shared";

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:4000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(error.message ?? "请求失败");
  }

  return response.json() as Promise<T>;
}

export const api = {
  getContent: () => request<ContentBundle>("/content/latest"),
  getMe: () => request<PlayerState>("/me"),
  saveBase: (base: BaseLayout) =>
    request<PlayerState>("/me/base", {
      method: "PUT",
      body: JSON.stringify(base)
    }),
  buildBuilding: (typeId: string, position?: { x: number; y: number }) =>
    request<PlayerState>("/me/base/build", {
      method: "POST",
      body: JSON.stringify({ typeId, ...position })
    }),
  upgradeBuilding: (buildingId: string) =>
    request<PlayerState>(`/me/base/buildings/${buildingId}/upgrade`, {
      method: "POST"
    }),
  upgradeTroop: (troopTypeId: string) =>
    request<PlayerState>(`/me/troops/${troopTypeId}/upgrade`, {
      method: "POST"
    }),
  saveArmy: (payload: ArmyUpdatePayload) =>
    request<PlayerState>("/me/army", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  startCampaign: (levelId: string) =>
    request<BattleStartPayload>(`/campaign/${levelId}/start`, {
      method: "POST"
    }),
  submitCampaign: (levelId: string, payload: BattleSubmitPayload) =>
    request<{ result: BattleResult; player: PlayerState }>(`/campaign/${levelId}/submit`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  matchPvp: () =>
    request<BattleStartPayload>("/pvp/match", {
      method: "POST"
    }),
  submitPvp: (payload: BattleSubmitPayload) =>
    request<{ result: BattleResult; player: PlayerState }>(`/pvp/attacks/${payload.battleId}/submit`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  getReports: () => request<BattleReport[]>("/pvp/reports")
};
