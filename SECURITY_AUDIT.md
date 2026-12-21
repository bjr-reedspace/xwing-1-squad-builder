# Security Audit Report: `xwing-builder`

## 1. Executive Summary

A strictly read-only defensive security audit was conducted on the `xwing-builder` repository (`C:\Users\reedb\projects\GitHub\xwing-game\xwing-builder`).

`xwing-builder` is a client-side React 19 / TypeScript / Vite / Tailwind CSS v4 Single-Page Application (SPA) served in production by Nginx (`nginx:1.27-alpine`) inside Docker containers, with zero backend, zero authentication, and 100% locally bundled static assets.

**Overall Security Posture: Moderate (Good Application-Layer XSS Hygiene; Weak Supply-Chain, Container Runtime, Header, and Deserialization Hardening)**

- **Strengths Verified:**
  - Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or dynamic script sinks across `src/`. `CardText.tsx` parses bundled card text into React elements rather than raw HTML.
  - Zero secrets, credentials, API keys, private keys, or sensitive files found across all 49 non-binary project files.
  - Zero external CDN/third-party runtime network dependencies (`src/data/raw/*.json` and `index.html` load only self-hosted local assets).
  - Non-root users (`node`, `pwuser`) and `no-new-privileges:true` are already adopted in `dev`, `verify`, and `e2e` containers.
- **Findings Count:** **0 Critical**, **4 High**, **3 Medium**, **3 Low**, **1 Info**.

---

## 2. Threat Model & Scope

### Scope
- **In-scope:** Exclusively files within `xwing-builder` (Docker/Compose/Devcontainer/Nginx infrastructure, build/test tooling, `scripts/verify-assets.mjs`, all `src/` TypeScript/TSX/CSS code, `src/data/raw/*.json`, `dist/index.html`, and a secrets sweep of non-binary files).
- **Out-of-scope:** Live runtime penetration testing, host OS/Docker daemon configuration, and anything outside `xwing-builder`.

### Trust Boundaries & Untrusted Inputs
1. **Shared URL fragments (`#squad=...`)** opened from external links or third parties.
2. **Pasted XWS 1.0 JSON** imported from external builders or untrusted users.
3. **`localStorage` entries** (`xwing-builder:squads:v1`, `xwing-builder:collection:v1`), modifiable by browser extensions, other apps on the same origin, or schema drift.
4. **Third-party npm packages & Docker base images** pulled during builds.
5. **Local network / LAN peers** able to reach `0.0.0.0`-bound dev (`5173`) and web (`8080`) ports.

---

## 3. Findings Summary Table

