# Google Play readiness checklist

The project already builds a Play-ready **AAB** (`eas build -p android --profile production`). This checklist covers
everything else Play needs. Tick items off in order: some of them, like the signing key decision, can't be undone
later.

## 1. Build and binary

| ✓   | Item                                                  | Status in the repo                                                                                                                                                    |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ☐   | **Android App Bundle**, not APK                       | `production` profile → `buildType: app-bundle` ([eas.json](../apps/player/eas.json))                                                                                  |
| ☐   | **Target API level** meets Play's current requirement | `targetSdkVersion 36`, `minSdk 24` (Expo SDK 58). Recheck the [requirement](https://developer.android.com/google/play/requirements/target-sdk) before each submission |
| ☐   | **No `REQUEST_INSTALL_PACKAGES`**                     | Stripped from the production variant (`blockedPermissions`), and self-update is disabled. Covered by `apps/player/test/app-config.test.ts`                            |
| ☐   | Only the permissions the app uses                     | `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`. Camera, microphone, storage, overlay and vibrate are explicitly blocked                    |
| ☐   | 64-bit native code                                    | `arm64-v8a` + `armeabi-v7a`                                                                                                                                           |
| ☐   | Version code increases                                | EAS remote versioning (`appVersionSource: remote`, `autoIncrement`). Sideload and Play builds share one counter                                                       |
| ☐   | Package name final                                    | `com.pulsedigitalsignage.player`. It can never change once published                                                                                                  |

## 2. App signing: decide before the first upload ⚠️

Screens already running the **sideloaded** APK are signed with the EAS upload key. Android only installs an update
signed with the same key.

- **Recommended: keep one key.** Download the keystore from **expo.dev → Project → Credentials → Android → Download**.
  On the first Play upload, choose **Play App Signing → Use a different key / Export and upload a key from Java
  keystore**, and upload that same key. Sideloaded screens can then move to Play updates without reinstalling.
- If you let Google generate a new app-signing key instead, every sideloaded screen must be **uninstalled and paired
  again** to switch to the Play version.

Store the keystore and its passwords in the password manager. Losing them means a new package name.

## 3. Store listing

| ✓   | Item                                                  | Notes                                                                                                                                                    |
| --- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ☐   | App name                                              | "Pulse Signage Player"                                                                                                                                   |
| ☐   | Short description (≤ 80 chars)                        | "Digital signage player for screens managed in Pulse Digital Signage Solutions."                                                                         |
| ☐   | Full description                                      | What it does, that it needs a Pulse CMS account to pair, and that it is for business displays                                                            |
| ☐   | App icon 512×512 and feature graphic 1024×500         | Generate from `apps/player/assets` (`node apps/player/scripts/generate-assets.mjs` makes the in-app sizes)                                               |
| ☐   | Phone/tablet screenshots (2+)                         | Landscape slides from the CMS **Live preview** at 1920×1080                                                                                              |
| ☐   | **Android TV**: TV banner 1280×720 and TV screenshots | Banner source: `apps/player/assets/tv-banner.png`. TV apps get an extra quality review; see §6                                                           |
| ☐   | Category                                              | Business                                                                                                                                                 |
| ☐   | Contact e-mail                                        | IT / DPO address                                                                                                                                         |
| ☐   | **Privacy policy URL**                                | `https://cms.yourdomain/privacy`. Public, generated from the running retention settings. Set `PRIVACY_CONTROLLER_NAME` and `PRIVACY_CONTACT_EMAIL` first |

## 4. App content declarations (Play Console → Policy → App content)

| ✓   | Declaration                      | Answer                                                                                                                                                                                                                                                                             |
| --- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ☐   | Privacy policy                   | URL above                                                                                                                                                                                                                                                                          |
| ☐   | Ads                              | No ads                                                                                                                                                                                                                                                                             |
| ☐   | **App access**                   | "All functionality requires pairing with a Pulse CMS." Give reviewers a **staging CMS account** (Viewer is enough to see the preview, IT Manager to pair) and these steps: open the app, note the 6-digit code, sign in at the staging CMS → Screens → Pair screen, enter the code |
| ☐   | Content rating                   | IARC questionnaire: utility/business app, no user-generated content shown to the public, no violence. Expected rating: Everyone                                                                                                                                                    |
| ☐   | Target audience                  | 18+ only (business tool). Not designed for children                                                                                                                                                                                                                                |
| ☐   | News app                         | No                                                                                                                                                                                                                                                                                 |
| ☐   | Financial features               | "My app doesn't provide financial features". The forex board only displays rates the hotel sets                                                                                                                                                                                    |
| ☐   | Health                           | No                                                                                                                                                                                                                                                                                 |
| ☐   | Government app                   | No                                                                                                                                                                                                                                                                                 |
| ☐   | **Data safety**                  | See §5                                                                                                                                                                                                                                                                             |
| ☐   | **Device administrator / kiosk** | See §6                                                                                                                                                                                                                                                                             |

