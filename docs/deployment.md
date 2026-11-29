# Deployment guide

The CMS and API are one Next.js app (`apps/admin`). The same code runs on **Vercel** or as a **Docker container** on
AWS Lightsail (or any Docker host). Nothing in the code is tied to either platform.

```
 Screens (player app) ──HTTPS──▶ CMS + API (Vercel or Lightsail) ──▶ MongoDB Atlas
        ▲                              │  │  │
        └──── Ably (realtime push) ◀───┘  │  └──▶ Cloudinary (images and videos)
                                          └─────▶ S3-compatible bucket (player APKs)
                         Sentry (errors, optional) ◀── CMS, API and screens
```

## 1. Services to create first

| Service               | What to create                                                                                                                                                                                                                            | Environment variables                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **MongoDB Atlas**     | An M10+ cluster for production (M0 is fine for a trial), in the region closest to the hosting. A database user with `readWrite` on one database only. **Network access:** see the note below. Turn on Atlas backups (continuous on M10+). | `MONGODB_URI`, `MONGODB_DB`                                                   |
| **Ably**              | One app per environment. One API key with _publish_ and _subscribe_ capabilities. The key stays on the server; screens get short-lived, subscribe-only tokens.                                                                            | `ABLY_API_KEY`                                                                |
| **Cloudinary**        | A product environment. Settings → API Keys.                                                                                                                                                                                               | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`        |
| **APK bucket**        | A private S3, Lightsail or R2 bucket. See [releases-and-updates.md](releases-and-updates.md#2-apk-bucket-s3-compatible-private).                                                                                                          | `S3_*`, `RELEASE_UPLOAD_TOKEN`                                                |
| **Sentry** (optional) | Two projects: `pulse-cms` (Next.js) and `pulse-player` (React Native). An auth token with `project:releases` and `org:read` for source maps.                                                                                              | `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` |
| **Expo / EAS**        | See [releases-and-updates.md](releases-and-updates.md#1-expo--eas).                                                                                                                                                                       | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SENTRY_DSN` (EAS environment variables)   |

Weather needs no account: the CMS uses MET Norway's free API. Set each hotel's location in **Settings → Weather**,
and optionally `WEATHER_USER_AGENT` (app name plus a contact) so MET can reach you about your traffic.

For a first test deployment, [vercel-quickstart.md](vercel-quickstart.md) is the short version of this guide.

Every variable is documented in [`apps/admin/.env.example`](../apps/admin/.env.example). Generate the secrets with:

```bash
openssl rand -base64 48   # AUTH_SECRET, RELEASE_UPLOAD_TOKEN, CRON_SECRET
openssl rand -base64 32   # AUTH_ENCRYPTION_KEY (exactly 32 bytes; never change it after go-live, or TOTP stops working)
```

> **Atlas network access.** Vercel and Lightsail container services have no fixed outbound IP. Either allow
> `0.0.0.0/0` and rely on a strong, unique database password and TLS (Atlas always uses TLS), or use a Lightsail
> _instance_ with a static IP (option B below) and allow only that IP.

Set the privacy-notice details too: `PRIVACY_CONTROLLER_NAME` (the hotel company) and `PRIVACY_CONTACT_EMAIL` (the
DPO). They appear on `/privacy`, which is also the privacy-policy URL for the Play listing.

## 2a. Vercel

1. **Add New → Project**, import the GitHub repository.
2. Set **Root Directory** to `apps/admin`. Vercel detects Next.js and pnpm; leave the build settings as they are.
3. **Settings → Environment Variables:** add the variables from step 1 for **Production**. Use separate values (and
   ideally a separate Atlas database and Ably app) for **Preview**. Leave `NEXT_OUTPUT` empty.
   - `APP_URL` = `https://cms.yourdomain`.
   - `TRUSTED_PROXY_HOPS` = `1`.
   - `CRON_SECRET`: Vercel sends it to the cron job automatically.
4. **Settings → Domains:** add `cms.yourdomain`.
5. Deploy. Each pull request gets its own **preview deployment** automatically. Preview deployments sit behind Vercel
   Authentication by default; keep that on.
6. **Cron:** [`apps/admin/vercel.json`](../apps/admin/vercel.json) runs `/api/cron/retention` daily at 00:30 Nairobi
   time. This works on the Hobby plan, which allows daily jobs.

Plan notes:

- Hobby is for non-commercial use only. A hotel CMS is commercial, so either use **Pro** or move to Lightsail.
- Function duration limits don't matter here: every route answers in well under 10 s, and the retention job sets
  `maxDuration = 60`.

## 2b. AWS Lightsail (Docker)

The image is built from [`apps/admin/Dockerfile`](../apps/admin/Dockerfile). It contains only the standalone Next
server (about 90 MB of app files on `node:22-alpine`), runs as a non-root user and has a health check on
`/api/health`.

```bash
# from the repository root
docker build -f apps/admin/Dockerfile -t pulse-cms:$(git rev-parse --short HEAD) \
  --build-arg NEXT_PUBLIC_SENTRY_DSN="https://...ingest.sentry.io/..." \
  --secret id=sentry,env=SENTRY_AUTH_TOKEN \
  .
```

