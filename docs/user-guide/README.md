# Pulse Signage: IT staff guide

Short steps for everyday tasks in the CMS. For installing the app on a new screen, see
[Screen setup](../screen-setup.md).

**Golden rule:** _Save draft_ never changes the screens. Only **Publish** does, and screens update within about 2 seconds.

---

## 1. Sign in

1. Open the CMS address in Chrome or Edge.
2. Enter your work e-mail and password, then press **Sign in**.
3. If you turned on two-factor sign-in, enter the 6-digit code from your authenticator app.

![Sign in](img/01-sign-in.png)

- After 5 wrong passwords the account locks for 15 minutes.
- You are signed out after 60 minutes without activity.

**Turn on two-factor sign-in** (recommended): **avatar (top right) → Account → Two-factor authentication → Turn on**,
then scan the QR with Google Authenticator or Microsoft Authenticator.

![Account](img/17-account.png)

---

## 2. Dashboard

1. Pick the hotel in the selector at the top.
2. Check:
   - **Screens online**: anything offline?
   - **Ending in 3 days**: content about to expire.
   - **Forex rates**: an orange card means the rates are old.

![Dashboard](img/02-dashboard.png)

---

## 3. Change a promotion

1. **Promotions** → click the promotion.
2. Edit the text, dates or picture.
3. Press **Save draft**.
4. Optional: check it in **Live preview** (section 8) with **Drafts (before publishing)**.
5. Press **Publish**.

![Promotions](img/03-promotions.png)

![Promotion editor](img/04-promotion-editor.png)

- **New promotion:** **Promotions → New promotion**, fill in, **Save draft**, **Publish**.
- **Undo a publish:** **⋯ → Roll back to previous version**.
- **Remove from screens:** **⋯ → Take off screens**. The promotion is kept, so it can go back on later.
- Promotions show and hide themselves using **Valid from / Valid until**.

---

## 4. Daily forex update

1. **Forex**.
2. Type the new **Buy** and **Sell** rates.
3. Press **Save & publish**.

![Forex](img/05-forex.png)

An orange warning means the rates on the screens are older than the limit set for the hotel.

---

## 5. Events (meetings, conferences)

1. **Events → New event**.
2. Enter the title, the venue (or a custom location), the start and end time, and the host or company.
3. Optional: add the company logo.
4. **Save draft**, then **Publish**.

![Events](img/06-events.png)

Events appear on the **events board** automatically and disappear after they end. When there are more than fit on
one screen, the board pages through them.

**Door sign for one meeting room:** in the playlist for the screen outside the room, add an **Events board** slide and
choose that room. The screen then shows only that room's events.

---

## 6. Pictures and videos

1. **Media** → drag files onto the upload box (or click it).
2. Wait for the green tick.

Rules:

- Pictures: JPG, PNG or WebP.
- Videos: MP4. Keep them short; the screens play them muted unless sound is turned on for that screen.
- A file that is still used on a slide can't be deleted. Remove it from the slide first.

---

## 7. Playlists: what plays, in what order

1. **Playlists** → click a playlist (or **New playlist**).
2. **Add slides**: picture/video, promotion, events board, forex board, welcome or clock.
3. Drag the handle to change the order. Set how many seconds each slide shows.
4. Optional: a **schedule** per slide (for example breakfast promotions 06:00–10:30).
5. Under **Assign**, choose **Whole property** or particular zones (Lobby, Restaurant…).
6. **Save draft**, then **Publish**.

![Playlist editor](img/07-playlist-editor.png)

If a screen matches more than one playlist, the more specific assignment wins (screen, then zone, then property). Ties
are decided by **Priority**.

---

## 8. Live preview

1. **Live preview**.
2. **Show:** pick a zone or a screen.
3. **Content:** **Drafts (before publishing)** or **Live now**.
4. Optional: **Simulate time** to see what plays at another hour.

![Live preview](img/11-live-preview.png)

---

## 9. Add a new screen

First install the app on the screen ([Screen setup](../screen-setup.md), steps 1–2). Then:

1. The screen shows a **6-digit code**.
2. CMS → **Screens → Pair screen**. On a phone, scan the QR code on the screen instead.
3. Enter the code, a **name** that says where it is, and the **zone**.
4. Press **Pair screen**. The screen starts playing within seconds.

