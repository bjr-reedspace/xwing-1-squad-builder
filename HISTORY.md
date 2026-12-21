# Project History & Roadmap

## Work Completed

### 1. Source Repository Audit & Asset Consolidation
- Reviewed three First Edition X-Wing reference repositories (`xwing-data` v1.0.1, `xwing-card-images` v0.16.0, and `xwing-squad-builder` / YASB 1.0).
- Verified by SHA-256 and filename/card matching that `xwing-data/images` (880 images, Waves 0–14) is a strict superset of `xwing-card-images` (561 images: 376 byte-identical, 175 same cards with TinyPNG versions in `xwing-data`, 10 renamed equivalents in `xwing-data`).
- Initialized `xwing-builder` as a standalone repository and copied all unique assets (recorded in [ASSET_MANIFEST.yaml](ASSET_MANIFEST.yaml)):
  - **880** card, faction, condition, damage-deck, reference, and expansion images + **9** JSON game datasets (`src/data/raw/*.json`) from `xwing-data`.
  - **18** asteroid/debris obstacle PNGs (`public/images/obstacles/`) and **14** fonts (`public/fonts/`) from `xwing-squad-builder`.
- Verified `xwing-builder` is 100% self-contained with zero symlinks or external repo references; removed the three local source clones after confirming all three were clean and backed up on GitHub.

### 2. Modern Browser Squad Builder (React 19 + TypeScript + Vite + Tailwind CSS v4)
- **Data Catalog & Rules Engine** (`src/data/catalog.ts`, `src/engine/rules.ts`, `src/engine/xws.ts`, `src/engine/sanitize.ts`):
  - Full Waves 0–14 catalog: 56 ships, 297 pilots, 367 upgrades, 10 conditions, 3 damage decks, 33 reference cards, 63 expansion packs, and 18 obstacles.
  - First Edition rules: dynamic `grants` (stat buffs, extra upgrade slots, actions, firing arcs), pilot `ship_override`, `TIE/x7` slot removal, negative-point refits (`Chardaan Refit`, `TIE/x7`, `StarViper Mk.II`), symmetrical `dualCard` flipping, live maneuver dial modifiers (`R2 Astromech`, `Unhinged Astromech`, `Nien Nunb`, `Twin Ion Engine Mk. II`), cross-type unique checks, Epic/Team Epic limits, and owned-collection validation.
  - XWS 1.0 JSON import/export, base64 URL hash sharing, client-side QR code generation, plain-text export, and `@media print` printable sheet.
- **UI Components** (`src/components/`):
  - Faction tabs (Rebel/Resistance, Empire/First Order, Scum), `SquadBuilderView`, `ShipCard`, sticky `CardPreviewPane`, SVG `ManeuverDial`, `ObstaclePicker`, 7-category `CardBrowserView`, `CollectionView`, `XwsShareModal`, `PrintSquadView`, and `ErrorBoundary`.

### 3. Container Sandbox & Two-Layer Automated Test Suite
- Built multi-stage Docker sandbox ([Dockerfile](Dockerfile), [compose.yaml](compose.yaml), [.devcontainer/devcontainer.json](.devcontainer/devcontainer.json)) with separate `dev`, `api`, `verify`, `e2e`, and `web` targets.
- **Vitest Unit & Integration Suite** (`22` tests across 4 files):
  - `src/data/catalog.test.ts` (dataset counts, ship/pilot links, symmetrical `dualCard` integrity, source pack IDs, URL encoding).
  - `src/engine/rules.test.ts` (grants, overrides, dynamic slots, dial modifiers, validation rules, XWS/URL/text round-trips).
  - `src/engine/security.test.ts` (prototype-chain lookup blocking, malformed type/mode rejection, `localStorage` sanitization, filename sanitization, path-traversal guards).
  - `server/server.test.ts` (24-hour session TTL expiry & audit log emission, RBAC `admin`/`builder`/`viewer` enforcement, CSRF `Origin` checks, account disable session revocation, WebAuthn option generation).
