# Vercel quick-start (branch `v2`)

The shortest path from this repository to a working CMS on Vercel. For Lightsail, monitoring and the full reference,
see [deployment.md](deployment.md).

Time needed: about 45 minutes. You need accounts at GitHub (you have one), Vercel, MongoDB Atlas, Ably and
Cloudinary. All have free tiers that are enough for testing.

## 0. Make sure `v2` is on GitHub

```bash
git push origin v2
```

## 1. Database: MongoDB Atlas (10 min)

1. [cloud.mongodb.com](https://cloud.mongodb.com) → **Create** a cluster.
   - Testing: **M0 (free)**.
   - Production: M10+ with backups.
   - Region: **AWS Cape Town (af-south-1)** if it's offered for your tier, otherwise Frankfurt or Ireland.
2. **Database Access → Add user**: username `pulse`, a generated password, role **Read and write to any database**.
3. **Network Access → Add IP address → Allow access from anywhere** (`0.0.0.0/0`). Vercel has no fixed IP; the
   password and TLS protect the database.
4. **Connect → Drivers** → copy the connection string. Put the password in it, and add the database name `pulse`
   before the `?`:
   ```
   mongodb+srv://pulse:<password>@cluster0.xxxxx.mongodb.net/pulse?retryWrites=true&w=majority
   ```

## 2. Realtime: Ably (5 min)

Without Ably everything still works, but screens update within 60 s instead of about 2 s.

1. [ably.com](https://ably.com) → sign up → **Create app** (`pulse-signage`).
2. **API Keys** → copy the **Root** key (looks like `xVLyHw.A-pwh7:abc…`).

## 3. Images and videos: Cloudinary (5 min)

Without Cloudinary, uploads are disabled; the rest works.

1. [cloudinary.com](https://cloudinary.com) → sign up.
2. **Settings → API Keys** → note the **Cloud name**, **API key** and **API secret**.

## 4. Generate the secrets

In a terminal (Node is already installed):

```bash
node -e "const c=require('crypto');console.log('AUTH_SECRET='+c.randomBytes(48).toString('base64'));console.log('AUTH_ENCRYPTION_KEY='+c.randomBytes(32).toString('base64'));console.log('CRON_SECRET='+c.randomBytes(32).toString('base64url'))"
```

Keep the output in your password manager. Never change `AUTH_ENCRYPTION_KEY` after go-live, or two-factor sign-in
stops working for everyone.

## 5. Vercel project (10 min)

1. [vercel.com](https://vercel.com) → **Add New → Project** → import `FIDELIS-TUWEI/web-signage`.
2. **Root Directory:** `apps/admin`. Framework: **Next.js**, detected automatically. Leave the build and install
   settings alone, because `apps/admin/vercel.json` already sets them.
3. **Environment Variables:** paste the block below into the first field (Vercel splits it into variables) and fill
   in the values:

   ```env
   # ── Required ──
   MONGODB_URI=mongodb+srv://pulse:<password>@cluster0.xxxxx.mongodb.net/pulse?retryWrites=true&w=majority
   MONGODB_DB=pulse
   APP_URL=https://<your-project>.vercel.app
   AUTH_SECRET=<from step 4>
   AUTH_ENCRYPTION_KEY=<from step 4>
   CRON_SECRET=<from step 4>
   TRUSTED_PROXY_HOPS=1
   PRIVACY_CONTROLLER_NAME=<hotel company legal name>
   PRIVACY_CONTACT_EMAIL=<DPO e-mail>

   # ── Realtime and media (recommended) ──
   ABLY_API_KEY=<from step 2>
   CLOUDINARY_CLOUD_NAME=<from step 3>
   CLOUDINARY_API_KEY=<from step 3>
   CLOUDINARY_API_SECRET=<from step 3>

   # ── Optional ──
   AUDIT_RETENTION_DAYS=365
   LOG_LEVEL=info
   # WEATHER_USER_AGENT=PulseDigitalSignage/1.0 ict@yourhotel.example
   ```

   Don't set these:
   - `NEXT_OUTPUT`: Docker only.
   - `SEED_*`: the seed runs from your PC.
   - `S3_*` and `RELEASE_UPLOAD_TOKEN`: only needed when you publish APKs from the CMS; see
     [releases-and-updates.md](releases-and-updates.md).
   - Sentry: add it when you want error reports.

4. Press **Deploy**.
   - The first deployment builds the GitHub **default branch** (`main`). That's the old app, so this first build may
     fail. That's expected.
5. **Settings → Environments → Production → Branch Tracking** → set the branch to **`v2`** and save.
6. **Deployments → ⋯ → Create Deployment**, pick branch `v2`, then deploy. (Pushing to `v2` also deploys.)
7. **Settings → Functions → Function Region:** choose the region closest to your Atlas cluster, for example Cape Town
   (`cpt1`) or Frankfurt (`fra1`). The database is called on every request, so this matters more than closeness to
   Kenya.
8. When it's live, check that `APP_URL` matches the real address. If you add your own domain (**Settings →
   Domains**, e.g. `signage.yourhotel.co.ke`), set `APP_URL` to it, then redeploy.

Check that it's up: open `https://<your-project>.vercel.app/api/health`. It should show `{"status":"ok","db":"up"}`.

> **Plan:** Vercel Hobby is fine for testing, but its terms are for non-commercial use. For the live hotel system use
> Pro, or Lightsail ([deployment.md](deployment.md#2b-aws-lightsail-docker)).

## 6. First data and first sign-in (from your PC, 5 min)

The seed creates the indexes, both hotels with their zones, meeting rooms and weather location, and your Super Admin
account. Create `apps/admin/.env.local`:

```env
MONGODB_URI=<same as Vercel>
MONGODB_DB=pulse
AUTH_SECRET=<same as Vercel>
AUTH_ENCRYPTION_KEY=<same as Vercel>
APP_URL=https://<your-project>.vercel.app
SEED_SUPER_ADMIN_EMAIL=<your work e-mail>
SEED_SUPER_ADMIN_PASSWORD=<a long passphrase, 12+ characters>
# For the test phase only: demo users (one per role) and sample content.
SEED_DEMO_PASSWORD=<another passphrase>
```

```bash
pnpm install
pnpm seed
```

- `SEED_DEMO_PASSWORD` creates `it.manager@demo.local`, `editor.voco@demo.local`, `editor.argyle@demo.local` and
  `viewer@demo.local`. These let you test every role.
- **Before go-live,** disable or erase those users (**Users → ⋯**), and archive the sample content.

Then sign in at `https://<your-project>.vercel.app` and work through [testing-guide.md](testing-guide.md).

## Updating later

Every push to `v2` redeploys production automatically. Pull requests get their own preview URL.
