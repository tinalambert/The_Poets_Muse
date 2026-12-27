import { Platform } from "react-native";
import { getDeviceKey } from "./device";

export type Category = "romantic" | "grief" | "whimsical" | "milestone" | "oddly_specific" | "hope" | "spiritual";

export type Prompt = {
  id: string;
  persona: string;
  scenario: string;
  category: Category;
  source: "curated" | "ai";
  created_at: string;
};

export const CATEGORY_LABELS: Record<Category | "all", string> = {
  all: "All",
  romantic: "Romantic",
  grief: "Grief",
  hope: "Hope",
  spiritual: "Spiritual",
  whimsical: "Whimsical",
  milestone: "Milestones",
  oddly_specific: "Oddly Specific",
};

export const CATEGORIES: (Category | "all")[] = [
  "all",
  "romantic",
  "grief",
  "hope",
  "spiritual",
  "whimsical",
  "milestone",
  "oddly_specific",
];

// Set EXPO_PUBLIC_BACKEND_URL for real phones and for deployment. Without it, development
// builds use this computer, and a deployed website uses its own address.
const LOCAL = Platform.OS === "android" ? "http://10.0.2.2:8001" : "http://localhost:8001";
const BASE = (
  process.env.EXPO_PUBLIC_BACKEND_URL || (Platform.OS === "web" && !__DEV__ ? "" : LOCAL)
).replace(/\/+$/, "");

const TIMEOUT_MS = 25_000;

async function send(path: string, init: RequestInit = {}, withKey = true): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (withKey) headers["X-Device-Key"] = await deviceKey();
  try {
    headers["X-Timezone"] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // The server falls back to UTC.
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, { ...init, headers, signal: abort.signal });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(await problem(res));
  return res;
}

async function problem(res: Response): Promise<string> {
  const detail = await res.json().then((b) => b?.detail).catch(() => null);
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, "");
  return `Something went wrong on the server (${res.status}). Please try again.`;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  return (await send(path, init)).json();
}

export const deviceKey = () =>
  getDeviceKey(async () => {
    const res = await send("/devices", { method: "POST" }, false);
    return (await res.json()).device_key;
  });

export type Draft = {
  prompt_id: string;
  text: string;
  word_count: number;
  updated_at?: string;
  finished: boolean;
  finished_at: string | null;
  prompt_snapshot?: Prompt | null;
};

export type CompletedRow = { draft: Draft; prompt: Prompt | null };

export type Profile = { handle: string; commission_url: string; watermark_enabled: boolean };

const id_ = encodeURIComponent;

export const MAX_POEM_CHARS = 50_000;

export const categoryLabel = (c?: string | null): string | undefined =>
  c && c !== "all" ? CATEGORY_LABELS[c as Category] : undefined;

export const api = {
  generate: (category: string | null) =>
    req<Prompt>("/prompts/generate", {
      method: "POST",
      body: JSON.stringify({ category: category ?? "all" }),
    }),
  history: () => req<Prompt[]>("/prompts/history"),
  deleteHistory: (id: string) =>
    req<{ deleted: number }>(`/prompts/history/${id_(id)}`, { method: "DELETE" }),
  clearHistory: () => req<{ deleted: number }>("/prompts/history", { method: "DELETE" }),
  favorites: () => req<Prompt[]>("/prompts/favorites"),
  saveFavorite: (prompt: Prompt) =>
    req<Prompt>("/prompts/favorites", { method: "POST", body: JSON.stringify({ prompt }) }),
  deleteFavorite: (id: string) =>
    req<{ deleted: number }>(`/prompts/favorites/${id_(id)}`, { method: "DELETE" }),
  drafts: () => req<Draft[]>("/drafts"),
  getDraft: (id: string) => req<Draft>(`/drafts/${id_(id)}`),
  saveDraft: (id: string, text: string) =>
    req<Draft>(`/drafts/${id_(id)}`, { method: "PUT", body: JSON.stringify({ text }) }),
  finishDraft: (id: string) => req<Draft>(`/drafts/${id_(id)}/finish`, { method: "POST" }),
  unfinishDraft: (id: string) => req<Draft>(`/drafts/${id_(id)}/unfinish`, { method: "POST" }),
  deleteDraft: (id: string) =>
    req<{ deleted: number }>(`/drafts/${id_(id)}`, { method: "DELETE" }),
  completed: () => req<CompletedRow[]>("/completed"),
  stats: () =>
    req<{
      current_streak: number;
      longest_streak: number;
      last_activity_date: string | null;
      poems_written: number;
    }>("/stats"),
  profile: () => req<Profile>("/profile"),
  updateProfile: (p: Partial<Profile>) =>
    req<Profile>("/profile", { method: "PUT", body: JSON.stringify(p) }),
  deleteEverything: () => req<{ deleted: number }>("/data", { method: "DELETE" }),
  portfolioZip: () => send("/portfolio/zip"),
  chapbookDocx: (title: string, promptIds: string[]) =>
    send("/chapbook/docx", {
      method: "POST",
      body: JSON.stringify({ title, prompt_ids: promptIds }),
    }),
};
