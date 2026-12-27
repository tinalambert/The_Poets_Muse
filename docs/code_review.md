# Code Review Findings

Review scope: the complete FastAPI backend, Expo/React Native frontend, configuration, test suites, and project documentation. Validation completed with Expo lint, TypeScript type-checking, local API smoke checks, and inspection of the full route/test inventory.

## Summary

There are several release-blocking issues and multiple correctness, privacy, and maintainability concerns. The most urgent issues are the failing TypeScript build, stale tests that describe removed features, a missing asset referenced by Expo configuration, and server-wide shared state that does not actually provide the anonymous-device isolation described in the UI and privacy policy.

## Critical Findings

### 1. TypeScript type-check fails

The frontend does not pass `tsc --noEmit`.

- [chapbook.tsx](../frontend/app/chapbook.tsx:172) assumes `uploadAsync` and the fallback return both have `uri`, but the Expo SDK type is `FileSystemUploadResult | { uri: string }`.
- [export/[id].tsx](../frontend/app/export/[id].tsx:140) and [export/[id].tsx](../frontend/app/export/[id].tsx:256) pass `category as any` or another untyped value into `Record<Category | "all", string>`, triggering implicit-`any` errors.

Impact: the app cannot provide a clean type-check gate and these export branches are more likely to fail at compile or runtime.

### 2. The app has no per-device server isolation

The backend stores prompts, history, favorites, drafts, completed poems, stats, and profile in global MongoDB collections. There is no device identifier, account, session, or ownership field.

This conflicts with claims in [support.tsx](../frontend/app/support.tsx:83) and [privacy.tsx](../frontend/app/privacy.tsx:73) that poems are restored for the same or a new device under an anonymous device key.

Impact: users can read or modify one shared profile and portfolio, and privacy/deletion promises are not accurate.

### 3. Test suite is internally contradictory and stale

- [test_iteration6.py](../backend/tests/test_iteration6.py) expects products, checkout, order, Stripe, and webhook endpoints, but the server has no such routes.
- [test_iteration8.py](../backend/tests/test_iteration8.py) explicitly expects those same endpoints to be removed, which matches the current server.
- Several tests hardcode the old preview deployment URL instead of using the local server.
- [test_poets_muse.py](../backend/tests/test_poets_muse.py) allows only five categories, while the implementation has seven.
- [test_iteration2.py](../backend/tests/test_iteration2.py) resets `test_database` directly but may run against a different `DB_NAME`, making it order-dependent and unreliable.

Impact: a full run is not reproducible, CI results are ambiguous, and tests can mutate production-like or remote data.

## High Findings

### 4. Draft editing can leave a completed poem in the completed list with blank text

[server.py](../backend/server.py:388) preserves `finished=True` when a draft is updated, even when the new text is empty. The completed endpoint therefore can return a finished row with `text=""` until the user explicitly unfinishes it.

Fix: either reject empty text for an existing finished draft or automatically set `finished=False` and clear `finished_at` when text becomes blank.

### 5. Streak updates are vulnerable to lost writes

[server.py](../backend/server.py:337) reads the global stats document, modifies it, and replaces it. Concurrent prompt/draft requests can read the same version and overwrite one another's streak or poem count changes.

Fix: use MongoDB update operators or an atomic find-and-update pattern for stats.

### 6. Notification preferences can be saved incorrectly

[notifications.ts](../frontend/src/notifications.ts:51) calls `savePrefs(prefs)` before permission and platform support checks. A denied permission or unsupported device can therefore leave `enabled=true` in storage while the UI reports it disabled.

[settings.tsx](../frontend/app/settings.tsx) also disables the control on unsupported platforms but no native Android notification channel is created before scheduling with `channelId: "daily-muse"`.

Fix: save preferences only after successful scheduling, create the Android channel, and preserve the chosen hour/minute when disabling.

### 7. Invalid chapbook selections can silently export every finished poem

[server.py](../backend/server.py:475) uses `picks = [matching selected drafts] or finished`. A non-empty request containing only nonexistent IDs therefore falls back to the entire completed collection.

Fix: distinguish an empty selection as "all" only by an explicit rule, and return 400 or 200 on an explicit list with no valid matches, as intended.

### 8. The privacy policy is inaccurate

The policy claims drafts are local/cached only [privacy.tsx](../frontend/app/privacy.tsx:83), but drafts are stored in MongoDB. It also claims server content is available across devices [privacy.tsx](../frontend/app/privacy.tsx:73), while no identity or device key exists. The support page additionally says content is separated by an anonymous device key that does not exist.

Fix: implement device/user isolation or rewrite the policy and support text to describe actual global behavior accurately.

## Medium Findings

### 9. Missing splash image

[app.json](../frontend/app.json) references `./assets/images/splash-icon.png`, but no `splash-icon.png` exists in [images](../frontend/assets/images). The project launched with the existing splash configuration, but native builds may fail or display the wrong resource.

Fix: add the referenced asset or point the configuration to `splash-image.png`.

### 10. Expo package versions are outside their declared compatibility range

The Expo install reports that `expo`, `expo-constants`, `expo-file-system`, and `expo-router` are below Expo's recommended compatible patch versions.

Fix: run the Expo package upgrade workflow and commit the resulting lockfile and manifest changes.

