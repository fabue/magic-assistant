import type { CardDetail, Goal, GoalPage, SearchResponse, Status, TagPage, TagSuggestion, Theme } from "../../shared/types.ts";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("Can't reach Magic Assistant. Is it still running in your terminal?");
  }
  const body = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok) throw new Error(body?.error ?? `Something went wrong (${response.status}).`);
  return body as T;
}

export const getStatus = () => request<Status>("/status");
export const startUpdate = () =>
  request<Status>("/update", { method: "POST", headers: { "X-Requested-With": "magic-assistant" } });
export const search = (params: Record<string, string>, signal: AbortSignal) =>
  request<SearchResponse>(`/search?${new URLSearchParams(params)}`, { signal });
export const getCard = (id: string, signal: AbortSignal) =>
  request<CardDetail>(`/cards/${encodeURIComponent(id)}`, { signal });
export const getTags = (text: string, signal: AbortSignal) =>
  request<TagSuggestion[]>(`/tags?${new URLSearchParams({ q: text })}`, { signal });
export const getThemes = () => request<Theme[]>("/themes");
export const getGoals = () => request<Goal[]>("/explore");
export const getGoal = (id: string) => request<GoalPage>(`/explore/goal/${encodeURIComponent(id)}`);
export const getTag = (slug: string) => request<TagPage>(`/explore/tag/${encodeURIComponent(slug)}`);
export const imagePath = (printId: string, side: "front" | "back", size: "grid" | "large") =>
  `/api/images/${printId}/${side}/${size}`;
