# WorkTrack — AI-assisted employee work tracking

A self-hosted attendance and progress tracker for small teams. Employees check
in through a **Telegram bot** (no app to install), the bot asks for a short
update every 30 minutes, and admins watch everything on a **Next.js dashboard**
with **daily and monthly Excel exports**.

Everything runs on one machine. There is no n8n, no paid automation service and
no public server: the bot uses Telegram **long polling**, so you do not need a
domain, a tunnel or an open port.

> The demo data created by `npm run seed` is clearly fictional sample data. The
> bot never generates updates on its own — if an employee does not answer, the
> record says **Missing**.

---

## What it does

| Area | Behaviour |
| --- | --- |
| Attendance | `/work` starts the day, `/end` closes it, `/break` and `/resume` pause and resume the clock |
| Check-ins | Every *N* minutes in working hours the bot asks what the employee is doing, with inline buttons |
| Answers | **Continue** task · **Progress** (text or voice) · **Switch task** · **Report blocker** |
| Missing updates | An unanswered check-in becomes **Missing** after the grace period. Nothing is invented |
| Task history | Every task, progress percentage and blocker is stored with a timestamp |
| Dashboard | Live board of who is working, on break, finished or not checked in, plus worked time, breaks, progress and missing count |
| Employee page | One person's sessions, tasks, updates and breaks |
| Reports | Daily and monthly roll-ups, exported to `.xlsx` |
| Restarts | Reminders are idempotent: restarting the bot never re-sends a check-in |

### Bot commands

| Command | Meaning |
| --- | --- |
| `/work` | Start attendance (asks for the first task) |
| `/break`, `/resume` | Pause / resume, break time is subtracted from worked time |
| `/end` | Close the day |
| `/status` | Show the current session summary |
| `/report` | Get your own Excel report in chat — today's by default, `/report month` for the monthly sheet |
| `/help` | List commands |
| plain text | Starts a task, or answers the pending question |

Check-in buttons: `Continue`, `Progress`, `Switch task`, `Blocker`. The pending
question is stored on the session, so the next text or voice message answers it
even after a crash and restart.

---

## Requirements

- **Windows 11 (or 10) with WSL2 + Ubuntu** — this is the supported setup.
- Node.js **22.5+** (24 LTS recommended — `node:sqlite` is used for the local
  fallback database).