### 11. API configuration is inconsistent across environments

[api.ts](../frontend/src/api.ts:35) defaults native builds to `http://localhost:8001`, while web uses an empty base URL. Several screens bypass `api.ts` and construct URLs independently. Backend routes similarly expect environment variables with local defaults added in [server.py](../backend/server.py:31).

Fix: centralize web/native/production URL resolution and use one API client for every endpoint.

### 12. User-facing operations suppress failures

The frontend has many empty `catch {}` blocks in history, favorites, draft loading, stats, and profile loading. It can show stale or empty UI without explaining whether the server is unavailable.

Fix: maintain explicit loading/error states and provide retry actions for required operations.

### 13. CORS and request abuse controls are too permissive

The backend allows every origin, every method, and every header [server.py](../backend/server.py). MongoDB operations have no authentication isolation, and text fields lack strict length limits.

Fix: configure an environment-specific origin allowlist, add authentication/device identity, and enforce Pydantic limits for text and profile fields.

### 14. MongoDB startup does not validate connectivity

The backend starts successfully even when MongoDB is unreachable. First database access can fail later instead of surfacing an explicit startup or health-check failure.

Fix: add startup connectivity validation and a readiness/liveness distinction.

### 15. Global data can lose updates and has no indexes

The global stats replacement race is separate from the lack of MongoDB indexes for the frequently queried fields `id`, `prompt_id`, `finished`, `finished_at`, and `updated_at`.

Fix: add unique indexes for stable IDs and indexes for sorted/filtered collections.

### 16. Export files should be sanitized and bounded more carefully

Profile URLs are stored without validation, draft text has no maximum size, and export filenames are simplified but can still contain edge characters. DOCX/ZIP/HTML export content is not escaped in all paths.

Fix: validate profile URLs, limit draft/text/title sizes, and escape or structurally encode all user content passed into HTML/DOCX/ZIP metadata.

### 17. The backend has no local test configuration

The test suite mostly targets an external deployment and mutates shared collections. It does not provide a focused local fixture, isolated test database, or mock for the AI integration.

Fix: default tests to `http://127.0.0.1:8001`, isolate data by a unique test database, and add fixtures for reset/cleanup and AI fallback.

## Low/Moderate Findings

### 18. `@api_router.on_event("shutdown")` is deprecated

[server.py](../backend/server.py:633) uses FastAPI's legacy event API. It should migrate to lifespan context management as FastAPI and Starlette continue to evolve.

### 19. Profile `onBlur` and switch saves can race

The settings screen saves the profile on text blur and again on switch changes. Rapid edits can issue overlapping PUT requests and the UI can momentarily reflect stale server responses.

Fix: debounce text saves or use a single explicit save action, while retaining an autosave indicator.

### 20. README documentation is incomplete

The root [README.md](../README.md) only contains placeholder instructions. It does not document MongoDB setup, environment variables, local web/native URLs, test commands, or the launch process.

Fix: replace it with setup, run, test, export, environment, and deployment instructions.

## Validation Results

- Expo lint: passes.
- Expo web bundle: starts and serves successfully on port 8081.
- FastAPI health endpoint: passes.
- Local MongoDB prompt generation: passes.
- Local profile persistence: passes.
- TypeScript type-check: fails with 3 reported errors.
- Backend syntax smoke check: not yet part of a repeatable project script.

## Required Checklist

### Release blockers

- [ ] Fix all TypeScript errors and make `tsc --noEmit` pass.
- [ ] Align or remove stale test suites; make tests local and isolated.
- [ ] Add the missing `splash-icon.png` or update `app.json`.
- [ ] Implement authentication/device isolation or remove incorrect privacy/support claims.
- [ ] Prevent a blank draft from remaining marked finished.
- [ ] Fix invalid chapbook selection fallback.
- [ ] Make notification scheduling save state only after success and configure Android channels.
- [ ] Replace the placeholder root README with actionable setup documentation.

### Data correctness

- [ ] Replace read-modify-write stats logic with atomic MongoDB updates.
- [ ] Add MongoDB unique indexes for stable IDs and indexes for sorting/filtering.
- [ ] Add startup database readiness checks.
- [ ] Add Pydantic limits for text, titles, handles, and URLs.
- [ ] Preserve notification hour/minute when notifications are disabled.
- [ ] Validate commission URLs and export image/document content.

### API and frontend reliability

- [ ] Centralize backend URL configuration and remove direct ad hoc fetches.
- [ ] Replace empty catch blocks with visible loading/error/retry states.
- [ ] Add environment-specific CORS policy.
- [ ] Enforce explicit API error responses for database and export failures.
- [ ] Migrate FastAPI shutdown handling to lifespan context.
- [ ] Debounce or serialize profile text saves.

### Testing

- [ ] Add a local test database fixture and cleanup helper.
- [ ] Replace hardcoded remote URLs with environment-based local defaults.
- [ ] Remove or rewrite tests for removed Stripe/order features.
- [ ] Add backend tests for invalid chapbook selections and blank finished drafts.
- [ ] Add tests for concurrent streak/poem-count updates.
- [ ] Add notification permission/scheduling tests or mocks.
- [ ] Add a frontend type-check command and run it in CI.
- [ ] Add a backend syntax/compile check and API smoke test to CI.
