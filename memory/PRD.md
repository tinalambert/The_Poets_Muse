# Poet's Muse — Product Requirements

## Overview
A random poetry prompt generator for a typewriter poet. When tapped, it returns a scenario written **as if a stranger is asking for a custom poem**. The poet writes a response, marks it finished, and can export as a PNG, a single-card PDF, a multi-page chapbook (PDF **or** Word .docx), or their whole portfolio as a .zip.

## Core Flow
1. **Muse tab** — *Give Me A Prompt* + mood chips (All / Romantic / Grief / Hope / Spiritual / Whimsical / Milestones / Oddly Specific). Streak chip + settings gear in top row.
2. **Draft screen** (`/draft/[id]`) — context box, monospace textarea, auto-save, SAVE, Copy, Export, **MARK AS FINISHED** (plays a quiet 900ms animated red FINISHED stamp overlay on tap).
3. **History / Favorites** — Write on any card opens the draft.
4. **Completed tab** — portfolio of finished poems, newest first.
   - **Horizontal mood filter chips** (with per-mood counts).
   - Header actions: **ZIP** (download portfolio) + **CHAPBOOK**.
5. **Chapbook** (`/chapbook`) — multi-select up to 20 finished poems, custom title → **DOWNLOAD CHAPBOOK PDF** (A5) or **DOWNLOAD AS WORD (.DOCX)**.
6. **Export** (`/export/[id]`) — Instagram PNG (4:5 or 1:1), Share/Save/PDF.
7. **Settings** — Poet Signature (handle + commission URL + watermark toggle), Daily notification toggle.

## Export Formats
| Output | Route | Library | Notes |
|---|---|---|---|
| Instagram PNG | Export screen | react-native-view-shot (html2canvas on web) | 1080×1350 or 1080×1080; taller for long poems |
| Single-card PDF | Export screen | expo-print | A6 postcard |
| Chapbook PDF | Chapbook screen | expo-print | A5, cover + one poem/page |
| Chapbook DOCX | Chapbook screen | python-docx (backend) | Word/Pages/Google Docs compatible |
| Portfolio ZIP | Completed tab | Python `zipfile` | README + one `.txt` per finished poem |

## API (FastAPI, `/api` prefix)
Every route except `/`, `/health`, `/devices` and `/prompts/categories` needs an `X-Device-Key` header, and only sees that key's data. `X-Timezone` sets the streak's local date.
- Devices: `POST /devices` → `{device_key}`; `DELETE /data` deletes everything for the key
- Health: `GET /health` (503 when the database is down)
- Prompts: `POST /prompts/generate`, `GET/DELETE /prompts/history[/:id]`, `POST/GET/DELETE /prompts/favorites[/:id]`, `GET /prompts/categories`
- Stats: `GET /stats`
- Drafts: `GET /drafts`, `GET/PUT/DELETE /drafts/{prompt_id}`, `POST /drafts/{prompt_id}/finish`, `POST /drafts/{prompt_id}/unfinish`
- Completed: `GET /completed` → `[{draft, prompt}]`
- Profile: `GET/PUT /profile`
- **Chapbook DOCX**: `POST /chapbook/docx` `{title, prompt_ids[]}` → streaming .docx
- **Portfolio ZIP**: `GET /portfolio/zip` → streaming zip

## MongoDB Collections
`history`, `favorites` (uuid4 `id`); `drafts` (keyed by `prompt_id`, carries `finished` + `finished_at` + `prompt_snapshot`); `stats` and `profile` (`_id` = owner). `history`, `favorites` and `drafts` carry `owner`, the SHA-256 of the device key. `_id` and `owner` are never in responses.

## Categories (7 + All)
Romantic, Grief, Hope, Spiritual, Whimsical, Milestones, Oddly Specific. ~55 curated scenarios + Claude Sonnet 4.5 hybrid (50/50).

## Finished Stamp Animation
On `draft-finish-btn` tap, `finished-stamp` overlay:
- 120ms fade-in to opacity 1
- spring scale 1.4 → 1.0
- rotate -18° → -8°
- 600ms hold
- 250ms fade-out
Unfinishing does NOT replay.

## Mocked / External
- **Claude Sonnet 5.6** via Anthropic's `anthropic` package (`ANTHROPIC_API_KEY`, optional).
- `expo-notifications` (native-only daily prompts).
- `react-native-view-shot` (PNG).
- `expo-print` (PDF).
- `python-docx` (backend DOCX).
- `zipfile` (backend ZIP).
- `expo-sharing` / `expo-media-library` / `expo-file-system` (native share + save).

## Tech Stack
Expo SDK 54 + Expo Router. FastAPI + Motor + Pydantic v2. python-docx + zipfile (stdlib).

## Key Test IDs
`generate-prompt-button`, `category-chip-<key>`, `poetry-prompt-card`, `generated-save-btn`, `generated-share-btn`, `generated-write-btn`, `streak-chip`, `open-settings-btn`, `history-<id>-write-btn`, `fav-<id>-write-btn`, `open-chapbook-btn`, `export-portfolio-btn`, `clear-history-btn`, `draft-textarea`, `draft-save-btn`, `draft-copy-btn`, `draft-export-btn`, `draft-finish-btn`, `finished-stamp`, `draft-context`, `completed-filter-<key>`, `completed-row-<id>`, `completed-empty`, `export-preview`, `format-portrait`, `format-square`, `export-share-btn`, `export-save-btn`, `export-pdf-btn`, `export-watermark`, `profile-handle-input`, `profile-url-input`, `profile-watermark-switch`, `profile-save-btn`, `notif-enabled-switch`, `hour-N`, `minute-N`, `chapbook-title-input`, `chapbook-row-<id>`, `chapbook-pdf-btn`, `chapbook-docx-btn`, `chapbook-empty`, `chapbook-back-btn`.
