# Claude Code Review: The Poet's Muse

Reviewed 2026-12-26, at commit `c53b59b` plus the uncommitted change to `backend/server.py`.
Cross-checked against [code_review.md](code_review.md).

## Status after fixes (2026-12-26)

The recommended changes have been made and tested; the checklist below shows what is left. The findings describe the code **before** the fixes.

| Check | Before | After |
|---|---|---|
| Backend tests | 57 pass, 8 fail, 2 skipped | 108 pass |
| Poem-saving and notification tests | None | 8 pass |
| Browser scenarios | Several failures | 30 pass |
| Type-check and lint | Fail | Pass |
| Native project generation | Fails | Passes on iOS and Android |

How the main decisions were made:

- **C3:** each device gets a random private key instead of an account. People can copy it, or restore poems with it, in Settings.
- **H6:** PNG cards grow taller than 4:5 or 1:1 when a poem needs the room, and the screen says so.
- **M8:** "written" is the number of drafts that contain text, so it goes down when one is deleted.
- **Existing poems** have no owner, so they are hidden until claimed. See `backend/scripts/claim_legacy_data.py`.

## Verdict

**Not ready to release.** The core loop works: generate, write, autosave, finish, list. But three problems should stop a launch:

1. **Poems can be erased.** Opening a poem on a bad connection and pressing Back overwrites it with nothing.
2. **There are no users.** Everyone who connects shares, and can read, edit and delete, the same poems.
3. **Several headline features do not work**: daily notifications, ZIP and Word export on phones, PNG and PDF export on web, and native builds.

The existing review is largely right. Of its 20 findings, 18 hold up and 2 need correcting. It missed 15 of the Critical, High and Medium issues below, including the poem-erasing bug.

## How this was tested

Tests ran on scratch copies, with separate backends and throwaway databases. The running server, the `poets_muse` data and the remote preview site were not touched. No application code was changed.

| Check | Result |
|---|---|
| Backend tests (6 files, local) | 57 passed, 8 failed, 2 skipped |
| TypeScript (`tsc --noEmit`) | **Fails**, 3 errors |
| Lint | **Fails** on apostrophes in text (first reported here as passing; that was wrong) |
| Native project generation (`expo prebuild`) | **Fails** on iOS and Android |
| Production web build and iOS JavaScript bundle | Both build |
| Expo package check | 5 packages behind |
| `pip install -r requirements.txt` | **Fails** |
| Browser run of the web build | Core loop, ZIP and Word work; PNG, PDF and Clear All fail |

The 8 test failures are stale tests, not regressions: 6 expect removed Stripe endpoints, 1 allows only five of the seven moods, and 1 needs live AI.

**Not tested:** real iOS or Android devices, and live AI generation (no key or package available). Findings about phone behaviour come from the source of the installed library versions and are marked "from source".

## Critical

### C1. Opening a poem on a bad connection can erase it (new)

`frontend/app/draft/[id].tsx:59-69, 88-91, 132-135`

If the draft fails to load, the error is swallowed and an empty editor appears. Back always saves whatever is in the editor, so it saves a blank over the poem. Export and Save do the same. There is no undo or backup.

- Load returned an error, then Back: "My finished masterpiece" was stored as `""`.
- Back pressed before a slow load finished: "Another poem" was stored as `""`.

**Fix:** save only after a successful load and only if the text changed. Show a retry screen when loading fails.

### C2. Failed saves are silent (new)

`frontend/app/draft/[id].tsx:71-80`

`persistNow` ignores errors. With saving blocked, pressing Back left the editor, showed no message, and the new text was lost. "Mark as finished" can also finish an older version after a failed save.

**Fix:** stay on the page and show the error. Keep a local copy in AsyncStorage until the server confirms.

### C3. All users share one set of data (existing #2)

`backend/server.py`, every route

There is no login, device ID or owner field. A separate client could read every draft. Anyone who can reach the API can also call `DELETE /api/prompts/history`. Any website can do this from a visitor's browser: the API accepted `https://evil.example` as an origin, with credentials allowed.

**Fix:** add a device token or accounts, filter every query by owner, and restrict CORS to known origins.

### C4. The privacy policy and support page make false claims (existing #8, extended)

`frontend/app/privacy.tsx`, `frontend/app/support.tsx`