- **Playwright Chromium E2E Suite** (`13` tests across 6 spec files in `e2e/`):
  - Runs inside `mcr.microsoft.com/playwright:v1.66.1-noble` against real compiled API + Vite preview servers with `network_mode: none`, `cap_drop: [ALL]`, and read-only source mount (`:/app:ro`).
  - Uses Chromium CDP virtual CTAP2 resident-key authenticators for real cryptographic WebAuthn Passkey registration and discoverable sign-in.
  - Enforces 0 `console.error`, 0 `pageerror`, 0 unexpected HTTP `>=400` responses, and `naturalWidth > 0` across visible images.

### 4. Security Audit & Hardening
- Completed read-only security audit documented in [SECURITY_AUDIT.md](SECURITY_AUDIT.md) (0 Critical, 4 High, 3 Medium, 3 Low, 1 Info) and implemented all P0, P1, and P2 remediations:
  - **Supply Chain (`F-01`)**: Committed `package-lock.json`, upgraded `vitest@5` and `@playwright/test@1.66.1` (**0** `npm audit` vulnerabilities across 237 packages), pinned all Docker base images by immutable `@sha256` digest, and switched Docker installs to `npm ci` as non-root `node`/`pwuser`.
  - **HTTP Security Headers (`F-02`)**: Added [nginx-security-headers.conf](nginx-security-headers.conf) (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `COOP`, `CORP`) included in every `location` block, plus `server_tokens off`, dotfile denial (`404`), and `limit_except GET HEAD` (`403`) on static routes.
  - **Least Privilege & Network Isolation (`F-03`, `F-05`, `F-07`)**: Switched production `web` to `nginxinc/nginx-unprivileged` (UID 101, port 8080, `read_only: true`, zero `cap_add`), bound host ports to `127.0.0.1`, defaulted Vite to `127.0.0.1`, added `network_mode: none` + `.:/app:ro` on `verify` and `e2e`, and set `pids_limit`/`mem_limit`/`cpus` across services.
  - **Deserialization, State & Parser Safety (`F-04`, `F-06`, `F-08`–`F-10`)**: Replaced plain lookup objects with `Map` in `xws.ts`, added strict runtime schema sanitization & payload bounds, added `ErrorBoundary`, linear-time `CardText` token parsing, filename/path-traversal guards, and explicit QR overflow handling.
  - **Secrets & Database Hygiene**: Verified 0 secrets/credentials across all 979 tracked files, removed a local workstation path from `SECURITY_AUDIT.md`, and confirmed SQLite DB stays strictly in Docker volume `xwing_db_data:/data` (plus added `*.db*`/`*.sqlite*`/`/data/` to `.gitignore` and `.dockerignore`).

### 5. Passkey Authentication, 24-Hour Sessions, RBAC & Audit Logging
- Added lightweight Node 22 + built-in `node:sqlite` + `@simplewebauthn/server` backend (`server/`) and frontend auth/admin UI (`src/engine/api.ts`, `src/components/AuthGate.tsx`, `src/components/AuditAdminView.tsx`):
  - Vendor-neutral **Passkey** registration & sign-in (works with Google Password Manager, Apple iCloud Keychain, Windows Hello, cross-device QR passkeys, and FIDO2 security keys).
  - Hard **24-hour session TTL** (`SHA-256` hashed 256-bit tokens in `HttpOnly; SameSite=Lax` cookies) with live header countdown, automatic expiry enforcement, CSRF `Origin` checks, and auth endpoint rate limiting.
  - **RBAC**: First registered user becomes `admin`; subsequent registrations default to `builder`; admins can change roles (`admin` / `builder` / `viewer`), disable/enable accounts (auto-revoking active sessions), and revoke active sessions.
  - **Audit Trail**: Auth events, squad/collection mutations, UI tool actions, RBAC denials, and admin actions are persisted to SQLite `audit_logs` and emitted to stdout in `logfmt` with `ts` first.
- Committed and tagged **`v1.0`** (`f4397d5`), added GitHub remote `https://github.com/bjr-reedspace/xwing-1-squad-builder.git`, and pushed `main` (`207adf8`) + tag `v1.0`.

---

## Verified To Date

