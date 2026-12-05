# Paycheck Planner

A personal savings and budget dashboard that runs **entirely on your own computer**.
Tell it your paychecks, bills and savings/investing goals. For every pay period it tells you:

- **which bills to pay from that paycheck, and on what day**, including flexible bills it moved and big bills it saves up for over several paychecks
- **how much to move to each savings or investing goal** from that paycheck
- **how much is left to spend** until the next payday (total and per week)

It can also use a **local AI** (through [Ollama](https://ollama.com)) to explain your plan and answer questions like
"Can I afford a $500 purchase next month?". Nothing is sent to the internet.

## Run it

You need Python 3.9+. There is nothing to install.

| OS | How |
|---|---|
| Windows | Double-click `start.bat` (or run `py server.py`) |
| macOS / Linux | `./start.sh` (or `python3 server.py`) |

Your browser opens at <http://127.0.0.1:8765>. The server listens only on your own machine.
Your data is saved to `data/budget.json`, and the previous save is kept as `budget.json.bak`.
Use **Settings → Export JSON** for extra backups.

## Use it on your iPhone

The app keeps running on your computer, and your iPhone opens it over your home Wi-Fi.
Your data and the AI stay on your computer.

1. On the computer, start it with **`start-phone.bat`** (Windows) or **`./start-phone.sh`** (Mac/Linux), or with `python3 server.py --lan`.
   The window shows an address like `http://192.168.1.23:8765` and a 6-character **access code**.
   The same details are in the app under **Settings → Use on your iPhone**.
2. Make sure the iPhone is on the **same Wi-Fi**. In **Safari**, open that address and enter the code.
   You only need the code once on each phone.
3. Tap **Share → Add to Home Screen**. You now have a "Paychecks" app icon that opens full-screen.

Good to know:
- The computer must be on and the app running whenever you use it from the phone.
- If the page won't load, allow Python through the computer's firewall for **private** networks. Windows asks the first time.
  Also make sure your Wi-Fi isn't a guest network, because those often block device-to-device traffic.
- If the computer's address changes after a router restart, check Settings again for the new one.
- To change the access code, delete `data/access_code.txt` and restart.
- Phone mode is meant for your home network only. Don't expose the port to the internet.

## Phone-only version (no computer needed)

The `phone/` folder is a standalone version that runs entirely on your iPhone.
Your data stays on the phone, it works offline, and it has optional on-device AI.
It needs to be put on a free HTTPS host once (GitHub Pages). See **`phone/README.md`** for the steps.
After you edit files in `static/`, run `python3 build_phone.py` to copy the changes into `phone/`.

## Optional: local AI

1. Install Ollama from <https://ollama.com>.
2. Pull a model: `ollama pull llama3.2` (about 2 GB; small and fast). For better reasoning, try `qwen2.5:7b` or `llama3.1:8b` and set that model name in **Settings**.
3. Open the **Ask AI** tab.

The AI gets a text summary of your plan, which you can see under "What the AI sees".
The numbers in the plan come from the deterministic planner, not the AI, so the AI explains the plan but doesn't do the math.

## How you describe things

**Income**: every N weeks (bi-weekly etc.), weekly, twice a month on set dates, or monthly. You can choose to move weekend paydays to the Friday before.
When you get paid, use **Payday log** to enter the exact amount. It replaces the usual amount for that payday. You can also log one-off income like bonuses.

**Bills**: monthly, every N weeks, weekly, twice a month, yearly or one time. For each bill choose when it can be paid:
- **Exact**: it must be paid on the due date.
- **Flexible by a few days**: it can be paid N days early or N days late.
- **Any time in that month**: either half of the month is fine.

Tick **"I can save up for it"** for rent or large bills. The planner may then set aside part of the bill from earlier paychecks.

**Goals** (savings or investing): an amount per month, an amount per paycheck, a % of every paycheck, or a target total by a date.
For monthly and target goals you choose which paychecks pay for it:
**Optimize** (the planner decides), split evenly, the first or last paycheck of the month, or the biggest paycheck.

## How the optimization works

The planner keeps your **spending money as even as possible from one pay period to the next**, measured per day.
This way you never have one rich paycheck followed by a broke one. Technically, it minimizes
Σ free² / days across pay periods. It never moves money backward in time: a later paycheck can't pay an earlier bill.

- Goals on "Optimize" and bills you can save up for are split across their allowed paychecks by water-filling.
  The splits are refined until they settle. Because the objective is convex, this finds the best split.
- Other bills are paid in full from one paycheck. A local search picks which allowed paycheck gives the most even result.
- **Settings → "Allow setting money aside from the previous paycheck"** lets any bill be funded one paycheck early.
- Transfers are rounded to whole dollars by default. You can change this in Settings.

The dashboard shows how much the optimization improved your tightest pay period compared with the simple approach
(pay each bill from the paycheck right before it, and split goals evenly).

## Files

```
server.py          local web server + data storage + Ollama bridge (Python standard library only)
start*.sh/.bat     launchers (start-phone = also reachable from your phone)
static/planner.js  the planning/optimization engine (also usable from Node)
static/app.js      dashboard UI
static/index.html, static/styles.css
data/budget.json   your data (created on first save; not tracked by git)
```
