# Acceptance review

Each acceptance criterion from the project brief: how the system meets it, what proves it today, and what still has
to be checked on real hardware or with live services.

**Status key:**

- ✅ verified by automated tests
- 🟡 built and verified as far as possible without the device or account; the procedure below completes it
- ⬜ needs an external setup step first

| #   | Criterion                                                                  | Status |
| --- | -------------------------------------------------------------------------- | :----: |
| 1   | CMS publish updates every assigned screen in ≤ 2 s                         |   🟡   |
| 2   | A screen offline during an update catches up ≤ 60 s after reconnecting     |   🟡   |
| 3   | No internet: content keeps playing from cache                              |   🟡   |
| 4   | Power-cycling boots straight into the player                               |   🟡   |
| 5   | A crash auto-recovers within seconds                                       |   🟡   |
| 6   | OTA reaches screens without reinstalling; a new APK installs via Chrome    |   ⬜   |
| 7   | A Content Editor can't reach user management or another property's content |   ✅   |
| 8   | Every change and command is in the audit log                               |   ✅   |
| 9   | 72 h continuous play without memory growth or crashes                      |   🟡   |

## 1. Publish → screens in ≤ 2 s

**How:**

- **Publish** writes to MongoDB, bumps `contentVersion` and publishes `content.updated` to Ably (REST, 3 s timeout)
  before the HTTP response returns.
- Screens subscribe with scoped tokens, then do a conditional `GET /api/player/manifest`.
- The new content is swapped in at the next slide boundary, or immediately if the slide on screen changed.

**Proven by tests:**

- `apps/admin/test/realtime-events.test.ts`: every publish, unpublish, rollback and screen change publishes the right
  event to the right channels.
- `e2e/publish-flow.spec.ts`: a draft never reaches the manifest, while a publish does, with a higher
  `contentVersion`.
- `packages/player-ui/test`: rotation hot-swap rules.

**Still to check:** the real end-to-end latency needs an Ably key and a screen.

1. Set `ABLY_API_KEY` on the CMS and pair a screen.
2. Put the CMS and the screen side by side. Publish a promotion title change and time it with a stopwatch; repeat 10
   times. **Pass:** every update appears in ≤ 2 s.
3. The screen dialog should show **Realtime: connected**. If it shows `polling`, check outbound access to `*.ably.io`
   on port 443 from the hotel network.

## 2. Offline during an update → current within 60 s of reconnecting

**How:** the player re-syncs as soon as Android reports the network is back (`expo-network` listener), on every
realtime reconnect, on foregrounding, and every 60 s. Each heartbeat also compares `contentVersion` and forces a sync
if the screen is behind.

**Proven by tests:** `apps/player/test/player-logic.test.ts` (manifest diffing and scheduling),
`apps/admin/test/device-ops.test.ts` (heartbeat returns the server `contentVersion`), and the `304`/ETag paths in
`apps/admin/test/player.test.ts`.

**Still to check:**

1. Unplug the screen's network.
2. Publish a change.
3. Reconnect, and start a stopwatch. **Pass:** the change shows in ≤ 60 s. Typically it shows in a few seconds.

## 3. No internet → keeps playing

**How:** the last manifest is kept in MMKV. Media is downloaded ahead of time to app storage (atomic writes, LRU
budget). Playback only ever uses cached files. An "Offline" badge shows. A reboot with no network starts from the
cache.

**Proven by tests:** `apps/player/test/cache-plan.test.ts` (what to download, keep and evict).

**Still to check:**

1. Let the screen play for a full loop.
2. Disconnect the network for 1 h, and reboot it once while offline. **Pass:** all slides keep playing, including
   videos.

## 4. Power-cycle → straight into the player

**How:** the app declares `HOME` and `DEFAULT` (and `LEANBACK_LAUNCHER` for TV) on its main activity and has a
`BOOT_COMPLETED` receiver, all through the config plugin and the `pulse-kiosk` Expo module. Kiosk mode uses lock task
when the app is device owner.

**Proven so far:** `expo prebuild` output was inspected for both variants (launcher categories, receivers,
lock-task mode, ARM-only ABIs). The Kotlin module has **not yet been compiled**, because there was no Android SDK in
the build environment. The first EAS build compiles it.

**Still to check, after the first EAS build:**

1. Install the APK, set the player as home app and pair the screen ([screen-setup.md](screen-setup.md)).
2. Pull the power, wait 10 s and restore it, three times. **Pass:** each time the player is on screen with no taps.

## 5. Crash → recovers within seconds

**How:**

- A native uncaught-exception handler schedules a relaunch about 2 s later. It backs off to 2 min if the app crashes
  5 or more times in 10 min.
- JS render errors hit the error boundary, which retries after 10 s.
- Both are reported to Sentry when it is configured, and in the next heartbeat (`lastError`).

**Still to check:**

1. In the CMS, send **Reload app**. **Pass:** playback is back in under 10 s.
2. Force a crash. With USB debugging on, run `adb shell am crash com.pulsedigitalsignage.player`. **Pass:** playback
   is back in under 10 s.

## 6. OTA without reinstalling; a new APK via Chrome

**How:**

- EAS Update on channel `production` (fingerprint runtime version). Screens check every 30 min and apply between
  slides overnight. **Check update** applies an update at the next slide.
- The sideload APK checks `/api/app/latest` every 6 h, verifies SHA-256 and installs through `PackageInstaller`.
- New screens install from **CMS → Player app** with a 30-minute QR link.

