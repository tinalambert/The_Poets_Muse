import { Platform } from "react-native";

export type Category = "romantic" | "grief" | "whimsical" | "milestone" | "oddly_specific";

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
  grief: "Memorial",
  whimsical: "Whimsical",
  milestone: "Milestones",
  oddly_specific: "Oddly Specific",
};

export const CATEGORIES: (Category | "all")[] = [
  "all",
  "romantic",
  "grief",
  "whimsical",
  "milestone",
  "oddly_specific",
];

const BASE =
  process.env.EXPO_PUBLIC_BACKEND_URL ||
  (Platform.OS === "web" ? "" : "http://localhost:8001");

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return res.json();
}

export const api = {
  generate: (category: string | null) =>
    req<Prompt>("/prompts/generate", {
      method: "POST",
      body: JSON.stringify({ category: category ?? "all" }),
    }),
  history: () => req<Prompt[]>("/prompts/history"),
  deleteHistory: (id: string) =>
    req<{ deleted: number }>(`/prompts/history/${id}`, { method: "DELETE" }),
  clearHistory: () =>
    req<{ deleted: number }>("/prompts/history", { method: "DELETE" }),
  favorites: () => req<Prompt[]>("/prompts/favorites"),
  saveFavorite: (prompt: Prompt) =>
    req<Prompt>("/prompts/favorites", {
      method: "POST",
      body: JSON.stringify({ prompt }),
    }),
  deleteFavorite: (id: string) =>
    req<{ deleted: number }>(`/prompts/favorites/${id}`, { method: "DELETE" }),
  getDraft: (promptId: string) =>
    req<{ prompt_id: string; text: string; word_count: number; updated_at?: string }>(
      `/drafts/${promptId}`
    ),
  saveDraft: (promptId: string, text: string) =>
    req<{ prompt_id: string; text: string; word_count: number; updated_at?: string }>(
      `/drafts/${promptId}`,
      { method: "PUT", body: JSON.stringify({ text }) }
    ),
  deleteDraft: (promptId: string) =>
    req<{ deleted: number }>(`/drafts/${promptId}`, { method: "DELETE" }),
  stats: () =>
    req<{
      current_streak: number;
      longest_streak: number;
      last_activity_date: string | null;
      poems_written: number;
    }>("/stats"),
  profile: () =>
    req<{ handle: string; commission_url: string; watermark_enabled: boolean }>(
      "/profile"
    ),
  updateProfile: (p: {
    handle?: string;
    commission_url?: string;
    watermark_enabled?: boolean;
  }) =>
    req<{ handle: string; commission_url: string; watermark_enabled: boolean }>(
      "/profile",
      { method: "PUT", body: JSON.stringify(p) }
    ),
  products: () =>
    req<{
      products: { id: string; label: string; amount: number; currency: string }[];
    }>("/products"),
  checkout: (body: {
    product_id: string;
    origin_url: string;
    prompt_ids?: string[];
    note?: string;
  }) =>
    req<{
      url: string;
      session_id: string;
      amount: number;
      currency: string;
      product: { id: string; label: string; amount: number; currency: string };
    }>("/orders/checkout", { method: "POST", body: JSON.stringify(body) }),
  orderStatus: (sessionId: string) =>
    req<{
      status: string;
      payment_status: string;
      amount_total: number;
      currency: string;
      metadata: Record<string, string>;
    }>(`/orders/status/${sessionId}`),
};
