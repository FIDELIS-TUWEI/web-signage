# Testing guide: browser, Android phone, TV

How to check, hands-on, that everything works after [deploying to Vercel](vercel-quickstart.md). Do the browser part
first (no install), then the phone part (the real player app). Tick each line; anything that fails, note the time and
what you did. The **Audit log** and the screen's **Diagnostics** help pinpoint it.

## Part A: in the browser (CMS)

Use Chrome or Edge on your laptop, and your phone's browser for the mobile checks. Sign in with the Super Admin
account, or the demo accounts if you seeded them.

### Sign-in and security

| ✓   | Test                                                                                     | Expected                                                           |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| ☐   | Open the site signed out                                                                 | Redirected to **Sign in**                                          |
| ☐   | Wrong password 5 times (use a demo account)                                              | The account locks for 15 minutes; **Users → ⋯ → Unlock** clears it |
| ☐   | **Account → Two-factor → Turn on**, scan with an authenticator app, sign out and back in | Asks for the 6-digit code                                          |
| ☐   | `/privacy` signed out                                                                    | Privacy notice with retention table                                |
| ☐   | `/api/health`                                                                            | `{"status":"ok","db":"up"}`                                        |

### Content and publishing

| ✓   | Test                                                                                    | Expected                                                                        |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ☐   | **Media → upload** a JPG and a short MP4                                                | Green tick; thumbnails appear (needs Cloudinary)                                |
| ☐   | **Promotions → New**: add the image, valid dates, **Save draft**                        | "Draft saved"; badge **Draft**                                                  |
| ☐   | **Live preview → Drafts**                                                               | The promotion appears in rotation                                               |
| ☐   | **Live preview → Live now**                                                             | Not there yet (drafts never reach screens)                                      |
| ☐   | **Publish**                                                                             | "Published, screens will update"; now in **Live now**                           |
| ☐   | **⋯ → Roll back to previous version**                                                   | Previous text is back on screens                                                |
| ☐   | **Events → New**: today, in a meeting room, with a company logo; **Publish**            | Shows on the events board with time, room and logo; a green "Now" while it runs |
| ☐   | Add 8+ events for today                                                                 | The board pages through them ("Page 1 of 2") instead of hiding some             |
| ☐   | **Playlists → Lobby loop → Add slide → Events board**, filtered to one room             | A door sign for that room only                                                  |
| ☐   | **Forex**: change a rate on your **phone's browser**, **Save & publish**                | Updated on the forex board; the form is usable on a phone                       |
| ☐   | **Settings → Weather**                                                                  | Shows the current Nairobi weather. Correct the coordinates for each hotel       |
| ☐   | Clock slide with **Show weather** (Live preview)                                        | Time, date and forecast panel with the next hours                               |
| ☐   | A slide with a schedule window (e.g. 06:00–10:30) and **Simulate time** in Live preview | Shows only inside the window                                                    |
| ☐   | **Live preview** in portrait (screen set to portrait)                                   | Layouts reflow for 1080×1920                                                    |

### Roles (open a private window for a second account)

| ✓   | Test                                                                                                        | Expected                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ☐   | Sign in as `editor.voco@demo.local`                                                                         | No **Users**, **Player app** or **Audit log** in the menu; only voco in the hotel picker |
| ☐   | As the editor, open `/users`                                                                                | "Not found"                                                                              |
| ☐   | As `viewer@demo.local`, open a promotion                                                                    | Read only: no Save or Publish                                                            |
| ☐   | As the IT manager, **Users → Invite user** (Content Editor) → **Copy link** → open it in the private window | Set a password and sign in as the new user                                               |
| ☐   | **Audit log**                                                                                               | Every action above is listed with who, what and when; **Export CSV** works               |

## Part B: an Android phone as a screen