## 5. Data safety form

The player collects no data about people. It does send device data to the operator's own server, and crash reports
to Sentry if enabled.

| Question                                                                                     | Answer                                                                                                                |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Does your app collect or share user data?                                                    | **Yes** (device data)                                                                                                 |
| Is all data encrypted in transit?                                                            | **Yes** (HTTPS / TLS only)                                                                                            |
| Can users request deletion?                                                                  | **Yes**. Unpairing a screen revokes it, and its IP addresses are erased after 30 days. Requests go to the DPO contact |
| **App info and performance → Crash logs**                                                    | Collected, not shared. Purpose: App functionality. Only if `EXPO_PUBLIC_SENTRY_DSN` is set                            |
| **App info and performance → Diagnostics**                                                   | Collected, not shared. Purpose: App functionality (heartbeat: memory, storage, uptime, versions)                      |
| **Device or other IDs**                                                                      | Collected, not shared. Purpose: App functionality (the server-issued screen ID and pairing token)                     |
| Location                                                                                     | **Not collected**. IP addresses are used only to show IT staff where a screen connects from, never to derive location |
| Personal info, financial info, messages, photos, audio, contacts, app activity, web browsing | Not collected                                                                                                         |

"Not shared" is correct: Sentry, MongoDB Atlas and Ably act as **service providers** (processors), which Play's
definition excludes from "sharing".

## 6. Policy risks to prepare for

1. **Device admin / lock task (kiosk mode).** The app has a `DeviceAdminReceiver` so it can be made **device owner**
   (via `adb`) for lock-task kiosk mode. Play allows this for dedicated-device apps, but reviewers may ask why.
   Prepare this answer:
   > "The app is a digital signage player for dedicated business displays. Device administration is used only when the
   > operator provisions the device as a dedicated device (device owner via adb) to keep the display locked to the
   > signage app. The app never requests device admin from a user at runtime."
   - If Play rejects this anyway, the production variant can drop the receiver with a variant check in
     `plugins/with-signage-launcher.js`. Kiosk mode would then be available on sideloaded screens only.
2. **HOME launcher category.** Declaring `category.HOME` is allowed. The app never forces itself as default; the user
   chooses it in Android settings.
3. **Android TV quality** ([guidelines](https://developer.android.com/docs/quality-guidelines/tv-app-quality)):
   - Leanback launcher entry and TV banner: provided by `@react-native-tvos/config-tv`.
   - `touchscreen` not required: also from config-tv.
   - Everything usable with a D-pad: the pairing screen has no interaction, and the maintenance menu is D-pad
     focusable.
4. **Background auto-start.** Starting on `BOOT_COMPLETED` is permitted for launcher/kiosk apps. The app shows a
   full-screen activity, not a background service.

## 7. Release process on Play

```bash
cd apps/player
eas build -p android --profile production          # signed AAB
eas submit -p android --profile production         # to the internal testing track, as a draft
```

1. **Internal testing:** install on one screen of each model through the Play Store, and run the
   [screen setup](screen-setup.md) checks (boot, pairing, kiosk, offline, crash recovery).
2. **Closed testing:** new personal developer accounts must run a closed test with at least 12 testers for 14 days
   before production access. Organisation accounts are exempt. Register as an organisation with a D-U-N-S number.
3. **Production** with a staged rollout (for example 20 % → 100 %).
4. OTA updates continue on the `production` channel for Play builds, exactly as for sideloaded builds. Native changes
   need a new AAB, since Play builds can't self-update.

## 8. After approval

- Keep publishing sideload APKs from the same tag until every screen has moved to Play. Both builds use the same
  package and key (§2).
- To move a screen to Play, open the Play listing on the screen and tap **Update**.
- Then **withdraw** old sideload releases in **CMS → Player app**, so screens stop being offered APK updates.
