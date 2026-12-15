# Campanella

[![CI](https://img.shields.io/github/actions/workflow/status/mmattia09/campanella/ci.yaml?branch=main&label=CI&style=for-the-badge)](https://github.com/mmattia09/campanella/actions/workflows/ci.yaml)
[![Docker image](https://img.shields.io/github/actions/workflow/status/mmattia09/campanella/docker-image.yaml?branch=main&label=docker&style=for-the-badge)](https://github.com/mmattia09/campanella/actions/workflows/docker-image.yaml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)](LICENSE)

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![PNPM](https://img.shields.io/badge/pnpm-12-F69220?style=for-the-badge&logo=pnpm&logoColor=white)](package.json)
[![Google Calendar](https://img.shields.io/badge/Google_Calendar-API-4285F4?style=for-the-badge&logo=googlecalendar&logoColor=white)](https://developers.google.com/calendar)
[![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?style=for-the-badge&logo=docker&logoColor=white)](docker-compose.yml)

A self-hosted school planner that lives on top of Google Calendar: the
timetable's real periods, tests and events dropped onto "the 3rd hour of
Tuesday" in two taps, homework with estimated hours split into sessions, and an
inbox you can fill from an iPhone Shortcut.

**The calendar is the database.** Campanella has no copy of your school data:
it reads and writes one Google calendar dedicated to school, and keeps what
Google has no field for — whether a test actually happened, a task's estimated
hours, which session belongs to which task — in a delimited block inside the
event description, next to whatever you wrote there yourself. The interface is
in Italian, mobile-first, follows the system's light/dark theme and installs on
an iPhone as a PWA.

## Features

- **One school calendar** — sign in with Google and pick the calendar you use for
  school; Campanella never touches the others. Tokens refresh on their own; when
  Google revokes them the app says so and offers a one-tap reconnect.
- **Passkeys** — after the first Google sign-in, add a passkey in *Impostazioni* and
  sign in with Face ID, Touch ID or a security key, no Google round trip. Google
  stays connected in the background for the calendar itself.
- **Timetable by weekday** — entry, exit and the time slots of each *ora*, set per
  day because Monday's periods need not match Friday's. **Proponi dal calendario**
  reads the last four weeks of lessons and proposes the slots (double lessons are
  split into hours); everything stays editable by hand.
- **Day and week views** — the real school periods shaded and numbered (1ª, 2ª…),
  every calendar event on top, and a "now" line. Overlapping events sit side by
  side, so a test scheduled during a lesson appears *next to* the lesson rather
  than replacing it.
- **Quick add** — a test (*verifica*), a substitution (*supplenza*) or a generic
  event, each with its own Google colour (`colorId`). Place it on school periods ("3ª ora", or 2ª–4ª for a
  multi-hour block shown across every period it covers), at a free time, or for the
  whole day. Tapping an empty period in the calendar, or *Aggiungi in quest'ora* on a
  lesson, opens the form pre-filled (the lesson's subject included).
- **"È successo?"** — once a test or event is over, the app asks: **sì**, **no**,
  or **spostato** (pick the new slot and the event moves there, keeping a history
  of where it was). The answer is saved in the event. A timed test or
  substitution of its own takes the place of the lessons it overlaps: after a
  confirmation, **sì** gives its time back from those lesson occurrences (only
  that day's: the series stays) and **no** deletes the test or substitution
  itself. A lesson covered whole is deleted, one covered at the start or end is
  shortened (a substitution 9:35–10:25 over a lesson 9:35–11:15 leaves
  10:25–11:15), one covered in the middle is split in two; leftovers under 15
  minutes go, and a lesson holding homework is left alone. Any other event
  (an outing, a competition) does the same only when asked: **Sì, al posto
  delle lezioni**, or **Al posto delle lezioni** on the event's page. A lesson
  occurrence renamed into a test in Google Calendar is left alone.
- **Homework with estimated hours** — title, subject, due date and hours. Store it
  on its own all-day event on the due date, or attach it to an existing event
  (the lesson it is due for). Split it into sessions over several days — 3 h =
  1 h today + 2 h on Thursday — either as new calendar events or inside the
  *Compiti*/*Studio* blocks already in your calendar. The task shows how many
  hours are still unassigned, and sessions are ticked off as you go.
- **Inbox + REST API** — `POST /api/inbox` with a bearer token adds a task "to
  organise later" and answers with a link to a phone-friendly page where you edit
  the fields, place the task and plan its sessions in a few taps.
- **Your notes are safe** — Campanella only ever rewrites its own block; free text
  in the description, before or after it, is preserved, even after editing the
  event in Google Calendar's web editor (which turns descriptions into HTML).
- **Europe/Rome everywhere** — every date and time is converted with an explicit
  time zone, so DST changes and a server running in UTC don't shift a lesson.
- **Installable** — add it to the iPhone home screen: standalone, safe-area aware,
  with its own icon.

## How it works

One Next.js container and one SQLite file. The app talks to the Google Calendar
API on the server; the browser never sees a Google token. Pages read from an
in-memory copy of the calendar (about two months back and six ahead), so moving
between them doesn't wait for Google: after each navigation the app checks
Google in the background (at most every 20 seconds) and re-renders only if
something changed, and **Aggiorna** reads it right away.

Saving doesn't wait for Google either: a change shows at once and goes to
Google right after, in order. If Google refuses it (offline, a revoked
account), the app says so and reopens the form with what you typed; a change
made from a list (a task ticked off) goes back to how it was. A save waiting
for Google is lost if the container restarts in that second or so.

What goes where:

| Data                                              | Stored in                              |
| ------------------------------------------------- | -------------------------------------- |
| Lessons, tests, events, homework, sessions        | Google Calendar events                 |
| Outcome, estimated hours, task ids, allocations   | The event description, Campanella block |
| OAuth tokens, passkeys, calendar, timetable, colours | SQLite (`DATABASE_PATH`)            |
| Inbox items not yet organised                     | SQLite                                 |

The block looks like this, appended after your own text:

```
Portare la calcolatrice

--- campanella ---
{"v":1,"kind":"verifica","subject":"Fisica","periods":[2,3],"outcome":{"status":"si","at":"2026-12-03T11:02:00.000Z"}}
--- /campanella ---
```

A homework task is a `tasks` entry on the event it belongs to (its own all-day
event, or one you attached it to). A session is an `allocations` entry —
`{"taskId": "t_…", "hours": 1.5, "done": false}` — on the event where the work
happens: a dedicated session event, or an existing homework block that can host
sessions of several tasks. Progress is computed from those entries every time,
so there is nothing to drift out of sync. If the JSON is damaged by hand, the app
refuses to overwrite it and tells you which event to fix.

## Installation

### Requirements

- [Docker](https://docs.docker.com/get-docker/) with Compose. The image is prebuilt
  for `linux/amd64` and `linux/arm64` (Raspberry Pi, Apple silicon) by GitHub
  Actions and published to GHCR.
- A Google account and a Google Cloud project (free) for the OAuth client.
- For local development only: Node 24+ and pnpm 12.

### Google Cloud setup

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a
   project (e.g. *Campanella*).
2. **APIs & Services → Library**: enable the **Google Calendar API**.
3. **APIs & Services → OAuth consent screen** (*Google Auth Platform*):
   - User type **External**; app name, your email as support and developer contact.
   - **Data access / Scopes**: add `openid`, `email`, `profile`,
     `.../auth/calendar.calendarlist.readonly` and `.../auth/calendar.events`.
   - **Audience**: add your Google account as a test user (needed until the next step).
4. **Publish the app: Audience → Publishing status → *Publish app* (In production).**
   This matters: while the app is in **Testing**, Google expires refresh tokens
   after **7 days**, and Campanella would ask you to sign in again every week. In
   production the token lasts until you revoke it. The app does **not** need to go
   through Google's verification for personal use: you will see an *"unverified
   app"* warning on the consent screen — choose *Advanced → Go to Campanella* — and
   unverified apps are capped at 100 users, which is 99 more than needed.
5. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type **Web application**.
   - **Authorized redirect URI**: `BASE_URL` + `/api/auth/callback`, exactly — e.g.
     `https://campanella.example.com/api/auth/callback`, and
     `http://localhost:3000/api/auth/callback` for local development.
   - Copy the **client ID** and **client secret** into `.env`.

### Run it

```bash
mkdir campanella && cd campanella
curl -O https://raw.githubusercontent.com/mmattia09/campanella/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/mmattia09/campanella/main/.env.example
# Edit .env — at minimum:
#   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET → from the steps above
#   AUTH_SECRET → openssl rand -base64 32
#   BASE_URL    → the address you open the app at
docker compose up -d
```

#### With Portainer

**Stacks → Add stack**, name it `campanella`, and either paste
[`docker-compose.yml`](docker-compose.yml) in the *Web editor* or choose
*Repository* with `https://github.com/mmattia09/campanella` and compose path
`docker-compose.yml`. Under *Environment variables* add `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` and `BASE_URL` (optional: `APP_PORT`,
`CAMPANELLA_TAG`), then *Deploy the stack*. The deploy stops with a
clear message if a required one is missing. The data lives in the
`campanella_campanella-data` volume; *Pull and redeploy* updates the image.

Open `BASE_URL`, sign in with Google, pick the school calendar, then check the
timetable (**Proponi dal calendario** fills it in from your lessons). The first
Google account that signs in owns the instance; any other account is refused.

To update: `docker compose pull && docker compose up -d`. Images are tagged
`latest` (newest `main`), the release version for each
[release](https://github.com/mmattia09/campanella/releases) (`0.3.0`, and `0.3`
for its patches — no leading `v`), `sha-<short>` and the full commit SHA. To pin
a release, set `CAMPANELLA_TAG=0.3.0`.

### Configuration

| Variable               | Purpose                                                                       |
| ---------------------- | ----------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | OAuth client ID (Web application).                                            |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret.                                                          |
| `AUTH_SECRET`          | Signs the session cookie; ≥ 32 characters (`openssl rand -base64 32`).        |
| `BASE_URL`             | Public URL, no trailing slash. Redirect URI is `BASE_URL/api/auth/callback`. Cookies are `Secure` when it is `https://`. |
| `API_TOKEN`            | Deprecated. Imported once into **Impostazioni → Token API** (same value, inbox scopes); remove it afterwards. |
| `DATABASE_PATH`        | SQLite file (image default `/data/campanella.db`, on the `/data` volume).     |
| `TZ`                   | Process time zone for logs (`Europe/Rome`). Dates are always computed in Europe/Rome regardless. |
| `APP_PORT`             | Compose only: host port (default `3000`).                                     |
| `CAMPANELLA_TAG`       | Compose only: image tag (default `latest`).                                   |

### Behind a proxy

Put it behind any HTTPS reverse proxy or tunnel (Caddy, Traefik, Cloudflare
Tunnel) and set `BASE_URL` to the public `https://` address — it is used for the
OAuth redirect, for the links the API returns and to decide whether cookies are
`Secure`. iOS only offers *Add to Home Screen* as a standalone app over HTTPS.

### Passkeys

Passkeys are bound to the hostname of `BASE_URL` and only work over HTTPS (or on
`localhost` during development): register them on the address you actually use,
since a passkey made on one hostname is not offered on another. Sign in with
Google once, then **Impostazioni → Passkey → Aggiungi una passkey**; the login
page shows **Accedi con passkey** as soon as one exists. Passkeys are
discoverable, so no email is typed, and user verification (Face ID, Touch ID,
PIN) is required. Only the owner can register them. Removing one in the app
revokes it on the server; delete it from the device's keychain too. The Google
connection is independent: if it expires, a passkey still signs you in and the
app shows the *Ricollega* banner.

### Backups

The database holds the OAuth tokens, passkeys, API tokens (hashed), settings and inbox. Your school
data is in Google Calendar and needs nothing from Campanella to survive.

- **Download** a consistent snapshot from **Impostazioni → Backup**, or from a
  script (e.g. a nightly cron job):

  ```bash
  curl -fsS -H "Authorization: Bearer $TOKEN" -o "campanella-$(date +%F).db" https://campanella.example.com/api/backup
  ```

  `$TOKEN` is a token with the *Scaricare i backup* scope (see [API tokens](#api-tokens)).
  The file contains your Google refresh token: keep it somewhere private.
- **Restore**: stop the container, copy the file into the volume as
  `campanella.db` (removing any `campanella.db-wal`/`-shm` next to it), start it
  again. With the same `AUTH_SECRET` and `BASE_URL`, sessions and passkeys keep working.

## Usage

- **Oggi** — today's timeline, events waiting for an "è successo?", homework due
  this week and upcoming tests.
- **Calendario** — day or week; tap an event to open it, tap an empty period to
  add something there.
- **Aggiungi** — *Verifica*, *Supplenza* or *Evento*, then day → periods (tap one, tap another
  for a range) or a free time.
- **Compiti** — open tasks with progress and unassigned hours; in a task, pick a
  day and either an existing homework block or a time for a new session.
- **Inbox** — tasks sent from the Shortcut; open one to place it.

### iOS Shortcut ("Comando Rapido")

Create a shortcut, e.g. *Nuovo compito*:

1. **Chiedi input** (*Ask for Input*) — "Cosa devi fare?" → text.
2. *(optional)* **Chiedi input** again for the subject, and **Scegli dal menu** /
   **Chiedi input** of type *Data* for the due date, formatted with **Formatta data**
   using the custom format `yyyy-MM-dd`.
3. **Ottieni contenuto dell'URL** (*Get Contents of URL*):
   - URL: `https://campanella.example.com/api/inbox`
   - Metodo: **POST**
   - Intestazioni: `Authorization` = `Bearer <token>`, a token with the
     *Aggiungere all'inbox* scope
   - Corpo richiesta: **JSON** with the fields `title` (the first input) and,
     optionally, `subject`, `due`, `notes`, `hours` (number or text like `1,5`).
4. **Ottieni valore del dizionario** (*Get Dictionary Value*) — key `url` from the
   contents of the URL.
5. **Apri URL** (*Open URLs*) — the dictionary value.

The page opens in Safari, where the PWA's session cookie doesn't exist — that's
fine: the link carries a 256-bit random token that only grants access to that one
inbox item and the task created from it. It keeps working afterwards, to plan
the sessions, and is purged 30 days after the task is organised.

### API tokens

Create them in **Impostazioni → Token API**: a name and the scopes it may use.
The token (`cmp_…`) is shown once; only a SHA-256 of it is stored, with when it
was last used. Revoke it there when a phone or script no longer needs it.

| Scope         | In the app               | Allows                                  |
| ------------- | ------------------------ | --------------------------------------- |
| `inbox:write` | Aggiungere all'inbox     | `POST /api/inbox` (the Shortcut)         |
| `inbox:read`  | Leggere l'inbox          | `GET /api/inbox`, with each item's organise link |
| `backup`      | Scaricare i backup       | `GET /api/backup`: the database, Google refresh token included |

Give the Shortcut only `inbox:write`, and a backup script only `backup`.
An `API_TOKEN` still set in the environment from older versions is imported once
as a token with `inbox:write` and `inbox:read`, so an existing Shortcut keeps
working; revoke it or remove the variable when you have replaced it.

### API

```bash
curl -X POST https://campanella.example.com/api/inbox \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Esercizi pag. 112","subject":"Matematica","due":"2026-12-10","hours":1.5}'
```

```json
{
  "id": "5c0f…",
  "url": "https://campanella.example.com/organizza/Xq3…",
  "item": { "title": "Esercizi pag. 112", "subject": "Matematica", "due": "2026-12-10", "notes": null, "hours": 1.5, "createdAt": "…" }
}
```

| Method & path      | Description                                                    |
| ------------------ | -------------------------------------------------------------- |
| `POST /api/inbox`  | Add an item (`title` required; `subject`, `due` `YYYY-MM-DD`, `notes`, `hours`). JSON or form body. `201` with `url`. |
| `GET /api/inbox`   | List items not yet organised, each with its `url`.             |
| `GET /api/backup`  | The SQLite database (see [Backups](#backups)). Token with `backup`, or the owner's session. |
| `GET /api/health`  | `{"ok":true}` when the database answers (used by the Docker healthcheck). |

Errors: `401 unauthorized` (missing or revoked token), `403 forbidden` (the
token lacks the scope), `400 bad_request` with `issues`.

## Decisions

Where the brief left room, the simplest option won:

- **No Auth.js.** It is a single-owner app whose real job is keeping one Google
  refresh token alive. A direct OAuth flow (`@googleapis/calendar`'s client) plus
  an HMAC-signed session cookie is less code than adapting Auth.js to persist and
  refresh tokens in SQLite, and has no beta dependency. The first account to sign
  in becomes the owner.
- **Passkeys via [SimpleWebAuthn](https://simplewebauthn.dev)**, as a second way into
  the same owner account rather than a separate one. Challenges travel in a
  short-lived, HMAC-signed, `SameSite=Strict` cookie and are consumed on first
  use, so there is no extra table for them. No attestation is requested.
- **`node:sqlite` instead of better-sqlite3/Drizzle.** Four small tables don't
  need an ORM, and Node's built-in driver means no native module — so the Docker
  build runs once natively and the same output ships for amd64 and arm64.
- **Narrow scopes**: `calendar.calendarlist.readonly` to list calendars and
  `calendar.events` to edit events, rather than full `calendar`.
- **Tasks live in the calendar too.** A task is stored on an event (its own
  all-day event on the due date, or one you attach it to); sessions are
  allocations on the events where you'll do the work. The app scans a window of
  60 days back and 180 ahead to find them.
- **Homework blocks** are recognised by title (*compiti*, *studio*, *homework*) or
  because they already host sessions. Tests already in your calendar are
  recognised by title (*verifica*, *interrogazione*, *compito in classe*…) and get
  the "è successo?" prompt too, for three weeks after they end.
- **Lessons** are timed recurring events, or titles in brackets such as
  `[ matematica ]` (shown without them); `[ ricreazione ]`/*intervallo* are
  breaks (left out of the time grid: the gap between periods already shows them), and *homework*/*study*/*compiti* blocks host sessions. The timetable
  proposal reads lessons between 07:00 and 16:00, at most 3 hours long, and splits
  double lessons where single lessons end on other days.
- **"Spostato" moves the event** to the new slot (the history is kept in the
  block) and the question is asked again once the new date has passed.
- **Organise links don't need a session**: Shortcuts open Safari, not the
  installed PWA, so a long random token is the credential. It reaches only that
  item's task and its sessions, and pages are served with `Referrer-Policy:
  no-referrer` so the link never leaks to other sites.
- **Sessions are stateless** signed cookies valid for 180 days. To sign out every
  device at once, change `AUTH_SECRET` and restart.
- **Fixed time zone.** The app computes in Europe/Rome explicitly; `TZ` only sets
  the container's clock for logs.
- **Cache Components off.** Every page is per-request data from Google; Next 16's
  previous, fully dynamic model is simpler here.
- **No service worker.** iOS installs the PWA from the manifest alone, and the app
  is useless offline anyway (Google Calendar is the data).
- **Deleting from the app** is limited to events Campanella created, plus what
  "è successo?" removes or shortens after asking (the lesson time a test,
  substitution or outing took, or a test or substitution that didn't happen); everything else is edited in
  Google Calendar.

## Development

```bash
pnpm install
cp .env.example .env.local   # add a localhost redirect URI to the OAuth client
pnpm dev                     # http://localhost:3000
```

Without a Google account, run against a fake calendar of made-up lessons,
tests and tasks around today (in memory, reset on restart):

```bash
node scripts/fake-calendar.mjs --seed-db ./data/dev.db   # owner, calendar and a fake token
node scripts/fake-calendar.mjs &                          # http://localhost:4010
DATABASE_PATH=./data/dev.db GOOGLE_API_ROOT=http://localhost:4010/ pnpm dev
```

Sign in with a passkey, or make a session cookie for `owner@example.com`.
`GOOGLE_API_ROOT` is for development only.

Saves reach Google in the background. To see how the app behaves when Google
is slow or refuses a change:

```bash
WRITE_DELAY_MS=2000 node scripts/fake-calendar.mjs &     # every write takes 2 s
curl -X POST http://localhost:4010/fake/fail-next        # the next write fails
```

Before pushing, make sure these pass — CI runs the same checks:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Tests are Vitest on the pure modules — the description block, Europe/Rome
conversions across DST, the side-by-side layout, task progress, timetable
inference — so they need neither Google nor a database. See [CLAUDE.md](CLAUDE.md)
for the architecture and conventions.

## Authors and acknowledgment

Made by [@mmattia09](https://github.com/mmattia09). Written with
[Claude Code](https://claude.com/claude-code).

## License

[MIT](LICENSE).

## Project status

**New.** Feature-complete for the first version, tested on the pure logic and
smoke-tested locally, not yet run against a real school year. Expect rough edges
around unusual calendars (multi-day timed events, very irregular timetables).