| Claim | Reality |
|---|---|
| Poems are stored "under an anonymous device key" | No such key exists |
| Reinstalling restores *your* poems | It shows everyone's |
| Drafts are cached only on the device | Drafts are stored on the server |
| "Deleting a draft deletes its text" | The app has no delete-draft button; `api.deleteDraft` is never called |
| Clearing History deletes prompt history | Finished poems keep a copy of the prompt |
| "The app never reads your library" | It requests photo read access; Android also requests audio and video |

These are risky for App Store review and for users' trust.

**Fix:** resolve C3 first, then make the text match. Use `MediaLibrary.requestPermissionsAsync(true)` for add-only access.

## High

### H1. Native builds fail: missing splash image (existing #9, more serious than stated)

`frontend/app.json:39`

`splash-icon.png` does not exist. The existing review says builds "may fail"; they do, on both platforms, with `ENOENT`. With a stand-in image, Android generation succeeded.

### H2. Daily notifications fire once, immediately (new)

`frontend/src/notifications.ts:71-76`

The trigger has no `type`. I ran it through the installed library's own parser: on iOS it becomes `null`, which means "deliver now". On Android it becomes a channel-only trigger, also immediate. Neither repeats.

**Fix:** use `type: SchedulableTriggerInputTypes.DAILY`, remove `repeats`, and create the `daily-muse` Android channel first. With `type: "daily"`, the parser returned a correct daily schedule.

### H3. ZIP and Word export fail on phones (new, from source)

`frontend/app/(tabs)/completed.tsx:111-116`, `frontend/app/chapbook.tsx:169-192`

The code uses the old `expo-file-system` functions. In the installed version these always throw. The Word export's fallback uses them too. This is also the cause of one TypeScript error, so do not just silence that error.

**Fix:** import from `expo-file-system/legacy`, or move to the new `File` API. For Word, drop the `uploadAsync` attempt, which passes a file path where options belong.

### H4. PNG and PDF export fail on web (new)

`frontend/app/export/[id].tsx:64-74, 146`, `frontend/app/chapbook.tsx:120`

- **PNG:** nothing downloads. Hidden error: `findNodeHandle is not supported on web`.
- **PDF:** `expo-print` on web opens the browser's print dialog for the *current page*, not the poem, and returns nothing. The code then crashes reading `uri`.

**Fix:** on web, call `html2canvas` directly for PNG, and print the generated HTML in its own window or iframe for PDF.

### H5. Pop-up messages do nothing on web (new)

31 call sites across `frontend/app`

`Alert.alert` is an empty function in `react-native-web`. On web, **Clear All does nothing** (1 item before, 1 after), "Copied" never shows, and every error is invisible. That is why H4 looks like a dead button.

**Fix:** add one small dialog helper that works on web, and use it everywhere.

### H6. Long poems are cut off in the PNG card (new)

`frontend/app/export/[id].tsx:272-277`

The card has a fixed height. In a 30-line test poem only about 9 lines were visible, and the signature and watermark were pushed off too. The user gets no warning. The single-card PDF also uses a fixed page height, so check it as well.

**Fix:** shrink the text, let the card grow, or split into several cards.

### H7. The AI fallback returns an error instead of a curated prompt (new, in the uncommitted change)

`backend/server.py:176-177`

If the AI key is set but the package is missing, the new `RuntimeError` is raised outside the `try` that handles fallback. In 40 requests, **16 returned HTTP 500**.

**Fix:** include the package check in `use_ai`, or move it inside the `try`. Add a timeout as well: the support page promises a fallback if the AI is slow, but none is set.

### H8. The backend cannot be installed from its requirements (new)

`backend/requirements.txt`

- `emergentintegrations` is not on PyPI (404) and no other package source is documented.
- `anyio==4.13.0` cannot be installed on the project's Python 3.9.
- Unused packages such as `stripe` remain.

**Fix:** move to a supported Python version, trim the file, and either document the Emergent package source or call the AI provider directly.

### H9. Running the tests can delete remote data (existing #3 and #17, more serious than stated)

`backend/tests/`

By default all six files target the remote preview site. `test_poets_muse.py` is hardcoded to it, and **clears all history and favorites** there. `test_iteration2.py` also wipes stats and drafts in whichever database its settings name.

**Fix:** default to a local server with a dedicated test database, and refuse to run against anything else.

### H10. Poem counts and streaks lose updates (existing #5 and #15)

`backend/server.py:336-364, 388-409`

