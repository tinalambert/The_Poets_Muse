# The Poet's Muse

A prompt generator for typewriter poets. A stranger asks for a poem; you write it, mark it finished, and export it as an image, PDF, Word chapbook or ZIP.

- `frontend/`: Expo (React Native) app for iOS, Android and web
- `backend/`: FastAPI server with MongoDB
- `memory/PRD.md`: product requirements
- `docs/`: code reviews
- `render.yaml`, `frontend/eas.json`: hosting and app build setup

## Run it locally

You need Python 3.10 or newer (3.9 works without live AI prompts), Node 24, Yarn 1 and Docker.

**1. Database** (reachable only from this computer)

```sh
docker run -d --name poets-muse-mongo -p 127.0.0.1:27017:27017 -v poets-muse-data:/data/db mongo:7
```

**2. Backend**

```sh
python3 -m venv .venv
source .venv/bin/activate
cd backend
pip install -r requirements-dev.txt
cp .env.example .env
uvicorn server:app --host 127.0.0.1 --port 8001 --reload
```

Check it with `curl http://127.0.0.1:8001/api/health`.

**3. App**

```sh
cd frontend
yarn install
yarn web        # or: yarn ios / yarn android
```

The web app opens at http://localhost:8081.

To use a **real phone**, start the backend with `--host 0.0.0.0` and tell the app your computer's network address:

```sh
EXPO_PUBLIC_BACKEND_URL=http://192.168.1.20:8001 yarn start
```

## Settings

Backend, in `backend/.env`:

| Name | Default | Purpose |
|---|---|---|
| `MONGO_URL` | `mongodb://127.0.0.1:27017` | Database address |
| `DB_NAME` | `poets_muse` | Database name |
| `CORS_ORIGINS` | `http://localhost:8081,http://127.0.0.1:8081` | Websites allowed to call the API |
| `ANTHROPIC_API_KEY` | empty | Turns on live AI prompts, billed to your Anthropic account |
| `AI_TIMEOUT_SECONDS` | `12` | How long to wait before using a curated prompt |

With no key, or if the AI is slow or unavailable, the app uses its curated library.

App: `EXPO_PUBLIC_BACKEND_URL` is the server's address. It is fixed when the app is built, so **set it for every production build** (a website served from the same address as the API can leave it out).

## How poems are kept private

There are no accounts. On first use the server gives each device a random key, which the app sends with every request as `X-Device-Key`. The database stores only a hash of it. Losing the key means losing access, so people can copy it, or restore from it, in Settings.

Poems saved before device keys existed have no owner and are not shown. To give them to one device, copy its key from Settings and run this from `backend/`:

```sh
python scripts/claim_legacy_data.py           # preview
python scripts/claim_legacy_data.py --apply
```

## Test

```sh
cd backend && python -m pytest tests
cd frontend && yarn typecheck && yarn lint && yarn test
```

Backend tests start their own server and a temporary database, and refuse to run against a database on another machine. CI runs all of these, plus a web build and an Android project build.

## Release

**Server**

1. In MongoDB Atlas, create a cluster and a database user with a strong password. Render's addresses must be on the Atlas access list.
2. In Render, choose New > Blueprint and pick this repository. Paste the Atlas address when it asks for `MONGO_URL`.
3. Check that `https://<your-server>/api/health` says `ok`. It fails when the database can't be reached.

Never point the new server at the old shared database. Its poems have no owner.

**iPhone app** (from `frontend/`)

1. Put the server's `https://` address in `eas.json` as `EXPO_PUBLIC_BACKEND_URL`. Release builds stop if it is missing.
2. Make sure `version` in `app.json` is higher than the version on the App Store. Never change `bundleIdentifier`, or Apple treats it as a new app.
3. `npx eas-cli@latest build --platform ios --profile production`
4. `npx eas-cli@latest submit --platform ios --profile production`, then test it in TestFlight before sending it for review.

**Keep in mind**

- The device key is a password, so serve the API over HTTPS only.
- The API does not limit how often it can be called. Before turning on live AI prompts, set a monthly spending limit in the Anthropic Console.
- For a website, set `CORS_ORIGINS` to its address.