- `scripts/verify-assets.mjs`: **871** JSON image references + **18** obstacle PNGs verified (0 missing, 0 path traversal).
- `npm audit`: **0 vulnerabilities** (237 total packages; 60 production packages in `api` stage).
- `docker compose run --rm verify`: **22/22** Vitest tests, client + server `tsc --noEmit`, and read-only `vite build` passed.
- `docker compose run --rm e2e`: **13/13** Playwright Chromium E2E tests passed (including live CDP virtual Passkey auth, RBAC downgrade, global audit trail, and session revocation).
- Live `api` + `dev` containers verified at `http://localhost:5173` (including real browser Passkey registration/sign-in via Google Passkey).
- Hardened unprivileged `web` container headers previously probed live (UID 101, all 7 security headers on `/` and `/images/*`, `/.env` → 404, `POST /` → 403) prior to adding the `/api/` reverse-proxy block.

---

## Remaining Work & Items Still To Validate / Verify

### High Priority (Before Any Multi-User or Non-Localhost Deployment)
1. **Verify Production `web` + `api` Stack End-to-End**: Run `docker compose up --build web` on `http://localhost:8080` and verify live Passkey registration/sign-in, `/api/*` proxying through Nginx (`nginx.conf`), CSP (`connect-src 'self'`), and security headers across `/`, `/api/health`, and `/images/*`.
2. **Post-Auth Security Audit Refresh**: [SECURITY_AUDIT.md](SECURITY_AUDIT.md) was completed before `server/` was added. Run a focused follow-up audit on the new API layer (WebAuthn challenge lifecycle, SQLite query patterns, in-memory rate-limiter limits across restarts, Nginx `/api/` proxy header handling, and session revocation edge cases).
3. **Production TLS / Reverse Proxy & Install-Time Config**:
   - Add an `.env.example` template (placeholders only) documenting all install-time env vars.
   - Expose `RP_NAME`, `SESSION_TTL_HOURS`, `AUTH_RATE_LIMIT_MAX`, and an optional install-time `SESSION_TOKEN_PEPPER` (keyed HMAC-SHA256) in `compose.yaml` and `server/index.ts`.
   - For non-localhost deployment, terminate TLS with HSTS (`Strict-Transport-Security`) and set `RP_ID=<domain>`, `ALLOWED_ORIGINS=https://<domain>`, and `COOKIE_SECURE=true`.

### Medium Priority (Validation & Operational Hardening)
4. **Cross-Browser & Cross-Platform Passkey Matrix**: Expand Playwright beyond Chromium (Firefox/WebKit) and test physical passkey flows across Safari/macOS/iOS (iCloud Keychain), Windows Hello, and cross-device phone QR sign-in.
5. **Database Lifecycle & Backup Operations**:
   - Add periodic cleanup of expired/revoked `sessions` and old `audit_logs` (or configurable retention policy + admin CSV/JSONL audit export).
   - Document backup/restore procedure for the `xwing_db_data` Docker volume.
6. **Account & Passkey Self-Service**: Add UI/API to rename or remove a passkey (blocking deletion of a user's last remaining passkey) and consider an admin recovery path if an admin loses their sole passkey device.
7. **Continuous Integration (CI)**: Add a GitHub Actions workflow running `verify`, `e2e`, and `npm audit` automatically on pushes and pull requests.

### Low Priority (Application Polish & First Edition Rule Edge Cases)
8. **Bundle Code-Splitting**: Lazy-load `CardBrowserView` and `AuditAdminView` (or configure Rollup `manualChunks`) to reduce initial JS bundle size below Vite's 500 kB chunk warning.
9. **Remaining X-Wing 1st Edition Card Edge Cases**:
   - `C-ROC Cruiser` is missing `epic_points: 2` in upstream `xwing-data/ships.json` (currently defaults to `0`).
   - Specialized card behaviors not yet modeled dynamically: `"Heavy Scyk"` slot choice (Cannon/Torpedo/Missile), `Pivot Wing` agility swap on flip, `Extra Munitions` ordnance token indicators, and `R2-D6` PS ≥ 3 restriction.
10. **Package Version Alignment**: Bump `"version"` in `package.json` from `0.1.0` to `1.0.0` (with matching `package-lock.json` refresh) on the next release tag.
