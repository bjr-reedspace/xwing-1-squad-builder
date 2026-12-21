# X-Wing Squad Builder

A modern, browser-based First Edition X-Wing Miniatures Squad Builder (Waves 0–14) built with **React 19, TypeScript, Vite, and Tailwind CSS v4**, running entirely inside a Docker container sandbox with zero backend required.

## Features

- **Squad Builder**: Rebel Alliance (incl. Resistance), Galactic Empire (incl. First Order), and Scum & Villainy tabs; Standard (100), Epic (300), Team Epic (200), and Custom modes.
- **First Edition Rules Engine**: Dynamic `grants` (stats, extra slots, actions, firing arcs), pilot `ship_override`, negative-point refits, dual-card flipping, live maneuver dial updates (e.g. R2 Astromech, Twin Ion Engine Mk. II, Nien Nunb, Unhinged Astromech), cross-type unique conflict checks, and collection validation.
- **Visual Card Inspector & Obstacles**: Live high-res card artwork, formatted token badges, linked Condition cards, and 3-obstacle picker (18 asteroids & debris clouds).
- **Card Browser**: Searchable visual catalog covering all 297 pilots, 367 upgrades, 56 ships + dials, 10 conditions, 3 damage decks, 33 reference cards, and 63 expansions.
- **Collection Tracker**: Track owned Core Sets & Expansion Packs locally in `localStorage` to flag squad cards exceeding your physical collection.
- **Share, XWS & Print**: Permalink URL sharing, XWS 1.0 JSON import/export, client-side QR code, plain-text list, and clean `@media print` sheet.

## Assets

All unique assets (898 images, 14 fonts, and 9 game data JSON files) are documented in [ASSET_MANIFEST.yaml](ASSET_MANIFEST.yaml).

## Container Sandbox Workflow

All installs, tests, builds, and dev servers run inside Docker (`node:22-alpine` non-root user, `cap_drop: [ALL]`, `no-new-privileges`):

```powershell
# Run unit tests, asset verification, typecheck, and build (Alpine container)
docker compose run --rm --build verify

# Run full Playwright Chromium E2E test suite (Playwright Ubuntu container)
docker compose run --rm --build e2e

# Start live dev server at http://localhost:5173
docker compose up --build dev

# Build and serve production Nginx image at http://localhost:8080
docker compose up --build web
```