`NEXT_PUBLIC_*` values are baked into the browser bundle at build time, so pass them as build arguments. Everything
else is runtime configuration.

### Option A: Lightsail container service (managed HTTPS, no servers to patch)

1. Lightsail → **Containers → Create container service**, power **Micro** (1 GB) or larger, scale 1. Use 2 for
   zero-downtime deploys.
2. Push the image:
   ```bash
   aws lightsail push-container-image --service-name pulse-cms --label cms --image pulse-cms:<tag>
   ```
3. **Create deployment:**
   - Image: the pushed one (`:pulse-cms.cms.N`). Port: `3000` (HTTP).
   - Environment: every runtime variable from step 1, plus `TRUSTED_PROXY_HOPS=1`.
   - Public endpoint: the container, with health check path `/api/health`.
4. **Custom domains:** attach a certificate for `cms.yourdomain` and point the DNS CNAME at the service.
5. **Cron:** Lightsail has no scheduler. Use the [`Scheduled jobs`](../.github/workflows/cron.yml) GitHub workflow:
   - Set the repository variable `CRON_VIA_GITHUB=true`.
   - Add the secret `CRON_SECRET`, using the same value as the container's.
   - `CMS_URL` is already set for releases.

### Option B: Lightsail instance (static IP, cheapest)

1. Create an Ubuntu 24.04 instance (2 GB). Attach a **static IP** and allow only that IP in Atlas.
2. Install Docker and Caddy, which handles HTTPS automatically:
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo apt install -y caddy
   ```
3. Put the runtime variables in `/etc/pulse/cms.env` (`chmod 600`), then start the container:
   ```bash
   docker run -d --name pulse-cms --restart unless-stopped --env-file /etc/pulse/cms.env \
     -p 127.0.0.1:3000:3000 pulse-cms:<tag>
   ```
4. Create `/etc/caddy/Caddyfile`, then run `sudo systemctl reload caddy`:
   ```
   cms.yourdomain {
     reverse_proxy 127.0.0.1:3000
   }
   ```
5. Set `TRUSTED_PROXY_HOPS=1` (Caddy is the one proxy).
6. Add a daily cron with `crontab -e`:
   ```
   30 0 * * * curl -fsS -H "Authorization: Bearer $(grep ^CRON_SECRET= /etc/pulse/cms.env | cut -d= -f2-)" https://cms.yourdomain/api/cron/retention > /dev/null
   ```
7. Turn on Lightsail automatic snapshots for the instance.

## 3. First run

From a workstation, with `apps/admin/.env.local` pointing at the production database:

```bash
pnpm install
SEED_SUPER_ADMIN_EMAIL=you@hotel.example SEED_SUPER_ADMIN_PASSWORD='a long passphrase' pnpm seed
```

- In production the seed creates the indexes, both properties with their zones and venues, and the first Super Admin.
  It creates no demo users unless `SEED_DEMO_PASSWORD` is set and `NODE_ENV` isn't `production`.
- It is safe to run again.

Then:

1. Sign in, turn on two-factor authentication (**Account**) and invite the IT team (**Users → Invite**, copy the link).
2. **Settings:** check the property names, timezones and zones, and set the **maintenance PIN**.
3. Publish the first player release ([releases-and-updates.md](releases-and-updates.md)), then set up the screens
   ([screen-setup.md](screen-setup.md)).

## 4. After every deploy

| Check            | How                                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| App is up        | `curl https://cms.yourdomain/api/health` returns `{"status":"ok","db":"up"}`                                        |
| Security headers | `curl -sI https://cms.yourdomain/login` shows `content-security-policy` with a `nonce-` and `x-frame-options: DENY` |
| Realtime         | **Screens**: the screens are online; editing a promotion updates a screen within about 2 s                          |
| Errors           | Sentry has no new issues                                                                                            |
| Cron             | Next day: **Audit log** has a `system.retention` entry                                                              |

## 5. Monitoring and logs

- **Logs:** one JSON line per event, with `level`, `msg` and `requestId`. Vercel → Logs; Lightsail → container
  service → Logs (or `docker logs pulse-cms`). Every API response carries an `x-request-id` header for matching
  errors.
- **Errors:** CMS server errors, browser errors and player crashes (JS and native) go to Sentry when the DSNs are set.
  IP addresses, cookies, request bodies and email addresses are removed before sending
  ([`src/lib/sentry-options.ts`](../apps/admin/src/lib/sentry-options.ts)).
- **Uptime:** point an uptime monitor (Better Stack, UptimeRobot) at `/api/health`.
- **Screens:** the CMS dashboard shows online/offline status. A screen counts as offline when no heartbeat has arrived for
  2 minutes (one heartbeat a minute).

## 6. Rollback

- **Vercel:** Deployments → previous deployment → **Promote to Production**.
- **Lightsail container service:** Deployments → **Modify** the previous deployment, or redeploy the previous image
  label.
- **Lightsail instance:** `docker run` the previous tag.
- **Content:** each item has **Roll back to previous version** in its menu.
- **Player:** withdraw an APK release, or republish the previous OTA update
  ([releases-and-updates.md](releases-and-updates.md)).