Three rounds of 30 simultaneous new poems were counted as 1, 7 and 6. In one of three rounds, saving one draft 20 times at once created **two rows for the same poem**.

**Fix:** use `$inc` and `$max` updates, plus a unique index on `drafts.prompt_id`.

### H11. Finished poems can become blank (existing #4)

`backend/server.py:388-409`

Clearing the text of a finished poem leaves it in Completed as an empty entry. C1 can trigger this too.

### H12. Bad chapbook selections export everything (existing #7)

`backend/server.py:480`

Requesting only an unknown ID returned a document containing every finished poem. Once C3 is fixed, this must not cross users.

## Medium

| ID | Issue | Evidence | Source |
|---|---|---|---|
| M1 | Three TypeScript errors | `chapbook.tsx:172`, `export/[id].tsx:140, 256` | Existing #1 |
| M2 | Three screens bypass `api.ts` for the server address. Without `EXPO_PUBLIC_BACKEND_URL`, phone History, ZIP and Word requests have no host | `history.tsx:33`, `completed.tsx:39`, `chapbook.tsx:149` | Existing #11 |
| M3 | With the server down, History says "Nothing typed yet" | Browser test | Existing #12 |
| M4 | Special characters break Word export: a control character in a poem or title gives a 500 | API test | Corrects existing #16 |
| M5 | No size limits: a 2 MB draft is accepted, a 17 MB draft gives a 500 | API test | Existing #13 |
| M6 | Health check reports OK with the database down, while data requests give a 500 | API test | Existing #14 |
| M7 | Delivery time is lost: with notifications off, choosing 14:00 reverts to 09:00 on reload | Browser test | Existing #6, extended |
| M8 | The poem count inflates: clearing and retyping counts twice, and deleting never subtracts | API test | New |
| M9 | Opening a draft and pressing Back creates a blank record and extends the streak | API test and code | New |
| M10 | Streaks use the server's date, not the user's, so evening writing may count for the wrong day | `server.py:337` | New |
| M11 | Clearing History before finishing a poem loses its prompt permanently | API test | New |
| M12 | Local MongoDB has no password and listens on all network interfaces. Bind it to `127.0.0.1` | Docker port listing | New |
| M13 | 16,383 build-cache files (315 MB) are committed even though `.gitignore` lists them | `git ls-files` | New |

A secret scan found only a placeholder Stripe test key in `test_reports/iteration_6.json`. No real credentials were found.

## Low

