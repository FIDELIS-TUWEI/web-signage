# Pulse Digital Signage Solutions

Cloud digital signage for hotels: an admin CMS + API (Next.js), the **Pulse Signage Player** Android app
(Expo, from Phase 3, package `com.pulsedigitalsignage.player`) and MongoDB Atlas, with realtime updates over Ably
(from Phase 4). Each property (hotel) has its own content, screens and theme.

> The previous Express backend lives in [`legacy/`](legacy/) for reference until cutover. It is not part of the build.

## Repository layout

```
apps/
  admin/        Next.js App Router — CMS pages + all /api routes (Vercel or AWS Lightsail)
  player/       Expo + react-native-tvos Android player (see apps/player/README.md)
packages/
  shared/       Zod schemas, types, RBAC permission map, realtime channel names, API client
  ui-tokens/    Per-property brand themes (placeholders until brand assets arrive)
  player-ui/    Slide templates + rotation engine, rendered by the player (native) and the CMS preview (react-native-web)
tooling/        Shared tsconfig and ESLint config
legacy/         Old Express backend (read-only reference)
```

## Getting started

Requirements: Node 22+, pnpm 10 (`npm i -g pnpm@10`).

```bash
pnpm install
cp apps/admin/.env.example apps/admin/.env.local   # fill in values — every variable is documented there
pnpm seed                                          # indexes, both properties, zones, venues, first super admin
pnpm dev                                           # http://localhost:3000
```

Generate secrets with `openssl rand -base64 48` (`AUTH_SECRET`) and `openssl rand -base64 32` (`AUTH_ENCRYPTION_KEY`).
With `SEED_DEMO_PASSWORD` set (non-production only), the seed also creates one demo user per role:
`it.manager@demo.local`, `editor.voco@demo.local`, `editor.argyle@demo.local`, `viewer@demo.local`.

| Script                                       | What it does                     |
| -------------------------------------------- | -------------------------------- |
| `pnpm dev`                                   | Run the CMS in dev mode          |
| `pnpm build`                                 | Production build of every app    |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Quality gates (also run in CI)   |
| `pnpm seed`                                  | Idempotent seed (safe to re-run) |

Tests use an in-memory MongoDB (`mongodb-memory-server`); no database setup is needed.

## Security model (Phase 1)

- **Sessions:** Auth.js handles sign-in and the encrypted cookie, which carries only a random session id. Each request
  re-validates it against the `sessions` collection, so sign-out, disabling a user and password resets take effect
  immediately. Idle timeout is 60 min; maximum lifetime is 12 h.
- **Login protection:** per-IP rate limit (stored in MongoDB, so it works across serverless instances), account lockout
  after 5 failures for 15 min, optional TOTP 2FA with replay protection, and constant-time handling of unknown emails.
- **RBAC:** every API route goes through `route({ permission, propertyParam })` in
  [`apps/admin/src/server/http/route.ts`](apps/admin/src/server/http/route.ts), which checks the session, the role permission
  ([`packages/shared/src/rbac.ts`](packages/shared/src/rbac.ts)) and property scope. Another property's resources return
  **404**. Cross-origin mutations are rejected, and all input is validated with Zod.
- **Invites and resets** are single-use links (stored hashed) that an admin copies and shares. There is no email yet.
- **Audit log:** every create/update/delete, sign-in (success and failure), lockout and export is recorded with
  before/after diffs. Secrets are redacted and IPs pseudonymised. Retention is enforced by a TTL index
  (`AUDIT_RETENTION_DAYS`).
- **Kenya Data Protection Act:** only name and work email are stored per user. "Erase personal data" removes them while
  keeping the audit trail, whose entries then show "Erased user".

## Content (Phase 2)

| Module     | What it does                                                                                                                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Events     | Title, venue (or a custom location), start/end, host and logo, artwork. Shows on the events board and hides itself by schedule                                                                     |
| Promotions | Offer per outlet with image/video, price label, validity dates and T&Cs                                                                                                                            |
| Forex      | In-house buy/sell rates vs KES. One-tap **Save & publish** for the daily update; stale warning after `forexStaleHours`                                                                             |
| Media      | Direct browser → Cloudinary uploads (signed, pinned to the property folder), verified server-side. Player renditions are H.264 MP4 ≤1080p and WebP. Usage tracking; delete is blocked while in use |
| Playlists  | Drag-and-drop slides (image/video, promotion, events board, forex board, welcome, clock), per-slide duration, transition and schedule window. Assigned to the property or zones with priorities    |

**Draft → Publish:** saving only changes the draft. **Publish** copies it live, stores an immutable revision and bumps the
property's `contentVersion` (the hook screens will sync on in Phases 3–4). Rollback re-publishes any earlier revision,
and "Discard" reverts unpublished edits. Concurrent publishes are rejected rather than silently overwritten. Schedules
are evaluated in the property timezone by `@pulse/shared/schedule`, which is shared with the player.

Set `CLOUDINARY_*` in `.env.local` to enable uploads. Until then the media endpoints return 503 with a clear message.

## Screens & player (Phase 3)

- **Pairing:** a new screen shows a 6-digit code and QR. **Screens → Pair screen** (or scanning the QR) assigns it a
  name, zone and orientation. The screen receives a revocable device token once; only its hash is stored. **Unpair**
  revokes it immediately.
- **Manifest:** `GET /api/player/manifest` returns everything a screen needs (playlists with their windows, events,
  promotions, forex, media renditions). It is cached per screen by property `contentVersion`, the screen's record and the
  day, and served with an ETag (304 when unchanged).
- **On-device scheduling:** `@pulse/shared/manifest` picks the active playlist (priority, then screen > zone >
  property) and the playable slides in the property timezone. The same code powers the CMS **Live preview**, which
  renders the player's own templates through react-native-web, from drafts or from live content, with a "simulate
  time" control.