**Proven by tests:**

- `apps/player/test/update-policy.test.ts` (when to apply or install, check throttling).
- `apps/player/test/app-config.test.ts` (sideload vs. Play permissions).
- `apps/admin/test/releases.test.ts` (upload, register, signed links, latest-release rules, withdraw).
- The download page was exercised in a browser during Phase 6.

**Needs first:** Expo/EAS project, signing key, APK bucket and GitHub secrets
([releases-and-updates.md](releases-and-updates.md#one-time-setup)). Then:

1. Push `player-v1.0.0`, install the APK on a screen via the QR link, and pair it.
2. Run **Player OTA update** with a visible change (for example a footer colour), then press **Check update** on the
   screen. **Pass:** the change appears without reinstalling.
3. Push `player-v1.0.1` and mark it **mandatory**. **Pass:** the screen installs it (silently when it is device
   owner, otherwise after one tap).

## 7. Content Editor restrictions ✅

**How:** every API route goes through `route({ permission, propertyParam })`. Another property's resources return 404. The UI hides what a role can't use, but the server enforces it.

**Proven by tests:**

- `apps/admin/test/rbac-routes.test.ts` covers every role at the API level: user management, audit, zones and
  properties, and other properties' content. `releases.test.ts` covers who may manage APK releases.
- `e2e/rbac.spec.ts` checks in the browser: no **Users** link, `/users` returns 404, `/api/users` returns 403, and
  another property's promotions return 404.

## 8. Every change and command audited ✅

**How:** every create, update, delete, publish, unpublish, rollback, sign-in (including failures), lockout, user
change, screen pairing/edit/unpair, remote command and its acknowledgement, release action, export and retention run
writes an audit entry. Each entry records actor, action, entity, a redacted before/after diff, request id and
pseudonymised IP.

**Proven by tests:** `apps/admin/test/audit.test.ts`, `users-flow.test.ts`, `content.test.ts`, `device-ops.test.ts`
(commands and acks), `releases.test.ts` and `retention.test.ts`. End to end, `e2e/publish-flow.spec.ts` finds the
editor's publish in the audit log.

## 9. 72-hour soak: no memory growth or crashes

**How:**

- Media playback is bounded: each video player is released when its slide leaves the screen (expo-video hook
  lifecycle), and images are decoded from disk-cached, size-limited renditions.
- Timers and listeners are cleaned up on every hook, and caches have fixed budgets.
- The heartbeat records app memory, available memory, free storage and app uptime every minute, for 14 days.

**Still to check, on the production hardware (HiDPT Hi3751V352, Android 9):**

1. Pair a screen to a playlist representative of real use: at least 2 videos, images, events board and forex board.
   Don't publish OTA updates during the test, since applying one restarts the app.
2. Leave it for **72 hours**. Publish a few content changes during that time, as staff would.
3. Then open the screen in **Screens** and read:
   - **Uptime** (app). **Pass:** ≥ 72 h, meaning no crash or restart.
   - **App memory trend.** The 72 h series is available from
     `GET /api/properties/{pid}/screens/{sid}/heartbeats?hours=72` (signed in as IT Manager). **Pass:** after the
     first hour, app memory stays within ±15 % with no steady upward slope.
4. Check Sentry for the screen's `screen_id` tag. **Pass:** no crash events.

## Deliverables

| Deliverable                                                    | Status                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Monorepo: CMS + API, player, shared packages                   | ✅ on branch `v2`                                                                      |
| Deployed to Vercel/Lightsail, wired to Atlas, Ably, storage    | ⬜ needs accounts. Guide: [deployment.md](deployment.md)                               |
| Signed sideload APK and download page                          | Download page ✅. APK ⬜ needs EAS setup                                               |
| AAB profile ready for Play                                     | ✅ `production` profile. Checklist: [play-store-readiness.md](play-store-readiness.md) |
| README (setup, scripts, architecture, realtime diagram)        | ✅                                                                                     |
| Deployment guide, screen setup guide, Play readiness checklist | ✅                                                                                     |
| IT staff guide with screenshots                                | ✅ [user-guide](user-guide/README.md)                                                  |
| CI: lint, typecheck, unit tests, E2E; EAS build on tags        | ✅ (first EAS run needs secrets)                                                       |
| Sentry in CMS and player; structured logging                   | ✅ (enabled by setting DSNs)                                                           |

## Deliberate differences from the brief

These were agreed during the project, or are limits worth knowing about:

- **No e-mail.** Invites and password resets are one-time links that an admin copies (agreed at the start). The
  invite flow can send e-mail later without schema changes.
- **Forex is manual only** (agreed). There is no automatic feed.
- **Media on Cloudinary**, as the brief allowed, and **APKs in an S3-compatible bucket** (not Vercel Blob), so the CMS
  isn't tied to Vercel.
- **Weather widget not built.** The clock slide shows the time and date only. Adding weather needs a provider and
  each property's coordinates. MET Norway's API is free for commercial use with attribution. The setting already
  exists in the data model; its toggle is hidden until then.
- **Brand themes are placeholders.** `packages/ui-tokens` has neutral colours and fonts for voco and Argyle until the
  official brand assets (IHG/voco guidelines, logos, fonts) are supplied.
- **Screen hardware facts unknown.** The app targets Android TV and plain Android, both ARM ABIs and both
  orientations. Everything in sections 4, 5 and 9 must be run on the HiDPT Hi3751V352 boards before roll-out.