![Pair screen](img/08-pair-screen.png)

---

## 10. Check a screen or fix it remotely

1. **Screens**. A green dot means online. "Up to date" means it plays the latest content.
2. Click a screen to see its details.

![Screens](img/09-screens.png)

![Screen details](img/10-screen-details.png)

| Button           | Use it when                                                             |
| ---------------- | ----------------------------------------------------------------------- |
| **Refresh**      | The screen shows old content                                            |
| **Identify**     | You need to know which physical screen this is (its name flashes on it) |
| **Diagnostics**  | Support asks for details                                                |
| **Clear cache**  | Pictures look broken or wrong                                           |
| **Reload app**   | Anything else looks stuck                                               |
| **Check update** | A new app version is out and you want it on this screen now             |

Other controls:

- **Kiosk lock:** locks the screen to the player. The screen must be prepared first; see [Screen setup](../screen-setup.md#4-kiosk-lock-optional-recommended-for-public-areas).
- **Unpair** (at the bottom): the screen stops playing and shows a new pairing code.

---

## 11. Player app versions

**Player app** shows each release, with its QR code for installing on a screen.

![Player app](img/12-player-app.png)

- Screens update themselves overnight (01:00–05:00).
- **Mark mandatory:** screens install the release as soon as possible.
- **Withdraw:** stops a bad release from reaching more screens.

---

## 12. Add a colleague

1. **Users → Invite user**.
2. Enter their name and work e-mail, then choose the **role** and **hotel(s)**.
3. Press **Save**, then **Copy link**.
4. Send the link to them (Teams, WhatsApp…). It works once, within 72 hours.

![Users](img/13-users.png)

![Invite user](img/14-invite-user.png)

| Role           | Can                                                                    |
| -------------- | ---------------------------------------------------------------------- |
| Super Admin    | Everything                                                             |
| IT Manager     | Content, screens, player app and users (up to Editor) for their hotels |
| Content Editor | Create, edit and publish content for their hotels                      |
| Viewer         | Look and preview only                                                  |

The menu for each user (**⋯**) has these actions:

- **Forgot password:** **Password reset link**. It works for 2 hours.
- **Locked out:** **Unlock**.
- **Leaver:** **Disable** (they are signed out at once). To erase them completely (for a data-protection request),
  use **Erase personal data**.

---

## 13. Audit log

**Audit log** records every change, publish, sign-in and screen command: who did it, what changed and when.

1. Filter by person, action or date.
2. **Export CSV** to share or archive.

![Audit log](img/15-audit-log.png)

---

## 14. Hotel settings

**Settings** holds the zones, venues (meeting rooms) and the **maintenance PIN**.

![Settings](img/16-settings.png)

The maintenance PIN unlocks the hidden menu on the screens. Change it when staff leave: **Settings → Maintenance PIN
→ Save PIN**.

**Weather:**

1. **Settings → Weather**.
2. Enter a name (for example "Nairobi") and the hotel's coordinates. In Google Maps, right-click the hotel and click
   the numbers to copy them.
3. Press **Save**. The current weather appears on the card.
4. To show it on screens:
   - On a **Clock** slide in a playlist, switch on **Show weather**.
   - For a whole screen, open it in **Screens** and switch on **Weather in top bar**. The temperature then appears
     next to the clock on events and forex boards.

---

## 15. Quick fixes

| Problem                       | Try                                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Change not on the screen      | Did you press **Publish**? Then **Screens → Refresh**                               |
| Screen offline                | Check its power and network. It catches up by itself within 60 s of coming back     |
| Screen shows a pairing code   | It was unpaired or reset. Pair it again (section 9)                                 |
| Wrong content on one screen   | **Live preview** for that screen. Check the playlist assignments                    |
| Screen stuck on "Restarting…" | Wait 10 s. If it persists, **Reload app**                                           |
| Need the screen's own menu    | Remote: **↑ ↑ ↓ ↓ ← → ← →**, or tap the top-left corner 5 times, then enter the PIN |
| Can't sign in                 | Ask an IT Manager for a **Password reset link** or an **Unlock**                    |

_Screenshots are regenerated from demo data with `DOCS_SCREENSHOTS=1 pnpm --filter @pulse/admin e2e docs-screenshots`._
