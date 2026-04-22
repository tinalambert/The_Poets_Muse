# Poet's Muse — Product Requirements

## Overview
A random poetry prompt generator for a typewriter poet. When tapped, it returns a scenario written **as if a stranger is asking for a custom poem**. The poet writes a response in the app, marks it as *finished*, and can export any finished poem as a PNG, a single-card PDF, or compile multiple finished poems into a multi-page chapbook PDF.

## Core Flow
1. **Muse tab** — tap *Give Me A Prompt* → persona + scenario on a paper card. Streak chip + settings gear in the top row. Category chips include **All · Romantic · Grief · Hope · Spiritual · Whimsical · Milestones · Oddly Specific**.
2. Prompt card actions: **Write**, **Save** (favorite), **Copy**, **Remove** (history only).
3. **History** / **Favorites** tabs — Write on any card opens the draft editor (shows "CONTINUE" when a draft exists).
4. **Draft screen** (`/draft/[id]`) — context box, monospace textarea, live word count, auto-save (800ms), SAVE, Copy, Export icons, **MARK AS FINISHED** button (toggles to "FINISHED · TAP TO UNFINISH").
5. **Completed tab** — portfolio of finished poems with their original request, newest-finished first. Header has the **CHAPBOOK** button.
6. **Favorites tab** — saved prompts (Write/Copy/Remove).
7. **Export screen** (`/export/[id]`) — Instagram-ready preview (Portrait 4:5 or Square 1:1) with optional watermark, Share/Download (PNG), Save to Photos (native), **PDF** (A6 postcard).
8. **Chapbook** (`/chapbook`, opened from Completed header) — multi-select up to 20 finished poems (pre-selected), custom title → **DOWNLOAD CHAPBOOK PDF** (A5 cover + one page per poem).
9. **Settings** — Poet Signature (handle + commission URL + watermark toggle), Daily notification toggle.

## Generation — Hybrid
- ~50% curated (55 scenarios across 7 categories) / ~50% Claude Sonnet 4.5 via Emergent LLM key.
- AI returns `{persona, scenario}`; fallback to curated on parse/network failure.

## Finished Poems
- Draft model carries `finished: bool`, `finished_at: ISO string`, and `prompt_snapshot` (denormalized copy of the original prompt so finished records stay self-contained if history is cleared).
- Finish requires non-empty text (400 otherwise).
- `PUT /drafts/{id}` preserves the `finished` flag across text edits.
- Chapbook compiles strictly from `/api/completed`.

## Streak Logic
- `POST /prompts/generate` bumps activity. First empty → non-empty draft transition increments `poems_written`. Gap resets current_streak to 1; longest_streak tracks max.

## API (FastAPI, `/api` prefix)
- Prompts: `POST /prompts/generate`, `GET/DELETE /prompts/history[/:id]`, `POST/GET/DELETE /prompts/favorites[/:id]`, `GET /prompts/categories`
- Stats: `GET /stats`
- Drafts: `GET /drafts`, `GET/PUT/DELETE /drafts/{prompt_id}`, `POST /drafts/{prompt_id}/finish`, `POST /drafts/{prompt_id}/unfinish`
- Completed: `GET /completed` → `[{draft, prompt}]`, newest finished_at first
- Profile: `GET/PUT /profile`

## MongoDB Collections
- `history`, `favorites` (keyed by `id` uuid4)
- `drafts` (keyed by `prompt_id`; carries `finished`, `finished_at`, `prompt_snapshot`)
- `stats` (`_id="global"`)
- `profile` (`_id="me"`)
- `_id` excluded from all JSON responses.

## Visual
- Vintage typewriter palette: cream `#F4F1EA`, charcoal `#2D2B2A`, red `#BA3228`. Category stamp colors: Romantic red, Grief grey, Hope amber `#C9A227`, Spiritual teal `#3A5A6B`, Whimsical ochre, Milestone olive, Oddly Specific plum.

## Mocked / External
- **Claude Sonnet 4.5** via `emergentintegrations` + `EMERGENT_LLM_KEY`.
- **expo-notifications** (native-only daily notifications; web falls back gracefully).
- **react-native-view-shot** (PNG export).
- **expo-print** (PDF export, single card A6 + chapbook A5).
- **expo-sharing / expo-media-library** (native share + photo library).

## Tech Stack
- Frontend: Expo SDK 54, Expo Router (tabs + stack), React Native, `@expo/vector-icons`, `expo-clipboard`, `expo-haptics`, `expo-notifications`, `@react-native-async-storage/async-storage`, `react-native-view-shot`, `expo-sharing`, `expo-media-library`, `expo-print`.
- Backend: FastAPI, Motor (MongoDB), Pydantic v2, `emergentintegrations` (LLM only).

## Key Test IDs
`generate-prompt-button`, `category-chip-<key>`, `poetry-prompt-card`, `generated-save-btn`, `generated-share-btn`, `generated-write-btn`, `streak-chip`, `open-settings-btn`, `history-<id>-write-btn`, `fav-<id>-write-btn`, `open-chapbook-btn` (now on Completed tab header), `clear-history-btn`, `draft-textarea`, `draft-save-btn`, `draft-copy-btn`, `draft-export-btn`, `draft-finish-btn`, `draft-context`, `completed-row-<id>`, `completed-empty`, `export-preview`, `format-portrait`, `format-square`, `export-share-btn`, `export-save-btn`, `export-pdf-btn`, `export-watermark`, `profile-handle-input`, `profile-url-input`, `profile-watermark-switch`, `profile-save-btn`, `notif-enabled-switch`, `hour-N`, `minute-N`, `chapbook-title-input`, `chapbook-row-<id>`, `chapbook-pdf-btn`, `chapbook-empty`, `chapbook-back-btn`.