- **Templates:** welcome, events board, promotion, forex board, image/video and clock. They are laid out on a
  1920×1080 or 1080×1920 canvas and scaled for 1080p and 4K panels.

> Keep the repo **outside OneDrive** for native builds. See `apps/player/README.md`.

## Realtime & offline (Phase 4)

```mermaid
sequenceDiagram
  participant E as Editor (CMS)
  participant API as API (Next.js)
  participant DB as MongoDB
  participant A as Ably
  participant S as Screen (player)
  E->>API: Publish
  API->>DB: write · contentVersion++ · audit
  API->>A: content.updated → property:{id}
  A-->>S: event (subscribe-only token)
  S->>API: GET /api/player/manifest (If-None-Match)
  API-->>S: 200 new manifest (or 304)
  S->>S: download new media → swap at slide boundary<br/>(immediately if the visible slide changed)
```

- **Publish on write:** publish, unpublish, rollback and archive bump the property `contentVersion` and push
  `content.updated` to `property:{id}`. Screen edits and unpairing push to `screen:{id}`. CMS users receive a separate
  `admin:property:{id}` feed, and the Screens page updates live.
- **Scoped tokens:** `/api/realtime/token` returns a signed, subscribe-only Ably token request covering only the
  screen's own property, zone and screen channels, valid for 1 h. Renewal goes back through the device token, so an
  unpaired screen can't renew. The Ably secret never leaves the server.
- **Self-healing:** screens re-sync on any realtime event, on reconnect, when the network comes back, when the app
  returns to the foreground, and every 60 s. Every sync is a conditional GET, so a missed event delays an update by at
  most 60 s and never loses it.
- **Offline-first:** the last manifest is kept in MMKV and all media in the app's documents folder. Each file is
  downloaded to a temp file and then moved into place, with LRU eviction under a 3 GB / 40 %-of-free-space budget.
  With no internet, a screen keeps playing (and starts after a reboot) from its cache, showing a small "Offline" badge.
- **Without Ably** (`ABLY_API_KEY` unset), everything still works: screens fall back to the 60 s sync.

## Kiosk, health & remote control (Phase 5)

- **Boot:** the player is a HOME launcher (plus LEANBACK for Android TV) and has a `BOOT_COMPLETED` receiver, so
  power-on goes straight to playback. All native changes are made through `apps/player/plugins` and the local Expo
  module `apps/player/modules/pulse-kiosk` (Kotlin), so they are prebuild-safe.
- **Kiosk:** lock-task mode once provisioned as device owner. It is turned on per screen in the CMS. See
  [docs/screen-setup.md](docs/screen-setup.md).
- **Crash recovery:** a native handler relaunches the app about 2 s after a crash, backing off to 2 min if it crashes
  5+ times in 10 min. A React error boundary recovers render errors.
- **Heartbeat (60 s):** reports versions, uptime, storage, media cache, memory, network and LAN IP, kiosk state,
  realtime state and the last error. It is stored as a 14-day time series, and the screen dialog shows a 24 h memory
  trend for leak checks.
- **Remote commands:** refresh, identify, diagnostics, clear cache, reload app and check update. Each is pushed over
  realtime and also returned by the heartbeat. Screens skip duplicates, acknowledge each command, and commands expire
  after 1 h. Everything is audited.
- **Maintenance menu:** ↑↑↓↓←→←→ on the remote, or 5 taps top-left. It is unlocked by the property PIN, which is
  verified offline against a salted hash that is only ever sent to paired devices.

## Updates & releases (Phase 6)

- **OTA (EAS Update)** on channels `preview` / `production`, gated by native fingerprint. Screens check every 30 min
  and apply between slides overnight (01:00–05:00 property time), or immediately via the **Check update** command.
- **Sideload self-update:** the `sideload` APK checks `/api/app/latest` every 6 h and verifies the download's
  SHA-256 natively. It installs through `PackageInstaller`: silently on device-owner screens, otherwise only when
  asked (so an unattended lobby screen never gets stuck behind an install prompt). The Play `production` AAB has no
  install permission and no self-update.
- **Download page** (**CMS → Player app**, IT Manager+): release notes, checksums, 30-minute signed QR links for
  installing on a screen, mandatory/withdraw controls, and manual upload. APKs live in a **private** S3-compatible
  bucket (AWS S3, Lightsail, R2) behind presigned URLs.
- **CI:** pushing a `player-vX.Y.Z` tag builds the signed APK on EAS, uploads it and registers it. The **Player OTA
  update** workflow publishes JS updates. Setup and runbook: [docs/releases-and-updates.md](docs/releases-and-updates.md).

## Roles

| Capability                                                | Super Admin |           IT Manager            | Content Editor | Viewer |
| --------------------------------------------------------- | :---------: | :-----------------------------: | :------------: | :----: |
| Properties & global settings                              |     ✅      |                —                |       —        |   —    |
| Users                                                     |  all roles  | Editor/Viewer in own properties |       —        |   —    |
| Zones                                                     |     ✅      |         own properties          |       —        |   —    |
| Content (events, promos, forex, playlists, media, venues) |     ✅      |               ✅                |       ✅       |  read  |
| Screens: pair, assign, commands                           |     ✅      |               ✅                |      read      |  read  |
| APK releases                                              |     ✅      |               ✅                |       —        |   —    |
| Audit log view/export                                     |     all     |         own properties          |       —        |   —    |

## Hosting

The CMS runs on either platform:

- **Vercel:** default build. Commercial use requires the Pro plan.
- **AWS Lightsail:** build with `NEXT_OUTPUT=standalone` and run behind nginx. Deployment docs arrive in Phase 7.