- Five Expo packages are behind: `expo`, `expo-constants`, `expo-file-system`, `expo-font`, `expo-router` (existing #10).
- Web pages `/history`, `/completed`, `/support` and `/privacy` log React hydration error #418 on load (new).
- `app.json` still uses the name, slug and scheme `frontend` (new).
- Hope and Spiritual have no colour of their own in PDF cards: `cardHtml.ts:22-28` (new).
- The chapbook loads twice on open and resets the selection when you return to it: `chapbook.tsx:69-75` (new).
- With no handle set, a watermarked chapbook PDF reads "@anonymous": `chapbook.tsx:115` (new).
- Unused `handleOrder` leftovers in the chapbook and export screens (new).
- Overlapping profile saves in Settings (existing #19).
- Deprecated FastAPI shutdown hook (existing #18).
- The root README is a placeholder (existing #20).

## Cross-check with code_review.md

| # | Existing finding | Result | Here |
|---|---|---|---|
| 1 | TypeScript fails | Confirmed, same 3 errors | M1, H3 |
| 2 | No per-device isolation | Confirmed | C3 |
| 3 | Stale, contradictory tests | Confirmed. Only one file is fully hardcoded; the other five accept a URL setting but default to remote | H9 |
| 4 | Blank finished poems | Confirmed | H11 |
| 5 | Lost streak updates | Confirmed and measured | H10 |
| 6 | Notification preferences | Confirmed, but **misses the main bug**: it never schedules daily | H2, M7 |
| 7 | Chapbook selection fallback | Confirmed | H12 |
| 8 | Inaccurate privacy policy | Confirmed, with more false claims found | C4 |
| 9 | Missing splash image | Confirmed; **should be High**, since builds do fail | H1 |
| 10 | Expo versions | Confirmed, plus `expo-font` | Low |
| 11 | Inconsistent API address | Confirmed | M2 |
| 12 | Suppressed errors | Confirmed; **should be Critical** in the draft editor | C1, C2, M3 |
| 13 | CORS and limits | Confirmed | C3, M5 |
| 14 | No database check at startup | Confirmed | M6 |
| 15 | No indexes | Confirmed; duplicates reproduced | H10 |
| 16 | Unsafe export content | **Needs correcting.** User text in the HTML is escaped, filenames are safe, and profile URLs are capped at 120 characters. The real fault is control characters | M4 |
| 17 | No local test setup | Confirmed | H9 |
| 18 | Deprecated shutdown hook | **Needs correcting.** It is `@app.on_event` at line 690, not `@api_router` at line 633 | Low |
| 19 | Profile saves can race | Agreed from the code; not reproduced | Low |
| 20 | Incomplete README | Confirmed | Low |

## Checklist

### 1. High priority: stop losing or exposing poems

- [x] **C1** Block saving until the draft has loaded, and skip unchanged text
- [x] **C1** Show a retry screen when a draft fails to load
- [x] **C2** Show save errors, stay on the page, and keep a local copy
- [x] **C3** Choose device tokens or accounts, and add an owner to every record
- [x] **C3** Filter every backend query by owner
- [x] **C3** Restrict CORS to known origins
- [x] **H9** Point tests at a local test database, and block remote runs
- [x] **H10** Remove any duplicate drafts, then add a unique index on `drafts.prompt_id`
- [x] **H11** Un-finish a poem when its text is cleared, or reject the save

### 2. High priority: fix broken features

- [x] **H1** Add `splash-icon.png` or correct the path, then rerun `expo prebuild`
- [x] **H2** Use a `DAILY` trigger and create the Android channel
- [x] **H3** Replace the old file-system calls for ZIP and Word
- [x] **H4** Fix web PNG and PDF export
- [x] **H5** Replace `Alert.alert` with a helper that works on web
- [x] **H6** Stop PNG cards cutting off long poems
- [x] **H7** Fix the AI fallback **before committing `server.py`**, and add a timeout
- [x] **H8** Make `requirements.txt` install cleanly on a supported Python version
- [x] **H10** Make streak and poem counts atomic
- [x] **H12** Return 400 when no selected poem matches

### 3. High priority: before app store submission

- [x] **C4** Correct the privacy policy and support page
- [x] **C4** Add a delete-draft button and a way to delete all data
- [x] **C4** Request add-only photo access and drop unneeded Android permissions
- [x] Set the real app name, slug and scheme in `app.json`
- [ ] Test notifications, exports and photo saving on a real iPhone and Android phone
- [ ] Test live AI generation with a real key

### 4. Medium priority

- [x] **M1** Fix the TypeScript errors and add a `typecheck` script
- [x] **M2** Send every request through `api.ts`
- [x] **M3** Show error and retry states in place of misleading empty screens
- [x] **M4** Strip control characters before Word export
- [x] **M5** Limit draft and title length
- [x] **M6** Add a health check that tests the database
- [x] **M7** Keep the chosen notification time, and save it only after scheduling succeeds
- [x] **M8** Decide what "written" means and count it consistently
- [x] **M9** Do not save untouched blank drafts
- [x] **M10** Use the user's time zone for streaks
- [x] **M11** Store the prompt when the draft is first saved
- [x] **M12** Bind MongoDB to `127.0.0.1` (container recreated; data verified identical)
- [x] **M13** Untrack the cache: `git rm -r --cached frontend/.metro-cache`

### 5. Tests and upkeep

- [x] Delete `test_iteration6.py`'s Stripe tests and allow all seven moods in `test_poets_muse.py`
- [x] Mock the AI in tests
- [x] Add regression tests for C1, C2, H2, H7, H10, H11 and H12
- [x] Run type-check, lint, backend tests and `expo prebuild` in CI
- [x] Update the five Expo packages
- [x] Fix the web hydration errors
- [x] Write a real README covering setup, settings, running and testing
- [x] Clear the remaining Low items
- [x] Replace the app icon, which was Emergent's placeholder logo
- [x] Replace Emergent's AI connection with Anthropic's own package (still to be tested with a real key, above)
- [ ] Set up MongoDB Atlas and Render, then release version 1.1.0 (see Release in the README)

## Suggested order

Start with C1 and C2: they are contained in one file and protect users' writing. Next do H7, because it is in code you have not committed yet, and H1, because it blocks all device testing. Decide on C3 before the other backend work, since it changes every query.
