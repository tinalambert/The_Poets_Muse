# Poet's Muse — Product Requirements

## Overview
A random poetry prompt generator for a typewriter poet. When tapped, it returns a scenario written **as if a stranger is asking for a custom poem**, in response to the prompt: *"What can I write for you about?"*

## Core Flow
1. **Muse tab** — tap *Give Me A Prompt* to receive a persona + scenario on a paper card. Streak chip + settings gear in the top row.
2. Filter by category (All / Romantic / Memorial / Whimsical / Milestones / Oddly Specific).
3. On any prompt card: **Write** (opens drafting screen), **Save** (favorite), **Copy** (clipboard), **Remove** (history only).
4. **History tab** — newest prompts first; cards show WRITE or CONTINUE depending on whether a draft exists; supports Save, Copy, Remove, Clear All.
5. **Favorites tab** — saved keepsakes; each card supports Write, Copy, Remove.
6. **Draft screen (`/draft/[id]`)** — context box with persona + request, monospace textarea, live word count, auto-save (debounced 800ms), manual SAVE, Copy, Export icons.
7. **Export screen (`/export/[id]`)** — Instagram-ready preview card (Portrait 4:5 = 1080×1350 or Square 1:1 = 1080×1080). Renders the original request + the poet's poem with vintage-typewriter styling, category stamp, perforation divider, and signature footer. Actions: Share (native) / Download (web) / Save to Photos (native). Uses `react-native-view-shot` to rasterize the view at 1080px.
8. **Settings (`/settings`)** — daily notification toggle, hour grid 00–23, minute chips 00/15/30/45. Schedules a repeating local notification via `expo-notifications` (native only; web shows friendly warning).

## Generation — Hybrid
- ~50% curated (41 hand-crafted scenarios across 5 categories) / ~50% Claude Sonnet 4.5 via Emergent LLM key.
- AI returns `{persona, scenario}`. Fallback to curated on parse/network failure.

## Streak Logic
- Any `POST /prompts/generate` bumps streak.
- First time a draft transitions from empty → non-empty, `poems_written` increments; further edits only touch activity.
- Gap resets current_streak to 1. `longest_streak` tracks the max observed.

## API (FastAPI, `/api` prefix)
- `POST /prompts/generate` `{category?}` → `Prompt`
- `GET /prompts/history` • `DELETE /prompts/history/{id}` • `DELETE /prompts/history`
- `POST /prompts/favorites` `{prompt}` → `Prompt` (idempotent) • `GET /prompts/favorites` • `DELETE /prompts/favorites/{id}`
- `GET /prompts/categories`
- `GET /stats` → `{current_streak, longest_streak, last_activity_date, poems_written}`
- `GET /drafts` • `GET /drafts/{prompt_id}` • `PUT /drafts/{prompt_id}` `{text}` • `DELETE /drafts/{prompt_id}`

## Models
- **Prompt**: `{id, persona, scenario, category, source, created_at}`
- **Draft**: `{prompt_id, text, updated_at, word_count}`
- **Stats**: `{current_streak, longest_streak, last_activity_date, poems_written}`

## MongoDB Collections
- `history`, `favorites` (keyed by `id` uuid4)
- `drafts` (keyed by `prompt_id`)
- `stats` (single doc `_id="global"`)
- `_id` excluded from all JSON responses.

## Visual
- Vintage typewriter palette: cream `#F4F1EA`, charcoal `#2D2B2A`, red `#BA3228`. Monospace body + serif display. Paper cards, rotated category stamps, perforation dashed lines, raised-key hero button.

## Permissions (app.json)
- iOS: `NSPhotoLibraryAddUsageDescription` — "Save your typewriter poem cards".
- Android: `WRITE_EXTERNAL_STORAGE`.

## Mocked / External
- **Claude Sonnet 4.5** via `emergentintegrations` + `EMERGENT_LLM_KEY`.
- **expo-notifications** for local daily notifications (native only — web falls back to disabled with informational message).
- **react-native-view-shot** for image rasterization (native + web).
- **expo-sharing / expo-media-library** for native share & photo-library save.

## Tech Stack
- Frontend: Expo SDK 54, Expo Router (tabs + stack), React Native, `@expo/vector-icons`, `expo-clipboard`, `expo-haptics`, `expo-notifications`, `@react-native-async-storage/async-storage`, `react-native-view-shot`, `expo-sharing`, `expo-media-library`.
- Backend: FastAPI, Motor (MongoDB), Pydantic v2, `emergentintegrations`.

## Key Test IDs
`generate-prompt-button`, `poetry-prompt-card`, `category-chip-<key>`, `generated-save-btn`, `generated-share-btn`, `generated-write-btn`, `history-<id>-write-btn`, `fav-<id>-write-btn`, `clear-history-btn`, `streak-chip`, `open-settings-btn`, `draft-textarea`, `draft-save-btn`, `draft-copy-btn`, `draft-back-btn`, `draft-context`, `draft-export-btn`, `export-back-btn`, `export-preview`, `format-portrait`, `format-square`, `export-share-btn`, `export-save-btn`, `notif-enabled-switch`, `hour-N`, `minute-N`.