| ID | Severity | Focus Area | Title | Primary Location(s) |
|---|---|---|---|---|
| **F-01** | **High** | Data / Supply Chain | Missing `package-lock.json`, root `npm install --no-audit`, and unpinned Docker base image tags | `Dockerfile:3,8-9,20,27,29-30`, `package.json:14,16-35` |
| **F-02** | **High** | Networking / Headers | Missing HTTP security headers, server version disclosure, and plaintext HTTP-only Nginx config | `nginx.conf:1-20`, `compose.yaml:50-51` |
| **F-03** | **High** | IAM / Least Privilege | Production `web` container runs Nginx as `root` with elevated capabilities, writable rootfs, and no resource limits | `Dockerfile:20-25`, `compose.yaml:47-59` |
| **F-04** | **High** | Data / Deserialization | Prototype-chain lookup bypass, type-confusion crashes, unsafe object key assignment, and unbounded DoS in `fromXWS` & `decodeSquadFromHash` | `src/engine/xws.ts:23-74,116-206,233-273`, `src/components/XwsShareModal.tsx:74-95` |
| **F-05** | **Medium** | Networking / Exposure | Host `0.0.0.0` port exposure (`5173`, `8080`), Vite `0.0.0.0` binding, and unrestricted container egress in `verify`/`e2e`/`web` | `compose.yaml:6-7,22-59`, `vite.config.ts:7-9`, `package.json:7,9`, `Dockerfile:14` |
| **F-06** | **Medium** | Session / Client State | Unvalidated `localStorage` hydration, missing React Error Boundary, silent quota loss, and multi-tab lost-update race | `src/engine/storage.ts:6-42`, `src/App.tsx:26-27,48-68`, `src/main.tsx:6-10` |
| **F-07** | **Medium** | IAM / Sandbox | Incomplete container hardening (`e2e` missing `cap_drop: [ALL]`, RW host mount in `verify`, no `read_only`/limits, `.dockerignore`/`.gitignore` gaps) | `compose.yaml:8-45`, `.dockerignore:1-7`, `.gitignore:1-8`, `.devcontainer/devcontainer.json:1-8` |
| **F-08** | **Low** | Session / Sharing | Uncapped share URL/text inputs, silent QR capacity failure, timestamp-only squad ID collisions, and silent hash overwrite | `src/components/XwsShareModal.tsx:33-53,184`, `src/components/SquadBuilderView.tsx:148,185,419`, `src/engine/xws.ts:195,261`, `src/App.tsx:31-38` |
| **F-09** | **Low** | Data / Paths | Download filename sanitization edge cases, missing traversal guards in `imageUrl`/`verify-assets.mjs`, and unquoted env interpolation in `playwright.config.ts` | `src/components/XwsShareModal.tsx:64-72`, `src/data/catalog.ts:256-262`, `scripts/verify-assets.mjs:27`, `playwright.config.ts:3,28` |
| **F-10** | **Low** | Data / Rendering | Fragile regex HTML stripping and quadratic backtracking potential in `CardText.tsx`; unvalidated field assumptions in `PrintSquadView.tsx` | `src/components/CardText.tsx:31-84`, `src/components/PrintSquadView.tsx:24,62,74,88,92` |
| **F-11** | **Info** | Posture & Future Auth | Clean secrets sweep (0 findings), Secure Context limitations on HTTP, and future backend/auth boundary guidance | All 49 scanned project files; `src/engine/rules.ts:482`, `src/components/XwsShareModal.tsx:57` |

---

## 4. Detailed Findings by Focus Area

### Area 1: IAM & Container/Runtime Least Privilege

#### F-03 (High): Production `web` Container Runs Nginx Master as `root` with Elevated Capabilities, Writable Rootfs, and No Resource Limits
- **Evidence:**
  - `Dockerfile:20-25`: Uses `FROM nginx:1.27-alpine AS prod` with `EXPOSE 80` and no `USER` instruction or `HEALTHCHECK`. Nginx master starts as UID 0 (`root`).
  - `compose.yaml:52-57`: Drops `ALL` capabilities, then re-adds `CHOWN`, `SETGID`, `SETUID`, and `NET_BIND_SERVICE` so stock Nginx can bind privileged port 80 and `chown` cache directories.
  - `compose.yaml:47-59`: No `read_only: true`, no `tmpfs` mounts, and no memory/CPU/PID limits.
- **Risk:** If Nginx or a future misconfiguration is exploited, the master process runs as `root` with `SETUID`/`SETGID`/`CHOWN`, can modify served files in `/usr/share/nginx/html` on the writable rootfs (persistent defacement/client-side script tampering), and can exhaust host memory/PIDs.
- **Remediation:** Switch to `nginxinc/nginx-unprivileged:1.27-alpine` (pinned by digest) listening on unprivileged port `8080`, enforce `USER 101`, remove all `cap_add` entries, enable `read_only: true` with bounded `tmpfs`, add a `HEALTHCHECK`, and set `pids_limit`, `mem_limit`, and `cpus`.

