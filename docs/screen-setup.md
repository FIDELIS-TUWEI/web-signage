# Screen setup guide

For IT staff setting up a signage screen (Android TV, a signage box, or an Android tablet).

## 1. Install the player

1. In the CMS on your laptop, open **Player app** and press **QR for screen** on the latest release.
2. On the screen, open **Chrome** and scan the QR code (or type the short link). The link works for 30 minutes and
   doesn't need a CMS sign-in on the screen.
3. When Android asks, allow **Chrome → Install unknown apps**, then tap **Install**.

## 2. Make it the home app

So the player is the first thing shown when the screen powers on:

1. Press **Home** on the remote, or open **Settings → Apps → Default apps → Home app**.
2. Choose **Pulse Signage Player**, then **Always**.

The player also starts automatically after power-on (`BOOT_COMPLETED`) and after it's updated, which covers devices
whose launcher can't be changed.

## 3. Pair

1. Open the player. It shows a **6-digit code** and a **QR code**.
2. In the CMS go to **Screens → Pair screen**. On a phone, simply scan the QR code.
3. Enter the code, then choose the **name** (e.g. "Lobby — left of reception"), the **zone** and the **orientation**.
4. Within a few seconds the screen starts playing.

## 4. Kiosk lock (optional, recommended for public areas)

Kiosk mode pins the player so guests can't leave it: there's no home or recents button and the status bar is
blocked. It needs the app to be the device's **device owner**, which Android only allows on a device with no Google
account added. Use a freshly reset device, or remove its accounts first.

On a PC with [Android platform-tools](https://developer.android.com/tools/releases/platform-tools):

1. On the screen: **Settings → About → tap "Build number" 7 times**, then
   **Developer options → USB debugging** (or **Network/ADB debugging** for Ethernet boxes).
2. Connect: `adb connect <screen-ip>:5555` (network) or plug in USB, then run `adb devices`.
3. Make the player device owner:

   ```bash
   adb shell dpm set-device-owner com.pulsedigitalsignage.player/expo.modules.pulsekiosk.PulseDeviceAdminReceiver
   ```

   Expected output: `Success: Device owner set to package ComponentInfo{com.pulsedigitalsignage.player/...}`.
   If it says the device already has accounts, remove them (**Settings → Accounts**) or factory-reset.

4. In the CMS, open the screen and turn on **Kiosk lock**. Within a few seconds the screen locks to the player.
5. Turn **USB/network debugging** back off.

### Exiting kiosk for maintenance

- **From the CMS:** turn **Kiosk lock** off for the screen. It unlocks on its next sync.
- **On the screen:** open the maintenance menu (below) and choose **Exit kiosk**.
- **To uninstall the app:** in the maintenance menu choose **Release device owner** first. Android won't uninstall a
  device-owner app.

## 5. Maintenance menu (on the screen)

- **Remote:** press **↑ ↑ ↓ ↓ ← → ← →** within 6 seconds.
- **Touch screens:** tap the **top-left corner 5 times** within 3 seconds.
- Enter the property's **maintenance PIN**, which an IT Manager sets in **CMS → Settings**. It works offline, and
  5 wrong attempts lock the keypad for 5 minutes.

The menu shows diagnostics: network, realtime, last sync, versions, storage, memory and IP. Its actions are
**Force sync**, **Identify**, **Clear cache**, **Enter/Exit kiosk**, **Restart app**, **Unpair** and
**Release device owner**.

## 6. Remote commands (from the CMS)

**Screens → (screen) →** Refresh · Identify (flashes the name for 20 s) · Diagnostics · Clear cache · Reload app ·
Check update. Commands arrive instantly over realtime. A screen that's offline receives them on its next heartbeat
(every 60 s) for up to an hour, and the result shows next to each command.

## 7. What happens when things go wrong

| Situation       | What the screen does                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| Internet down   | Keeps playing saved content and shows a small "Offline" badge. Catches up within 60 s of reconnecting.  |
| Power cut       | Boots straight into the player and resumes from saved content.                                          |
| App crash       | Relaunches within about 2 s. If it crashes 5+ times in 10 minutes, it waits 2 minutes between attempts. |
| Display error   | Shows "Restarting…" and recovers by itself after 10 s.                                                  |
| Unpaired in CMS | Wipes its saved content and shows a new pairing code.                                                   |