- A Telegram account, to create the bot with [@BotFather](https://t.me/BotFather).
- A Supabase project (free tier is fine) for the shared database.

---

## 1. Install WSL2 + Ubuntu (Windows)

In an **Administrator PowerShell**:

```powershell
wsl --install -d Ubuntu
```

Restart when asked, open **Ubuntu** from the Start menu, create your Linux user,
then install Node 24 inside Ubuntu (not in Windows):

```bash
sudo apt update && sudo apt install -y curl git
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v && npm -v
```

Keep the project inside the Linux filesystem (e.g. `~/worktrack`), **not** under
`/mnt/c/...`: the file watching and SQLite are much slower there.

```bash
cd ~ && git clone <your-repo-url> worktrack && cd worktrack
npm install
```

---

## 2. Create the database (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. **Project Settings → Database → Connection string → URI**. Copy it and
   replace `[YOUR-PASSWORD]` with the database password.
   - Prefer the **Session pooler** URI (`...pooler.supabase.com:5432`). Many
     home networks cannot reach the direct `db.<ref>.supabase.co` host because
     it is IPv6-only.
   - If you must use the direct host, keep `?sslmode=require`.
3. Put it in `.env` as `DATABASE_URL=...`.
4. Create the tables — the app does this automatically on first run, or do it
   explicitly:

```bash
npm run db:push          # creates the schema through the app
```

or paste [`supabase/schema.sql`](supabase/schema.sql) into the Supabase **SQL
Editor** and run it.

The same schema also runs on SQLite, so you can try the whole app without
Supabase: leave `DATABASE_URL` empty and it uses `.data/worktrack.db`.

---

## 3. Create the Telegram bot

1. Open [@BotFather](https://t.me/BotFather) → `/newbot` → choose a name and a
   username ending in `bot`.
2. Copy the token into `.env` as `TELEGRAM_BOT_TOKEN=123456:ABC...`.
3. Nothing else is needed: **no webhook, no public URL, no port forwarding.**
   The bot process polls `getUpdates`.
4. Each employee sends `/start` (or `/work`) once. The bot registers them
   automatically from their Telegram profile; rename them in the dashboard later
   through the database or the seed script pattern if you need proper names.

> Telegram bots in privacy mode only see commands and replies. That is enough:
> after `/work` the bot asks a question, so the employee's next message is
> delivered to it.

---

## 4. Configure `.env`

```bash
cp .env.example .env
openssl rand -hex 32      # paste into AUTH_SECRET
nano .env
```

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | yes (bot) | — | Token from BotFather |
| `DATABASE_URL` | no | — | Supabase/Postgres URI. Empty → local SQLite |
| `SQLITE_PATH` | no | `.data/worktrack.db` | Local database file when no `DATABASE_URL` |
| `ADMIN_EMAIL` | yes | — | Dashboard login |
| `ADMIN_PASSWORD` | yes | — | Dashboard password (use a long one) |
| `AUTH_SECRET` | yes | — | Signs the session cookie; `openssl rand -hex 32` |
| `APP_TIMEZONE` | no | `Asia/Kolkata` | Timezone for days, working hours, reports |
| `REMINDER_INTERVAL_MINUTES` | no | `30` | Minutes between check-ins |
| `REMINDER_GRACE_MINUTES` | no | `10` | Minutes before an unanswered check-in is **Missing** |
| `WORK_START`, `WORK_END` | no | `09:00`, `18:00` | Working window, in `APP_TIMEZONE` |
| `REMINDERS_ENABLED` | no | `true` | Master switch for automatic check-ins |
| `AI_API_BASE_URL` | no | Freebuff API | Any OpenAI-compatible endpoint |
| `AI_API_KEY` | no | — | Enables voice transcription + tidied updates |
| `AI_MODEL` | no | `gpt-4o-mini` | Chat model for summaries |
| `AI_TRANSCRIPTION_MODEL` | no | `whisper-1` | Speech-to-text model |

The reminder interval, grace period and working hours can also be changed **in
the dashboard → Settings**; those values are stored in the database and override
the environment defaults.

### AI is optional

Without `AI_API_KEY`:

- text updates are stored **exactly** as typed,
- voice notes are refused with "send it as text" — never stored as a guess.

With a key, voice notes are transcribed and long updates are condensed into a
short progress line. The original transcript is kept in the update record.

---

## 5. Run it

Two processes, both from the project folder in WSL:

```bash
# terminal 1 — the bot (long polling + check-in scheduler)
npm run bot

# terminal 2 — the dashboard
npm run dev
```

Open <http://localhost:3000> from Windows and sign in with `ADMIN_EMAIL` /
`ADMIN_PASSWORD`. On Windows 11, WSL's `localhost:3000` is forwarded
automatically.

Try the dashboard with sample data first:

```bash
npm run seed     # wipes the local SQLite file and inserts 4 demo employees
```

`npm run seed` refuses to touch a remote database unless you confirm with
`SEED_FORCE=true npm run seed`.

### Production-ish run

```bash
npm run build && npm start     # dashboard on :3000
npm run bot                    # bot in another terminal
```

To keep both running while you are logged out, use `pm2`, `systemd` or a
`tmux` session:

```bash
sudo npm i -g pm2
pm2 start "npm run bot" --name worktrack-bot
pm2 start "npm start" --name worktrack-web
pm2 save && pm2 startup
```

---

## How the scheduling works

- `sessions.next_checkin_at` is the single source of truth for the next
  question. It is advanced whenever a reminder is created or answered.
- A **one-minute cron** (`node-cron`, timezone-aware, `noOverlap`) checks for
  due sessions, sends the Telegram message and stores a row in `reminders`.
- `reminders` has a unique index on `(session_id, due_at)`. Insert is
  `ON CONFLICT DO NOTHING`, so a restart — or two ticks racing — can never
  deliver the same slot twice. On startup the bot also runs one catch-up tick.
- A delivered but unanswered reminder past its grace period is marked
  **Missing**: an update row with `status = 'missing'` and the text
  "No update received…". No progress is invented.
- Breaks and `/end` close outstanding reminders as `skipped`; a Telegram
  delivery failure marks the reminder `failed`, never `missing`.
- The Telegram `getUpdates` offset is persisted in
  `.data/telegram-offset.json` **before** a message is handled, so a crash can
  at worst drop one message — it never replays `/work` or answers a check-in
  twice.

---

## Dashboard

| Page | Contents |
| --- | --- |
| **Live board** (`/`) | Totals (working, on break, finished, not checked in, missing updates, hours), one card per employee with current task, progress bar, worked/break time, last update, and the full day's activity feed |
| **Employee** (`/employees/[id]`) | Session history, tasks, every update, breaks, open session/task |
| **Reports** (`/reports`) | Daily and monthly tables with per-employee aggregates, plus Excel downloads |
| **Settings** (`/settings`) | Reminder interval, grace period, working hours, reminder switch, database + bot status |

The board refreshes itself; the numbers are computed on the server from the
database, so what you see is the stored truth.

### Excel export

- **Daily** (`/api/export?type=daily&date=YYYY-MM-DD`) — sheets `Summary`,
  `Sessions`, `Breaks`, `Updates`.
- **Monthly** (`/api/export?type=monthly&month=YYYY-MM`) — sheets `Summary`,
  `Daily`, `Updates`.

Both are generated with `exceljs`, styled, with frozen headers and real date
cells. Download links are on the Reports page.

---

## Security notes

- The dashboard is protected by an HMAC-SHA256 signed, `HttpOnly`, `SameSite=Lax`
  cookie that expires after 12 hours. Every dashboard page and the export API
  check it on the server; there is no client-side-only gate.
- Login is rate limited per IP (5 attempts / 5 minutes).
- Secrets stay in `.env` (git-ignored). `.env.example` holds placeholders only.
- The bot only acts on **private** chats and stores nothing but the Telegram id,
  display name and the work updates the employee sends.

## Privacy / scope

The bot deliberately does **not** monitor screens, keystrokes, files or
processes. It only records attendance, the task title, progress notes and
blockers that the employee chose to send.

---

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dashboard in development mode (`0.0.0.0:3000`) |
| `npm run build` / `npm start` | Production build / serve |
| `npm run bot` | Telegram long polling + check-in scheduler |
| `npm run db:push` | Create the schema (Postgres or SQLite) |
| `npm run seed` | Insert 4 fictional demo employees (local DB only) |
| `npm test` | Bot flow + scheduler + reports, then the real Telegram and AI HTTP clients |
| `npm run lint` | ESLint |

`npm test` runs two suites and exits non-zero if either check fails:

1. `scripts/smoke.ts` drives the real handler and scheduler against a throwaway
   SQLite database with a fake Telegram transport and a controllable clock:
   commands, buttons, missing updates, breaks, dedupe, reports, Excel and auth.
2. `scripts/client-tests.ts` stubs `fetch` and runs the real code in
   `src/lib/telegram.ts` and `src/lib/ai.ts`: request URLs, payloads, keyboard
   markup, error envelopes, voice-file downloads, multipart transcription and
   JSON summary parsing — including the failure paths that must degrade to
   `null` instead of inventing data.

Neither suite needs network access, Supabase or a bot token.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Bot prints `TELEGRAM_BOT_TOKEN is missing` | `.env` not created, or you started the bot from another folder |
| Bot starts but nobody gets messages | The employee must message the bot first (`/work`); check the bot is not blocked |
| `getaddrinfo ENOTFOUND db.<ref>.supabase.co` | Use the **Session pooler** URI from Supabase instead of the direct host |
| `password authentication failed` | The password in `DATABASE_URL` is wrong or not URL-encoded (`@` → `%40`) |
| Dashboard keeps redirecting to `/login` | `AUTH_SECRET` changed (all sessions invalidated), or cookies are blocked |
| No check-ins arrive | Outside `WORK_START`–`WORK_END` in `APP_TIMEZONE`, session ended, on break, or `REMINDERS_ENABLED=false` |
| Times look shifted | Everything is stored in UTC; set `APP_TIMEZONE` to your zone |
| SQLite `database is locked` | Do not run two bot processes; check `pm2 list` |
| Port 3000 already in use | `npm run dev -- -p 3001` |

---

## Project layout

```
src/
  app/
    (dashboard)/          live board, employee page, reports, settings
    login/                admin sign-in
    api/auth/{login,logout}, api/export
  components/             UI kit, sidebar, login form, auto-refresh
  lib/
    bot/                  handler (commands, buttons, questions), scheduler, copy
    db/                   portable schema, SQLite/Postgres executor, queries
    ai.ts                 optional transcription + summary
    excel.ts              daily / monthly workbooks
    reports.ts            daily, monthly and per-employee aggregation
    time.ts               IST helpers, working hours, durations
    auth.ts, session.ts   signed admin cookie
scripts/
  bot.ts                  long polling + cron entrypoint
  migrate.ts              create schema
  seed.ts                 demo data
  smoke.ts                end-to-end bot/scheduler test (npm test)
  client-tests.ts         Telegram + AI HTTP client tests with stubbed fetch
supabase/schema.sql       the same schema for the Supabase SQL editor
```