#### F-07 (Medium): Incomplete Sandbox Hardening Across `dev`, `verify`, `e2e`, Devcontainer, and Ignore Files
- **Evidence:**
  - `compose.yaml:36-45` (`e2e`): Omits `cap_drop: [ALL]` (retains Docker's default 14 capabilities including `NET_RAW`, `CHOWN`, `SETUID`, `SETGID`).
  - `compose.yaml:22-34` (`verify`): Mounts the host repo read-write (`- .:/app` at `line 27`). A compromised test/build package could silently modify host source files, `Dockerfile`, or `compose.yaml`.
  - `compose.yaml:1-45`: None of `dev`, `verify`, or `e2e` specifies `read_only: true` or resource limits (`mem_limit`, `cpus`, `pids_limit`).
  - `Dockerfile:8-12` and `Dockerfile:29-33`: `RUN npm install` runs as `root` before `USER node` (`line 12`) and `USER pwuser` (`line 33`), meaning package install scripts execute with root privileges during image builds.
  - `.dockerignore:1-7` & `.gitignore:1-8`: Do not exclude `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `.devcontainer`, `compose.yaml`, `Dockerfile`, or `coverage`.
- **Remediation:**
  1. Add `cap_drop: [ALL]` to `e2e`.
  2. Mount `.:/app:ro` in `verify` and build to `/tmp/dist` with a bounded `tmpfs` at `/tmp`.
  3. Add `pids_limit`, `mem_limit`, and `cpus` to `dev`, `verify`, and `e2e`.
  4. Switch to `USER node` / `USER pwuser` **before** running `npm ci`.
  5. Harden `.dockerignore` and `.gitignore` to exclude `.env*`, key/cert files, and infra/test metadata from build contexts.

---

### Area 2: Session & Client-State Management

#### F-06 (Medium): Unvalidated `localStorage` Hydration, Missing Error Boundary, Silent Quota Loss, and Multi-Tab Lost Updates
- **Evidence:**
  - `src/engine/storage.ts:6-15`: `loadSavedSquads()` only verifies `Array.isArray(parsed)` (`line 11`) and casts `parsed as Squad[]`.
  - `src/engine/storage.ts:25-34`: `loadCollection()` only checks `parsed && typeof parsed === 'object'` (`line 30`, which also matches arrays) and casts `parsed as CollectionCounts`.
  - `src/engine/storage.ts:17-23, 36-42`: `saveSquadsToStorage` and `saveCollectionToStorage` catch and silently ignore `QuotaExceededError` / storage exceptions.
  - `src/App.tsx:26-27`: Hydrates `savedSquads` and `collection` once on mount with **no `window.addEventListener('storage', ...)` synchronization**.
  - `src/main.tsx:6-10` & `src/App.tsx`: No React Error Boundary exists anywhere.
- **Risk:**
  - Corrupted/tampered storage entries (invalid `faction`/`mode`, non-array `ships`/`obstacles`, `null` `upgrades`, non-string `notes`) trigger unhandled `TypeError` crashes (`SquadBuilderView.tsx:58-59,287`, `rules.ts:28,207,261`, `PrintSquadView.tsx:24,92`) causing a persistent blank page until storage is manually cleared.
  - Multi-tab edits silently overwrite each other.
  - Quota failures still flash `"Saved!"` (`SquadBuilderView.tsx:135`).
- **Remediation:**
  1. Add strict runtime validators `sanitizeSquad()` and `sanitizeCollection()` and filter invalid records on load.
  2. Return a `boolean` from storage save helpers and surface save errors in the UI.
  3. Subscribe to `window.addEventListener('storage', ...)` in `src/App.tsx` to sync cross-tab updates.
  4. Wrap `<App />` in `src/main.tsx` with a React `ErrorBoundary` offering a safe reset/recovery action.

#### F-08 (Low): Uncapped Share/Input Lengths, Silent QR Capacity Failure, Predictable Squad ID Collisions, and Silent Hash Overwrite
- **Evidence:**
  - `src/components/SquadBuilderView.tsx:148, 419`: Squadron `name` and `notes` have no `maxLength`; `line 185` clamps `maxPoints` only on the lower bound (`Math.max(10, ...)`).
  - `src/components/XwsShareModal.tsx:33-53, 184`: When `xwsMinimal` exceeds QR capacity (~2.3 KB), `.catch(() => setQrUrl(''))` leaves the UI stuck on `"Generating QR code..."`.
  - `src/engine/xws.ts:195, 261`: Imported/shared squads use `Date.now()`-only IDs (`imported-${Date.now()}`, `shared-${Date.now()}`), risking same-millisecond overwrites.
  - `src/App.tsx:31-38`: Loads `#squad=...` silently on mount without a notice or `hashchange` handling.
- **Remediation:** Cap `name` (100 chars), `notes` (2,000 chars), and `maxPoints` (`[10, 1000]`); surface explicit `qrError` UI when QR capacity is exceeded; use a shared UUID generator; display a banner when hydrating a shared URL.

---

### Area 3: Networking, Security Headers & Container Exposure

#### F-02 (High): Missing HTTP Security Headers, Server Version Disclosure, and Plaintext HTTP-Only Nginx Configuration
- **Evidence:**
  - `nginx.conf:1-20`: Only configures `listen 80;`, SPA fallback `try_files`, and `Cache-Control` on `/images/` and `/fonts/`.
  - Missing: `server_tokens off;`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `COOP`/`CORP`, HTTP method restriction (`limit_except GET HEAD`), `client_max_body_size`, and dotfile denial (`location ~ /\.`).
  - **Nginx `add_header` inheritance pitfall:** Because `/images/` and `/fonts/` define `add_header Cache-Control ...`, Nginx drops all `server`-level `add_header` directives inside those `location` blocks unless security headers are explicitly included in **every** `location` block.
  - **Verified CSP compatibility (`dist/index.html:1-13`):** Zero inline `<script>` tags (`script-src 'self'` works without `'unsafe-inline'`). `XwsShareModal.tsx:39,179` uses `data:image/png;base64,...` (`img-src 'self' data:`), and `SquadBuilderView.tsx:214` uses `style={{ width }}` (`style-src 'self'; style-src-attr 'unsafe-inline'`, or switch to `<progress>` to drop `'unsafe-inline'` completely).
- **Remediation:** Put all security headers into `/etc/nginx/snippets/security-headers.conf` and `include` it in every `location` block, disable `server_tokens`, restrict methods to `GET`/`HEAD`, deny dotfiles, and add `Strict-Transport-Security` at the TLS reverse proxy for non-localhost deployments.

#### F-05 (Medium): `0.0.0.0` Host Port & Vite Bindings and Unrestricted Container Egress
- **Evidence:**
  - `compose.yaml:6-7, 50-51`: Publishes `"5173:5173"` and `"8080:80"` on all host interfaces (`0.0.0.0`).
  - `vite.config.ts:7-9`, `package.json:7,9`, `Dockerfile:14`: Hardcode `host: '0.0.0.0'`, exposing Vite's dev server to LAN peers if run locally.
  - `compose.yaml:22-59`: `verify` and `e2e` retain full outbound network egress despite needing zero external network access at runtime.
- **Remediation:** Bind host ports to `127.0.0.1` (`127.0.0.1:5173:5173`, `127.0.0.1:8080:8080`), default `vite.config.ts` to `process.env.VITE_HOST ?? '127.0.0.1'` with `fs: { strict: true }`, and set `network_mode: none` on `verify` and `e2e`.

---

### Area 4: Data Handling, Input Validation, XSS/Injection & Supply Chain

#### F-01 (High): Missing `package-lock.json`, Root `npm install --no-audit`, and Unpinned Docker Base Image Tags
- **Evidence:**
  - No `package-lock.json` exists in `xwing-builder`.
  - `package.json:16-35`: 13 of 14 dependencies use floating caret ranges (`^`).
  - `Dockerfile:8-9, 29-30`: Runs `npm install --no-audit --no-fund` as `root`.
  - `Dockerfile:3, 20, 27`: Uses mutable tags (`node:22-alpine`, `nginx:1.27-alpine`, `mcr.microsoft.com/playwright:v1.52.0-noble`) without `@sha256:` digests.
- **Remediation:** Generate and commit `package-lock.json`; run `npm ci --no-fund` as non-root `node`/`pwuser`; pin base images to `@sha256:` digests; add `npm audit --omit=dev --audit-level=high` to CI/verification.

#### F-04 (High): Prototype-Chain Lookup Bypass, Type-Confusion Crashes, Unsafe Key Assignment, and Unbounded DoS in `fromXWS` & `decodeSquadFromHash`
- **Evidence:**
  - `src/engine/xws.ts:23-29, 50-74`: `FROM_XWS_FACTION` and `FROM_XWS_SLOT` are plain objects inheriting `Object.prototype`.
  - `src/engine/xws.ts:122, 161, 248`: Non-string `faction` throws uncaught `TypeError` (`XwsShareModal.tsx:86` has no `try/catch` around `fromXWS`); prototype keys (`"constructor"`, `"toString"`, etc.) return truthy functions and bypass faction/slot checks.
  - `src/engine/xws.ts:132, 196, 200-201, 252, 262-267`: Unvalidated pilot elements, arbitrary `mode` values (crashing `GAME_MODE_META[squad.mode]`), unvalidated `shipName`/`pilotId`/`uid`/`obstacles`, unsafe `upgrades[slotIdx] = uid` key assignment, and zero payload/array size bounds (client-side CPU/memory DoS).
- **Remediation:** Switch lookup tables to `Map`, enforce hard payload/array/string bounds (`MAX_XWS_BYTES = 64_000`, `MAX_HASH_CHARS = 16_000`, `MAX_SHIPS = 30`), validate every field against catalog `Map`s and `VALID_MODES`, guard `slotIdx` as bounded non-negative integers, and wrap `fromXWS` in `try/catch`.

#### F-09 (Low): Filename Sanitization Edge Cases, Path-Traversal Defense-in-Depth, and Playwright Config Env Interpolation
- **Evidence:**
  - `src/components/XwsShareModal.tsx:64-72`: Punctuation-only squad names produce `-.xws.json`; no length cap or Windows reserved device name guard (`con`, `nul`, etc.); synchronous `URL.revokeObjectURL(url)` right after `a.click()`.
  - `src/data/catalog.ts:256-262`: `imageUrl()` passes `'..'` segments through unchanged (`encodeURIComponent('..') === '..'`).
  - `scripts/verify-assets.mjs:27`: Does not assert resolved image paths stay inside `imgDir`.
  - `playwright.config.ts:3, 28`: Unquoted `PW_OUT_DIR` interpolation in `webServer.command`.
- **Remediation:** Trim hyphens, cap length to 64 chars, guard Windows device names, defer `revokeObjectURL`; reject empty/`.`/`..`/`\` segments in `imageUrl()`; check `path.resolve(...)` containment in `verify-assets.mjs`; validate and quote `PW_OUT_DIR`.

#### F-10 (Low): Regex-Based Card Text Parsing (`CardText.tsx`) and Print View Field Assumptions (`PrintSquadView.tsx`)
- **Evidence:**
  - `src/components/CardText.tsx:31-84`: Safely avoids `dangerouslySetInnerHTML` (no XSS), but `/(<strong>.*?<\/strong>|\[[^\]]+\])/gi` has $O(n^2)$ backtracking risk on malformed inputs and silently strips `<em>` tags present in `pilots.json`/`upgrades.json`.
  - `src/components/PrintSquadView.tsx:24, 88, 92`: Assumes `squad.mode` and `squad.notes` are always valid strings and renders unknown obstacle IDs verbatim.
- **Remediation:** Replace `.*?` with bounded linear-time character classes (`/<strong>([^<]*)<\/strong>|<em>([^<]*)<\/em>|\[([^\]]+)\]/gi`) and ensure `PrintSquadView` receives only schema-validated `Squad` data.

#### F-11 (Info): Secrets Sweep Passed, Secure Context Behavior, and Future Backend/Auth Boundaries
- **Secrets Sweep:** 0 sensitive files, 0 hardcoded secrets/credentials/tokens, and 0 external runtime URLs across all 49 non-binary project files.
- **Secure Context:** `navigator.clipboard.writeText` (`XwsShareModal.tsx:57`) and `crypto.randomUUID` (`rules.ts:482`) require HTTPS or `localhost`/`127.0.0.1`.
- **Future Backend/Auth Guidance:** If server accounts/saving are added later, use `HttpOnly; Secure; SameSite=Lax` cookies (never `localStorage` for session tokens), re-validate all squad rules and schemas server-side, and enforce per-user ownership checks (IDOR protection) with optimistic concurrency (`ETag`/versions).

---

## 5. Prioritized Hardening Roadmap

### P0 — Immediate (Before Any Shared/Production Deployment)
1. **Supply Chain & Build Pinning (F-01):** Commit `package-lock.json`; run `npm ci --no-fund` as non-root in `Dockerfile`; pin base images by `@sha256:` digest; add `npm audit --omit=dev`.
2. **Nginx Security Headers (F-02):** Add `server_tokens off`, strict CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`/`CORP` via an included snippet across every `location` block, restrict methods to `GET`/`HEAD`, and terminate TLS with HSTS in production.
3. **Unprivileged Read-Only Nginx (F-03):** Move `prod` stage to `nginxinc/nginx-unprivileged:1.27-alpine` on port `8080`, drop all `cap_add`, enable `read_only: true` + `tmpfs`, add `HEALTHCHECK` and resource limits.
4. **Deserialization Hardening (F-04):** Replace `FROM_XWS_FACTION`/`FROM_XWS_SLOT` with `Map`, add strict size/count/type/catalog/mode validation in `fromXWS` and `decodeSquadFromHash`, and wrap `fromXWS` in `try/catch`.

