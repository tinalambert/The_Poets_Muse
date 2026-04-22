# Poet's Muse — Product Requirements

## Overview
A random poetry prompt generator for a typewriter poet. When tapped, it returns a scenario written **as if a stranger is asking for a custom poem**. The poet can save, draft a response, and export as an Instagram-ready image or a printable PDF (single card or a multi-page chapbook).

## Core Flow
1. **Muse tab** — tap *Give Me A Prompt* → persona + scenario on a paper card. Streak chip + settings gear in the top row.
2. Filter by category (All / Romantic / Memorial / Whimsical / Milestones / Oddly Specific).
3. Prompt card actions: **Write**, **Save** (favorite), **Copy**, **Remove** (history only).
4. **History** / **Favorites** tabs — Write on any card opens the draft editor.
5. **Draft screen** (`/draft/[id]`) — context box, monospace textarea, live word count, auto-save, Copy, Export icons.
6. **Export screen** (`/export/[id]`) — Instagram-ready preview (Portrait 4:5 or Square 1:1) with optional watermark, **Share/Download** (PNG) and **Save to Photos** (native) and **PDF** download.
7. **Chapbook** (`/chapbook`, opened from the Favorites header) — multi-select favorites (pre-ticks written ones), custom title → **DOWNLOAD CHAPBOOK PDF** (A5 cover page + one page per poem).
8. **Settings** — Poet Signature (handle + commission URL + watermark toggle), Daily notification toggle (hour grid + minute chips).

## Generation — Hybrid
- ~50% curated (41 scenarios across 5 categories) / ~50% Claude Sonnet 4.5 via Emergent LLM key.
- AI returns `{persona, scenario}`; fallback to curated on parse/network failure.

## Streak Logic
- `POST /prompts/generate` bumps activity.
- First empty → non-empty draft transition increments `poems_written`.
- Gap resets current_streak to 1; longest_streak tracks max.

## Watermark & Poet Signature
- `GET/PUT /api/profile` stores `handle` (strip @, 40 chars) + `commission_url` (120 chars) + `watermark_enabled`.
- When enabled and handle/url set, exports (Instagram card, single PDF, chapbook cover) show "commissioned by @handle · url".

## PDF Rendering
- `expo-print` renders `singleCardHtml()` / `chapbookHtml()` (`/app/frontend/src/cardHtml.ts`) → PDF → share (native) / download (web).
- Single card: A6 portrait. Chapbook: A5 portrait, one cover page + one poem per page.

## API (FastAPI, `/api` prefix)
- Prompts: `POST /prompts/generate`, `GET/DELETE /prompts/history[/:id]`, `POST/GET/DELETE /prompts/favorites[/:id]`, `GET /prompts/categories`
- Stats: `GET /stats`
- Drafts: `GET /drafts`, `GET/PUT/DELETE /drafts/{prompt_id}`
- Profile: `GET/PUT /profile`

## MongoDB Collections
- `history`, `favorites` (keyed by `id` uuid4)
- `drafts` (keyed by `prompt_id`)
- `stats` (`_id="global"`)
- `profile` (`_id="me"`)
- `_id` excluded from all JSON responses.

## Visual
- Vintage typewriter: cream `#F4F1EA`, charcoal `#2D2B2A`, red `#BA3228`, monospace body + serif display, rotated category stamps, perforation dashed lines, raised-key hero button.

## Permissions (app.json)
- iOS: `NSPhotoLibraryAddUsageDescription` — "Save your typewriter poem cards".
- Android: `WRITE_EXTERNAL_STORAGE`.

## Mocked / External
- **Claude Sonnet 4.5** via `emergentintegrations` + `EMERGENT_LLM_KEY`.
- **expo-notifications** (native-only daily notifications; web falls back gracefully).
- **react-native-view-shot** (PNG export).
- **expo-print** (PDF export).
- **expo-sharing / expo-media-library** (native share + photo library).

## Tech Stack
- Frontend: Expo SDK 54, Expo Router (tabs + stack), React Native, `@expo/vector-icons`, `expo-clipboard`, `expo-haptics`, `expo-notifications`, `@react-native-async-storage/async-storage`, `react-native-view-shot`, `expo-sharing`, `expo-media-library`, `expo-print`.
- Backend: FastAPI, Motor (MongoDB), Pydantic v2, `emergentintegrations` (LLM only).

## Key Test IDs
`generate-prompt-button`, `category-chip-<key>`, `poetry-prompt-card`, `generated-save-btn`, `generated-share-btn`, `generated-write-btn`, `streak-chip`, `open-settings-btn`, `history-<id>-write-btn`, `fav-<id>-write-btn`, `open-chapbook-btn`, `clear-history-btn`, `draft-textarea`, `draft-save-btn`, `draft-copy-btn`, `draft-export-btn`, `draft-context`, `export-preview`, `format-portrait`, `format-square`, `export-share-btn`, `export-save-btn`, `export-pdf-btn`, `export-watermark`, `profile-handle-input`, `profile-url-input`, `profile-watermark-switch`, `profile-save-btn`, `notif-enabled-switch`, `hour-N`, `minute-N`, `chapbook-title-input`, `chapbook-row-<id>`, `chapbook-pdf-btn`, `chapbook-empty`, `chapbook-back-btn`.
