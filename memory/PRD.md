# Poet's Muse — Product Requirements

## Overview
A random poetry prompt generator for a typewriter poet. When tapped, it returns a scenario written **as if a stranger is asking for a custom poem**, in response to the prompt: *"What can I write for you about?"*

## Core Flow
1. User opens the **Muse** tab.
2. User optionally filters by category (All / Romantic / Memorial / Whimsical / Milestones / Oddly Specific).
3. User taps **"Give Me A Prompt"** — a new persona + scenario appears on a paper card.
4. User can **Save** (heart / favorites) or **Copy** (clipboard) the prompt.
5. **History** tab shows recent prompts (auto-stored on generate). Each item supports save / copy / remove. "Clear All" wipes all.
6. **Favorites** tab shows saved keepsakes. Each item supports copy / remove.

## Generation — Hybrid
- 50% chance: curated library (~41 hand-crafted scenarios across 5 categories).
- 50% chance: Claude Sonnet 4.5 via Emergent LLM key generates a fresh scenario.
- AI returns JSON `{persona, scenario}`. Falls back to curated on parse/network error.

## API (FastAPI, /api prefix)
- `POST /api/prompts/generate` `{category?: string}` → `Prompt` (also appends to history)
- `GET /api/prompts/history` → `Prompt[]` (up to 50, newest first)
- `DELETE /api/prompts/history/{id}` / `DELETE /api/prompts/history`
- `POST /api/prompts/favorites` `{prompt: Prompt}` → `Prompt` (idempotent)
- `GET /api/prompts/favorites` → `Prompt[]`
- `DELETE /api/prompts/favorites/{id}`
- `GET /api/prompts/categories` → category list

Prompt model: `{id, persona, scenario, category, source, created_at}`

## MongoDB Collections
- `history`, `favorites` — keyed on `id` (uuid4). `_id` excluded from responses.

## Visual
- Vintage typewriter: cream `#F4F1EA` paper, charcoal `#2D2B2A` ink, red `#BA3228` stamp accents, monospace body type + serif display.
- Paper card with rotated category stamp, perforation lines, raised-key hero button.

## Mocked / External
- **Claude Sonnet 4.5** via `emergentintegrations` using `EMERGENT_LLM_KEY`. No user-facing mocks.

## Tech
- Frontend: Expo SDK 54, Expo Router tabs, React Native, `@expo/vector-icons`, `expo-clipboard`, `expo-haptics`.
- Backend: FastAPI, Motor (MongoDB), Pydantic v2, `emergentintegrations`.