### P1 — Short-Term
5. **Network & Egress Lockdown (F-05):** Bind Docker ports to `127.0.0.1`, default Vite `host` to `127.0.0.1` with `fs.strict`, and set `network_mode: none` on `verify` and `e2e`.
6. **Client-State Resilience (F-06):** Add runtime `localStorage` sanitization, React `ErrorBoundary`, quota failure feedback, and `storage` cross-tab sync.
7. **Sandbox Polish (F-07):** Add `cap_drop: [ALL]` to `e2e`, mount `verify` read-only (`:/app:ro`), add resource limits, and expand `.dockerignore`/`.gitignore`.

### P2 — Defense-in-Depth Backlog
8. **Sharing, QR & IDs (F-08):** Cap input lengths and `maxPoints`, show explicit QR size-limit errors, use UUIDs for imported/shared squads, and show a banner on `#squad=` load.
9. **Paths, Filenames & Parser (F-09, F-10):** Harden `.xws.json` filename sanitization, add traversal guards to `imageUrl()` and `verify-assets.mjs`, validate/quote `PW_OUT_DIR`, and move `CardText.tsx` to a linear-time regex supporting `<em>`.

---

## Verification Statement
- **Verified directly:** All source files under `src/`, `Dockerfile`, `compose.yaml`, `nginx.conf`, `.devcontainer/devcontainer.json`, `.dockerignore`, `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html`, `dist/index.html`, `scripts/verify-assets.mjs`, `ASSET_MANIFEST.yaml`, `README.md`, `e2e/helpers.ts`, `e2e/persistence-and-sharing.spec.ts`, raw JSON scans, and a full secrets sweep of all 49 non-binary project files.
- **Not verified:** Transitive npm CVE status (no `package-lock.json` committed yet) and live runtime behavior of hardened containers.
