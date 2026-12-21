# X-Wing Squad Builder

A modern, browser-based First Edition X-Wing Miniatures Squad Builder (Waves 0–14) built with **React 19, TypeScript, Vite, and Tailwind CSS v4**, backed by a hardened **Node 22 + built-in `node:sqlite`** API for Passkey authentication, 24-hour audited sessions, RBAC, and per-user persistence — running entirely inside Docker containers.

## Features

- **Passkey Authentication & 24-Hour Sessions**: Standard WebAuthn/FIDO2 Passkey registration and discoverable sign-in (Google Password Manager, Apple iCloud Keychain, Windows Hello, cross-device QR, hardware security keys) with hard 24-hour `HttpOnly` session TTLs and CSRF `Origin` enforcement.
- **Role-Based Access Control (RBAC) & Audit Trail**: First registered user becomes `admin`; subsequent users default to `builder`. Admins manage roles (`admin` / `builder` / `viewer`), enable/disable accounts, revoke live sessions, and query the global audit log (persisted in SQLite and emitted as `logfmt` with `ts` first).
- **Squad Builder**: Rebel Alliance (incl. Resistance), Galactic Empire (incl. First Order), and Scum & Villainy tabs; Standard (100), Epic (300), Team Epic (200), and Custom modes.
- **First Edition Rules Engine**: Dynamic `grants` (stats, extra slots, actions, firing arcs), pilot `ship_override`, `TIE/x7` slot removal, negative-point refits, dual-card flipping, live maneuver dial updates (`R2 Astromech`, `Twin Ion Engine Mk. II`, `Nien Nunb`, `Unhinged Astromech`), cross-type unique checks, and owned-collection validation.
- **Visual Card Inspector & Obstacles**: Live high-res card artwork, formatted token badges, linked Condition cards, and 3-obstacle picker (18 asteroids & debris clouds).
- **Card Browser & Collection Tracker**: Searchable visual catalog covering all 297 pilots, 367 upgrades, 56 ships + dials, 10 conditions, 3 damage decks, 33 reference cards, and 63 expansions, plus per-user expansion ownership tracking.
- **Share, XWS & Print**: Permalink URL sharing, XWS 1.0 JSON import/export, client-side QR code, plain-text list, and clean `@media print` sheet.

## Documentation

- **Project History & Remaining Work:** [HISTORY.md](HISTORY.md)
- **Asset Provenance (898 images, 14 fonts, 9 data files):** [ASSET_MANIFEST.yaml](ASSET_MANIFEST.yaml)
- **Security Audit Report:** [SECURITY_AUDIT.md](SECURITY_AUDIT.md)

## Container Sandbox Workflow

All builds, tests, API services, and web servers run inside hardened Docker containers (digest-pinned base images, non-root users, `cap_drop: [ALL]`, `no-new-privileges`, loopback port bindings, and isolated SQLite Docker volume `xwing_db_data:/data`).

### Quick Start / Stop Script ([xwing.ps1](xwing.ps1))

```powershell
.\xwing.ps1 start              # Start API + Vite dev server at http://localhost:5173
.\xwing.ps1 start -Mode prod   # Start API + Nginx prod server at http://localhost:8080
.\xwing.ps1 start -Build       # Rebuild images before starting
.\xwing.ps1 stop               # Stop containers (preserves SQLite database volume)
.\xwing.ps1 status             # Check running containers
.\xwing.ps1 logs               # Follow container logs
.\xwing.ps1 test               # Run verify + Playwright E2E test suites
```

### Direct Docker Compose Commands

```powershell
# Run asset checks, client + server typecheck, Vitest suite, and read-only Vite build
docker compose run --rm --build verify

# Run full-stack Playwright Chromium E2E test suite (with virtual Passkey auth)
docker compose run --rm --build e2e

# Start API + Vite dev server at http://localhost:5173
docker compose up -d --build api dev

# Start API + production unprivileged Nginx server at http://localhost:8080
docker compose up -d --build api web
```

### Install-Time Environment Variables

No secrets or database files are stored in the repository. Configure deployment settings via environment variables at install time:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `RP_ID` | `localhost` | WebAuthn Relying Party domain (must match host domain) |
| `RP_NAME` | `X-Wing Squad Builder` | Relying Party display name |
| `ALLOWED_ORIGINS` | `http://localhost:5173,...` | Comma-separated allowed WebAuthn & CSRF origins |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS/TLS in production |
| `DB_PATH` | `/data/xwing.db` | SQLite file path inside the `api` container volume |
| `AUTH_RATE_LIMIT_MAX` | `60` | Max auth requests per IP per 5-minute window |
