# Poet's Muse — Product Requirements

## Overview
A random poetry prompt generator for a typewriter poet. When tapped, it returns a scenario written **as if a stranger is asking for a custom poem**. The poet can save, draft a response, export to Instagram/PDF, and even sell printed postcards or a compiled chapbook via Stripe.

## Core Flow
1. **Muse tab** — tap *Give Me A Prompt* → persona + scenario on a paper card. Streak chip + settings gear in the top row.
2. Filter by category (All / Romantic / Memorial / Whimsical / Milestones / Oddly Specific).
3. Prompt card actions: **Write**, **Save** (favorite), **Copy**, **Remove** (history only).
4. **History** / **Favorites** tabs — Write on any card opens the draft editor.
5. **Draft screen** (`/draft/[id]`) — context box, monospace textarea, live word count, auto-save, Copy, Export icons.
6. **Export screen** (`/export/[id]`) — Instagram-ready preview (Portrait 4:5 or Square 1:1) with optional watermark, Share/Download, Save to Photos (native), **PDF**, and **ORDER POSTCARD $12**.
7. **Chapbook** (`/chapbook`, opened from the Favorites header) — multi-select favorites (pre-ticks written ones), custom title, **GENERATE PDF** or **ORDER CHAPBOOK $38**.
8. **Order success** (`/order-success?session_id=...`) — polls Stripe status every 2s (max 5), shows paid / pending / expired / error cards.
9. **Settings** — Poet Signature (handle + commission URL + watermark toggle), Daily notification toggle (hour grid + minute chips).

## Generation — Hybrid
- ~50% curated (41 scenarios across 5 categories) / ~50% Claude Sonnet 4.5 via Emergent LLM key.
- AI returns `{persona, scenario}`; fallback to curated on parse/network failure.

## Streak Logic
- `POST /prompts/generate` bumps activity.
- First empty → non-empty draft transition increments `poems_written`.
- Gap resets current_streak to 1; longest_streak tracks max.

## Stripe Print-on-Demand
- Fixed catalog on backend: `postcard $12` + `chapbook $38` (never trust client amounts).
- `POST /api/orders/checkout` creates a Stripe Checkout session + seeds `payment_transactions` (`status=initiated`) + `orders` (`status=pending`).
- `/order-success` polls `GET /api/orders/status/{session_id}` which updates tx → triggers `fulfill_order_mock` exactly once on transition to paid.
- `POST /api/webhook/stripe` is also wired to the same fulfillment hook.
- **MOCKED** fulfillment `_fulfill_order_mock` in `server.py` — clearly labeled. Wire Lob (postcards) or Lulu xPress (chapbooks) by replacing that one function.

## Watermark & Poet Signature
- `GET/PUT /api/profile` stores `handle` (strip @, 40 chars) + `commission_url` (120 chars) + `watermark_enabled`.
- When enabled and handle/url set, exports (instagram card + PDF + chapbook cover) show "commissioned by @handle · url".

## PDF Rendering
- `expo-print` renders `singleCardHtml()` / `chapbookHtml()` (`/app/frontend/src/cardHtml.ts`) → PDF → share (native) / download (web).
- Single card: A6 portrait. Chapbook: A5 portrait, one cover page + one poem per page.

## API (FastAPI, `/api` prefix)
- Prompts: `POST /prompts/generate`, `GET/DELETE /prompts/history[/:id]`, `POST/GET/DELETE /prompts/favorites[/:id]`, `GET /prompts/categories`
- Stats: `GET /stats`
- Drafts: `GET /drafts`, `GET/PUT/DELETE /drafts/{prompt_id}`
- Profile: `GET/PUT /profile`
- Products: `GET /products`
- Orders: `POST /orders/checkout`, `GET /orders/status/{session_id}` (resilient — returns 200 with error payload on lookup failure), `GET /orders`
- Webhook: `POST /webhook/stripe`

## MongoDB Collections
- `history`, `favorites` (keyed by `id` uuid4)
- `drafts` (keyed by `prompt_id`)
- `stats` (`_id="global"`)
- `profile` (`_id="me"`)
- `orders` (keyed by `id`)
- `payment_transactions` (keyed by `session_id`)
- `_id` excluded from all JSON responses.

## Mocked / External
- **Claude Sonnet 4.5** via `emergentintegrations` + `EMERGENT_LLM_KEY`.
- **Stripe Checkout** (TEST mode) via `emergentintegrations.payments.stripe.checkout`.
- **expo-notifications** (native-only daily notifications; web falls back gracefully).
- **react-native-view-shot** (PNG export).
- **expo-print** (PDF export).
- **expo-sharing / expo-media-library** (native share + photo library).
- **Print fulfillment is MOCKED** — clearly labeled in backend `_fulfill_order_mock()`, on `/order-success`, and in checkout button subtext. To go live, replace the mock body with a Lob or Lulu xPress call.

## Key Test IDs
`generate-prompt-button`, `category-chip-<key>`, `poetry-prompt-card`, `generated-save-btn`, `generated-share-btn`, `generated-write-btn`, `streak-chip`, `open-settings-btn`, `history-<id>-write-btn`, `fav-<id>-write-btn`, `open-chapbook-btn`, `clear-history-btn`, `draft-textarea`, `draft-save-btn`, `draft-copy-btn`, `draft-export-btn`, `draft-context`, `export-preview`, `format-portrait`, `format-square`, `export-share-btn`, `export-save-btn`, `export-pdf-btn`, `export-order-btn`, `export-watermark`, `profile-handle-input`, `profile-url-input`, `profile-watermark-switch`, `profile-save-btn`, `notif-enabled-switch`, `hour-N`, `minute-N`, `chapbook-title-input`, `chapbook-row-<id>`, `chapbook-pdf-btn`, `chapbook-order-btn`, `chapbook-empty`, `chapbook-back-btn`, `order-status-checking`, `order-status-paid`, `order-status-pending`, `order-status-expired`, `order-status-error`, `order-home-btn`.
