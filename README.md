# Paycheck Planner

A personal savings and budget dashboard that runs **entirely on your own computer**.
Tell it your paychecks, bills and savings/investing goals. For every pay period it tells you:

- **which bills to pay from that paycheck, and on what day**, including flexible bills it moved and big bills it saves up for over several paychecks
- **how much to move to each savings or investing goal** from that paycheck
- **how much is left to spend** until the next payday (total and per week)

It can also use a **local AI** (through [Ollama](https://ollama.com)) to explain your plan and answer questions like
"Can I afford a $500 purchase next month?". Nothing is sent to the internet.

## What's inside

- **Layout modeled on popular budgeting apps** (YNAB, Monarch, Copilot, Simplifi; see `docs/design-research.md`). Phone: bottom tabs **Home · Plan · (+) · Spending · Goals**, with a bell for alerts and a ☰ menu for Bills & income, Reports, Calendar, Assistant and Settings. Desktop: the same items in the sidebar.
- **Spending pace.** The Home number comes with a small chart of spending so far against a steady pace until payday.
- **Needs attention & alerts.** Bills due soon, a projected negative balance, over-limit categories and a stale bank balance, all behind the bell badge.
- **Upcoming strip.** The next 30 days of bills and paydays, swipeable.
- **Projected bank balance** for the next 60 days, with the lowest point marked.
- **Search & filter purchases**, and mark a purchase **"not counted"** (transfers, refunds).
- **Recurring detection.** When you import a CSV, it spots repeating charges and offers to turn them into bills.
- **Reports.** Last month in review, money in vs out for six months, projections, health and tools.
- **Bills & income** in one place, with a "this month" paid vs. upcoming summary.
- **Auto-log Apple Pay** purchases through a Shortcuts automation (native app, or a Safari link).
- **Guided setup.** A short first-run wizard covers your pay, current balance, common bills and goals. You can also explore with sample data first.
- **Home.** Shows how much is **left until payday** (and what's safe to spend today), a to-do checklist, this paycheck's purchases (edit or delete any of them), where each paycheck goes, upcoming bills, health and goals.
- **Starts from your real bank balance.** Setup asks what's in your account. Update it any time (Pay plan → Starting point) and the plan restarts from there.
- **Payday check-in.** On payday the app asks what you actually took home (and optionally your new bank balance).
  If money was left over from the last paycheck, it offers to move it to a goal.
- **This month at a glance.** Home shows this month's total expenses (bills + goals, each expandable), what's still due, what you've spent, and the **next paycheck** with everything it will pay.
- **Typical paycheck from your history.** Once you've logged a few paydays, future paychecks are predicted from your recent average, ignoring unusual ones (more than 20% off, like bonuses).
- **Spending limits.** Set a monthly limit per category (dining, shopping…) and see how much is left.
- **Net worth** (Insights) and **export purchases to CSV** (Spending).
- Pages: Home · Paychecks · Spending · Goals & debts · Bills & income · Calendar · Insights · AI assistant · Settings.
- **Pay plan.** Each paycheck as a card showing exactly what to pay, set aside and move, with checkboxes.
  Ticking a goal adds to its saved amount. Ticking a debt payment lowers the balance. Every tick can be undone.
- **Calendar.** Paydays and bills by month. **Export to your phone's calendar** (.ics) with reminders.
- **Spending.** Log purchases in seconds, see them by category against your spending money for this paycheck,
  and **import a CSV from your bank** (categories are guessed for you).
- **Goals.** Progress bars and finish dates. For investing goals, a growth projection at a return rate you choose.
- **Debts.** Avalanche or snowball payoff plan, an extra-payment amount that goes into your pay plan,
  your debt-free date, interest saved and a balance chart.
- **Insights & tools.** A financial health score (0–100) with tips, **"Can I afford it?"**
  (tests a purchase on a date against your real plan) and month-over-month spending.
- **AI assistant.** A local Ollama model that sees your plan, spending, goals and debts.
- Light and dark mode, works on desktop and phone (bottom tab bar, quick-add button), backups, and undo for deletes.

## Run it

You need Python 3.9+. There is nothing to install.

| OS | How |
|---|---|
| Windows | Double-click `start.bat` (or run `py server.py`) |
| macOS / Linux | `./start.sh` (or `python3 server.py`) |

Your browser opens at <http://127.0.0.1:8765>. The server listens only on your own machine.
Your data is saved to `data/budget.json`, and the previous save is kept as `budget.json.bak`.
Use **Settings → Export backup** for extra backups.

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

## Native iPhone app (auto-log Apple Pay)

`ios-app/` packages the phone version as a real iPhone app that you install from your Mac with
Xcode and a free Apple ID. It adds a **Log Purchase** Shortcuts action: pair it with a Wallet
"Transaction" automation and every Apple Pay tap is logged automatically. Step-by-step guide:
[ios-app/README.md](ios-app/README.md).

The web version can do it too, with a link (Settings → Auto-log Apple Pay), but only when you use
it from Safari rather than the Home Screen icon, because iPhone keeps their data separate.

## Optional: local AI

1. Install Ollama from <https://ollama.com>.
2. Pull a model: `ollama pull llama3.2` (about 2 GB; small and fast). For better reasoning, try `qwen2.5:7b` or `llama3.1:8b` and set that model name in **Settings**.
3. Open **AI assistant**.

The AI gets a text summary of your plan, which you can see under "What the AI sees".
The numbers in the plan come from the deterministic planner, not the AI, so the AI explains the plan but doesn't do the math.

## How you describe things

**Income**: every N weeks (bi-weekly etc.), weekly, twice a month on set dates, or monthly. You can choose to move weekend paydays to the Friday before.
On payday the app asks what you took home. You can also log it under **Income → Actual paydays**. It replaces the usual amount for that payday. You can also log one-off income like bonuses.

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
- **Settings → "Allow paying any bill from the paycheck before"** lets any bill be funded one paycheck early.
- Transfers are rounded to whole dollars by default. You can change this in Settings.

The dashboard shows how much the optimization improved your tightest pay period compared with the simple approach
(pay each bill from the paycheck right before it, and split goals evenly).

## Files

```
server.py          local web server + data storage + Ollama bridge (Python standard library only)
start*.sh/.bat     launchers (start-phone = also reachable from your phone)
static/planner.js  the planning/optimization engine (also usable from Node)
static/finance.js  debt payoff, health score, affordability, calendar export, CSV import
static/ui.js       UI kit (icons, sheets, forms, toasts)
static/app-core.js data, editors, setup wizard, navigation
static/app-views.js the pages
static/index.html, static/styles.css
data/budget.json   your data (created on first save; not tracked by git)
```
