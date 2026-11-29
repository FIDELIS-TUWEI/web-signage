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