The player is an Android app, not a web page. Any Android 7+ phone or tablet works as a test screen. You build the
APK once with EAS (Expo's free cloud build service); no Android Studio is needed.

### B1. Build the test APK (once, about 30 min, mostly waiting)

Do this from a copy of the repository **outside OneDrive**, because OneDrive's placeholder files break the build
upload:

```powershell
git clone https://github.com/FIDELIS-TUWEI/web-signage.git C:\dev\web-signage
cd C:\dev\web-signage
git checkout v2
npm i -g pnpm@10 eas-cli
pnpm install
cd apps\player
eas login                       # create a free account at expo.dev first
eas init                        # creates the project; note the projectId it prints
```

Tell EAS your project and the CMS address (replace the values):

```powershell
$env:EAS_PROJECT_ID = "<projectId from eas init>"
$env:EAS_OWNER = "<your expo account name>"
eas env:create --environment production --environment preview --environment development --name EAS_PROJECT_ID --value $env:EAS_PROJECT_ID --visibility plaintext
eas env:create --environment production --environment preview --environment development --name EAS_OWNER --value $env:EAS_OWNER --visibility plaintext
eas env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://<your-project>.vercel.app --visibility plaintext
eas build -p android --profile preview
```

- Answer **Yes** when it offers to generate a keystore.
- When the build finishes, EAS shows a **link and QR code**.
- Keep the same `$env:` lines in any new PowerShell window before running `eas` again.

### B2. Install and pair

1. On the phone, open the EAS link or scan the QR, and download the APK. Allow **Chrome → Install unknown apps**,
   then **Install**.
2. Open **Pulse Signage Player**. It shows a 6-digit code and a QR code.
3. In the CMS: **Screens → Pair screen**. Enter the code, a name ("Test phone") and the zone **Lobby** (or scan the
   phone's QR with another phone).
4. Within seconds the phone starts playing the Lobby loop.

> ⚠️ **On your personal phone:** the player registers as a **home app** (that's how screens boot into it). If Android
> asks which home app to use, choose your normal launcher, or **Just once**. If Home keeps opening the player, swipe
> down from the top edge, open ⚙️ **Settings → Apps → Default apps → Home app**, and pick your usual launcher. Kiosk
> lock can't activate on a normal phone, so you can't get locked in.

### B3. Player checks

| ✓   | Test                                                                                          | Expected                                                                            |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ☐   | Edit a promotion title and **Publish** while watching the phone                               | Changes within about **2 s** with Ably, otherwise within 60 s; no reload or flicker |
| ☐   | **Screens**: the phone shows **Online**, app version, memory and network                      | Health panel filled in; **Realtime: connected** if Ably is set                      |
| ☐   | **Identify**                                                                                  | The screen name flashes on the phone                                                |
| ☐   | **Refresh**, **Clear cache**, **Reload app**, **Diagnostics**                                 | Each shows **Done** in the CMS; Reload restarts playback in under 10 s              |
| ☐   | Turn on **airplane mode**                                                                     | Keeps playing everything, videos included, with a small "Offline" badge             |
| ☐   | While offline, publish a change; then turn airplane mode off                                  | The change appears within 60 s of reconnecting                                      |
| ☐   | Restart the phone while offline, then open the app                                            | Plays from cache                                                                    |
| ☐   | Rotate the phone, or set the screen to **Portrait** in the CMS                                | Layout switches; the orientation lock follows the CMS setting                       |
| ☐   | **Settings → Weather** set, plus the screen's **Weather in top bar**                          | Temperature beside the clock on boards; forecast on the clock slide                 |
| ☐   | Tap the top-left corner 5 times → enter the PIN (**Settings → Screen maintenance PIN** first) | Maintenance menu with diagnostics, force sync, clear cache, unpair                  |
| ☐   | **Unpair** in the CMS                                                                         | The phone returns to a new pairing code within seconds                              |
| ☐   | Video promotion with **Video sound** on for the screen                                        | Plays with sound; off by default                                                    |

## Part C: the real signage screens

Same APK. On the TV or box:

1. Open Chrome and use the EAS link, or (once a bucket is set up) the **CMS → Player app → QR for screen** link.
2. Pair it as in B2. Then follow [screen-setup.md](screen-setup.md) for the home app, kiosk lock and maintenance.
3. Run [acceptance.md](acceptance.md) §4, §5 and §9 on the HiDPT board: power-cycle, crash recovery, and the 72-hour
   run.

**Things only real hardware can tell us. Please report back:**

- **Weather icons** are standard emoji. If the TV shows empty boxes instead of ☀️ ⛅ 🌧️, its firmware lacks the emoji
  font; tell me and I'll switch to drawn icons.
- **Two videos back to back:** during the 0.7 s cross-fade both decode at once. If the second video stutters or stays
  black on the Hi3751, set those slides' transition to **None**, and tell me.
- The **first EAS build** is the first time the native Android code (boot start, kiosk, crash restart, self-update)
  is compiled. If the build fails, send me the EAS build log.
