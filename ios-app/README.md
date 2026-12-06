# Paycheck Planner – native iPhone app

The phone version, packaged as a real iPhone app that you install from your Mac with Xcode.
On top of everything the phone version does, it adds a **"Log Purchase" action for the
Shortcuts app**, so every Apple Pay tap is logged automatically, in the background, without
opening anything.

## What you need

- A Mac with **Xcode** (free in the Mac App Store)
- An iPhone on **iOS 17 or later** (the Wallet "Transaction" automation needs iOS 17)
- A USB cable and your normal Apple ID (no paid developer account needed)

## Install it (about 10 minutes, once)

1. **Get the code.** On GitHub, click **Code → Download ZIP** and unzip it (or `git clone` the repo).
2. **Open the project.** Double-click `ios-app/ios/App/App.xcodeproj`. Xcode downloads the
   Capacitor package the first time. Wait until the progress bar at the top is done.
3. **Sign it with your Apple ID.**
   - Click **App** at the top of the left sidebar, then the **App** target, then **Signing & Capabilities**.
   - **Team:** choose *Add an Account…*, sign in with your Apple ID, then pick **"Your Name (Personal Team)"**.
   - **Bundle Identifier:** change `com.example.paycheckplanner` to something unique,
     for example `com.yourname.paycheckplanner`.
4. **Prepare the iPhone.**
   - Plug it in and tap **Trust** on the phone.
   - On the iPhone, go to **Settings → Privacy & Security → Developer Mode → On**. It restarts.
5. **Run it.** In Xcode's toolbar, pick your iPhone as the destination and press **▶ Run**.
6. **Trust the app (first time only).** On the iPhone, go to **Settings → General →
   VPN & Device Management**, tap your Apple ID, then tap **Trust**. Then open Paycheck Planner.

After the first install you can unplug: in Xcode, open **Window → Devices and Simulators**,
select the iPhone and tick **Connect via network**. Later installs then work over Wi-Fi.

## Bring your data over

The app has its own storage, separate from Safari and the Home Screen web app.

1. In the old version: **Settings → Back up** and save the file to Files.
2. In the new app: **Settings → Restore** and pick that file.

## Turn on Apple Pay auto-logging

1. Open the **Shortcuts** app, then **Automation → + → Transaction**.
2. Pick your cards and keep **When I Tap**. Choose **Run Immediately**, then tap **Next**.
3. Tap **New Blank Automation → Add Action** and search for **Log Purchase** (Paycheck Planner).
4. Tap each field (**Amount**, **Merchant**, **Card**) and pick the matching value from the
   *Transaction* trigger.
5. Done. Purchases wait in the background and show up the next time you open the app, with an
   **Apple Pay** tag. The category is whatever you picked last time at that merchant, or a
   guess. Edit or delete any of them like normal purchases.

This only catches **Apple Pay taps**, not swiped or inserted cards, and not online orders that
don't use Apple Pay.

The app also understands links like `paycheckplanner://log?amount=4.75&merchant=Starbucks`, if
you want to log purchases from another shortcut.

## Good to know

- **Free Apple ID:** Apple makes the app expire after **7 days**. Plug in (or use Wi-Fi
  pairing) and press **▶ Run** again. Your data stays. The paid Apple Developer Program
  ($99/year) makes it last a year and lets you use TestFlight.
- **Updating:** download the new code and press **▶ Run** again. The web files are already
  included in `ios/App/App/public`, so you don't need Node.
- **If you edit the web app yourself** (`static/` → `build_phone.py` → `phone/`), refresh the copy
  inside the iOS project with `npm install && npm run sync` in this folder (needs Node 22+).
- A GitHub Action (`.github/workflows/ios-build.yml`) compiles the project on a Mac on every push,
  so you'll know right away if something breaks.
