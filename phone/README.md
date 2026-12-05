# Paycheck Planner: phone-only version

This version runs entirely on your iPhone (or any phone). It needs no computer and no server.
It has all the features of the computer version: pay plan, checklists, spending, goals, debts, calendar export, health score and "Can I afford it?".

- **Your data is stored only on the phone**, in Safari's storage for this app. It is never uploaded.
- **It works offline** after the first visit.
- **On-device AI is optional and experimental.** A small model runs inside Safari, which needs iOS 26 or newer.
  It downloads once (about 0.5 to 1.6 GB, use Wi-Fi) and then works offline too.

## Put it on your phone (one-time, about 5 minutes)

An iPhone can only install web apps from an `https://` address, so these files need a free host once.
Only the app's code goes there. Your numbers stay on the phone.

**GitHub Pages (free, permanent):**
1. Create a free account at github.com, then click **New repository**. Name it e.g. `paychecks`,
   choose **Public**, and click **Create**.
2. Click **"uploading an existing file"**. Drag in **everything inside this folder**, including the `vendor` folder,
   then click **Commit changes**.
3. Go to **Settings → Pages**. Under *Branch*, choose `main` and `/ (root)`, then click **Save**.
   After a minute or two your app is at `https://YOUR-USERNAME.github.io/paychecks/`.
4. On your iPhone, open that address in **Safari**. Tap **Share → Add to Home Screen**.
   Always open the app from that icon.

## Keep your data safe

- **Use the Home Screen icon.** iOS may clear website data that hasn't been used for a while in regular Safari tabs.
  Apps added to the Home Screen are exempt.
- In the app, go to **Settings → Export backup** now and then. The backup can be saved to Files or iCloud Drive,
  and **Restore from backup** brings it back on any phone or the computer version.
- Data does **not** sync between the phone app and the computer version. Use export and restore to move it across.

## Updating

If you get a newer version, upload the changed files to the same repository again.
The app picks them up the next time it opens with internet.
