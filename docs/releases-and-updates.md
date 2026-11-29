# Player releases & updates

The player updates in two ways:

| Layer                | What changes                                  | How it reaches screens                                          | Rollout                                                                                                                                                                                                         |
| -------------------- | --------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **OTA (EAS Update)** | JS/UI: templates, logic, fixes                | `Player OTA update` workflow → channel `preview` / `production` | Screens check every 30 min, download in the background, and reload between slides **overnight (01:00–05:00 property time)**. The CMS "Check update" command applies it right away                               |
| **APK (sideload)**   | Native: Expo SDK, native modules, permissions | Tag `player-vX.Y.Z` → `Player sideload release` workflow        | Screens check every 6 h. Device-owner (kiosk) screens install silently overnight. Other screens install only on "Check update" or a mandatory release, because Android shows an install prompt that needs a tap |

OTA updates only reach binaries with the same **native fingerprint** (`runtimeVersion: fingerprint`), so a JS update
can never land on an incompatible APK.

## Build variants (`apps/player/eas.json`)

| Profile       | Output                       | Package                              | Self-update                              | OTA channel  |
| ------------- | ---------------------------- | ------------------------------------ | ---------------------------------------- | ------------ |
| `development` | APK (dev client)             | `com.pulsedigitalsignage.player.dev` | —                                        | off          |
| `preview`     | signed APK                   | `com.pulsedigitalsignage.player`     | ✅                                       | `preview`    |
| `sideload`    | signed APK                   | `com.pulsedigitalsignage.player`     | ✅                                       | `production` |
| `production`  | signed **AAB** (Google Play) | `com.pulsedigitalsignage.player`     | ❌ (`REQUEST_INSTALL_PACKAGES` stripped) | `production` |

## One-time setup

### 1. Expo / EAS

```bash
npm i -g eas-cli
cd apps/player
eas login
eas init                      # creates the EAS project → note the projectId (and your account name)
# The app config reads these from the environment, locally and on EAS build servers:
eas env:create --environment production --environment preview --environment development --name EAS_PROJECT_ID --value <projectId> --visibility plaintext
eas env:create --environment production --environment preview --environment development --name EAS_OWNER --value <account> --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://cms.yourdomain --visibility plaintext
eas env:create --environment preview    --name EXPO_PUBLIC_API_URL --value https://cms-staging.yourdomain --visibility plaintext
eas credentials -p android    # let EAS generate and store the upload keystore (never commit it)
```

Optional crash reporting (Sentry project `pulse-player`). Set all four, or none: with `SENTRY_ORG` and
`SENTRY_PROJECT` set, the build uploads source maps and fails without the token.

```bash
eas env:create --environment production --name EXPO_PUBLIC_SENTRY_DSN --value https://...ingest.sentry.io/... --visibility plaintext
eas env:create --environment production --name SENTRY_ORG --value <org-slug> --visibility plaintext
eas env:create --environment production --name SENTRY_PROJECT --value pulse-player --visibility plaintext
eas env:create --environment production --name SENTRY_AUTH_TOKEN --value <token> --visibility secret
```

Back up the keystore from **expo.dev → Credentials** and keep it in your password manager. Every future update must be
signed with the same key.

### 2. APK bucket (S3-compatible, private)

- **AWS Lightsail:** Storage → Create bucket (private), then create an access key with read/write to that bucket only.
- **AWS S3:** a private bucket plus an IAM user limited to `s3:PutObject`, `s3:GetObject` and `s3:HeadObject` on
  `arn:aws:s3:::<bucket>/player/apk/*`.
- **Cloudflare R2:** a bucket plus an API token scoped to it. Set `S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com`.

Set the `S3_*` variables on the CMS (see `apps/admin/.env.example`).

For **manual uploads from the CMS page**, the bucket also needs CORS allowing `PUT` from your CMS origin:

```json
[
  {
    "AllowedOrigins": ["https://cms.yourdomain"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3000
  }
]
```

### 3. GitHub

| Kind     | Name                   | Value                                                     |
| -------- | ---------------------- | --------------------------------------------------------- |
| Secret   | `EXPO_TOKEN`           | expo.dev → Account → Access tokens                        |
| Secret   | `RELEASE_UPLOAD_TOKEN` | same value as the CMS env var (`openssl rand -base64 48`) |
| Variable | `EAS_PROJECT_ID`       | from `eas init`                                           |
| Variable | `EAS_OWNER`            | your Expo account / organisation                          |
| Variable | `CMS_URL`              | `https://cms.yourdomain`                                  |

Create GitHub **environments** `preview` and `production`, and add required reviewers to `production` if you want a
second pair of eyes before anything reaches screens.

## Releasing a new APK

```bash
git tag -a player-v1.1.0 -m "Faster boot on Android 9; fixes forex rounding"
git push origin player-v1.1.0
```

The workflow then:

1. Runs the player tests.
2. Builds a signed sideload APK on EAS (version code auto-incremented).
3. Uploads it to the bucket and registers it in the CMS. The tag message becomes the release notes.

Then:

- The release appears under **CMS → Player app**, with its QR code for new installs.
- Screens pick it up within 6 hours.
- To push it faster, run the workflow manually with **Mandatory** ticked, or use **Mark mandatory** on the page.
- To pull a bad release, **Withdraw** it. Screens stop being offered it immediately.

Bump `VERSION` in `apps/player/app.config.ts` for every native release.

## Shipping an OTA update

**Actions → Player OTA update → Run workflow**: pick `preview` (test screens) or `production`, and describe the change.
To push it to a screen immediately, use **Screens → Check update**.

## Play Store

```bash
cd apps/player
eas build -p android --profile production   # AAB
eas submit -p android --profile production  # to the internal track as a draft
```

The production build has no self-update and no install permission, and receives OTA updates on `production` like
every other build. See the [Play readiness checklist](play-store-readiness.md) for the policy items.
