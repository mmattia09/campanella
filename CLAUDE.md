# CLAUDE.md

Campanella: self-hosted, mobile-first Italian school planner on top of one Google
Calendar. Next.js 16 (App Router, Turbopack) + TypeScript + Tailwind v4, pnpm 12,
Node 24+. See @AGENTS.md: this Next.js version differs from older ones — read
`node_modules/next/dist/docs/` before using an unfamiliar API.

## Commands

```bash
pnpm dev          # http://localhost:3000 (needs .env.local, see .env.example)
pnpm lint         # eslint
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest (pure modules only, src/**/*.test.ts)
pnpm build        # standalone output in .next/standalone
pnpm check        # all of the above, run before every push
```

## Architecture

- **Source of truth is Google Calendar.** Never add tables for school data.
  SQLite (`src/lib/db.ts`, `node:sqlite`) holds only: `kv` (owner, chosen
  calendar, timetable, colours), `oauth` (single row of tokens), `api_tokens`
  (hashed, scoped bearer tokens for `/api/*`, `src/lib/api-tokens.ts`), `inbox`.
- **Event description block** (`src/lib/meta.ts`): app data is JSON between
  `--- campanella ---` and `--- /campanella ---`. Always go through
  `updateDescription`/`buildDescription`; never write a description by hand —
  the user's free text must survive. Schema changes stay backwards compatible
  (optional fields, `v: 1`).
- `src/lib/time.ts` — all date/time logic, explicitly Europe/Rome via Intl.
  Calendar days are `YYYY-MM-DD` strings, wall times `HH:mm`. Never use
  `new Date().getHours()`/`toLocaleDateString()` without a time zone.
- `src/lib/google.ts` — OAuth client, token persistence, `withGoogle()` maps
  failures to `ReconnectError` (token gone → reconnect UI) or `GoogleError`
  (Italian user-facing message). `SetupError` = no calendar chosen.
- `src/lib/events.ts` — Calendar CRUD, `normalize()` to `CalEvent`. Actions
  decide on the latest state with `readEvent` (the snapshot, else Google; never
  `getEvent`, which is cached per request); `getEvent`/`listEvents` are
  React-`cache`d per request and read an in-memory snapshot of a window around
  today (`syncEvents`: changes only, via `updatedMin`, with a full read every
  15 minutes, on a new day and from "Aggiorna"; `CalendarSync` asks
  `GET /api/sync` after navigations; mutations update it via
  `cachePut`/`cacheDrop`, which keep Google's raw events too). Ask Google only
  for `EVENT_FIELDS`. The snapshot is
  used only while Google is connected. `NotFoundError` (a `GoogleError`) = event
  deleted; `Failure.notFound` lets pages answer 404.
- **Saves never wait for Google** (`src/lib/writes.ts`): inside an action,
  `createEvent`/`updateMeta`/`patchEvent`/`deleteEvent` change the snapshot at
  once and queue the request (one at a time, in order; event ids for new events
  are chosen by the app). The action's writes form a batch, returned as
  `ActionResult.batch`; `useAction` hands it to `CalendarSync`, which follows it
  through `/api/sync?batches=` and, on failure, shows the error and reopens the
  form with what was typed (`saves.ts`, `useFailedDraft`; forms pass
  `exec(fn, onOk, { draft })`). After a failure the next sync reads Google in
  full. SQLite changes made along with Google writes register an undo with
  `ifSaveFails`. The organise page with a token writes inline (`writeInline`):
  it has no way to hear of a failure later.
- `src/lib/event-model.ts` — client-safe types and pure logic: `classify`,
  `isOral` (an interrogazione is a `verifica` with `meta.oral`, so every rule for
  tests applies), `layoutDay` (side-by-side columns), `collectTasks` (progress),
  `needsOutcome`.
- `src/lib/tasks.ts` — tasks (`meta.tasks` on an event) and sessions
  (`meta.allocations` on session events or existing homework blocks).
- `src/app/actions.ts` — all server actions (they end with `refresh()` of the
  current page: `run(fn, { after })`); each returns `ActionResult`
  (`{ok:true,data}` or a `Failure`) instead of throwing, and authorises via
  session or an inbox organise token (`authorize(token)`).
- Sign-in: Google OAuth only (`src/app/api/auth/*`), ending in the
  `createSessionValue` cookie for the owner (passkeys were removed in 0.4.0).
  Signed cookies go through `sealValue`/`unsealValue` with a distinct `purpose` each.
- Pages in `src/app/(app)` require the session (layout calls `requireUser`);
  `src/proxy.ts` only does a cheap cookie-presence redirect. Public:
  `/login`, `/organizza/[token]`, `/api/*` (own auth).
- Detail and add pages (`/evento/[id]`, `/aggiungi`, `/compiti/[id]`,
  `/compiti/nuovo`, `/inbox/[id]`, `/impostazioni/{orario,calendario}`) open in
  the side drawer when reached from inside the app: `@drawer/(.)…` re-exports
  the page, `DrawerShell` (`src/components/drawer.tsx`) shows it. Loaded
  directly they are full pages. Code that finishes on such a page leaves with
  `useLeave()` (closes the drawer, or navigates on a full page); a form that
  becomes what it created goes there with `useReplace()` and tells `exec` so
  (`replaced: true`), so "Indietro" skips the form and a failed save finds it.
  While the drawer is open the page under it is `inert`.
- Forms end with `FormBar` (the button says what is `missing`) and keep unsent
  text with `useKeptDraft`/`useKeepTyped`. Messages with no place of their own go
  through `toast()`/`toastError()` (`toast.tsx`), which can offer an undo.
- `scripts/fake-calendar.mjs` + `GOOGLE_API_ROOT`: a fake Calendar API with
  made-up data for local testing (see README → Development); `WRITE_DELAY_MS`
  and `POST /fake/fail-next` try slow and failing saves.
- Pages load Google data with `load()` and render `<GoogleProblem>` on failure —
  don't throw from server components (production hides error messages).

## Conventions

- UI text in Italian; code, comments, commits and README in English.
- Mobile-first; reuse the utilities in `globals.css` (`card`, `btn-*`, `input`,
  `chip`, `label`, `section-title`) and theme tokens (`bg-surface`, `text-muted`…),
  which handle light/dark.
- Inputs stay at 16px (iOS zoom).
- Client components must not import zod (directly or through a module):
  schemas live apart, e.g. `schedule-schema.ts` next to `schedule.ts`.
- Keep logic that can be pure in `event-model.ts`/`schedule.ts`/`meta.ts`/`time.ts`
  and cover it in `src/lib/__tests__`.
- No native npm modules: the Docker build runs on the build platform and ships
  to amd64 and arm64 (sharp is excluded from tracing in `next.config.ts`).
- Keep the image small: the runtime stage is bare Alpine + libstdc++ + a stripped
  `node` binary. App icons are static PNGs (`public/icons/`, `src/app/apple-icon.png`)
  rather than `next/og` routes, which would pull ~3 MB of renderer into the image;
  don't add `next/font` or `next/image` without revisiting the tracing excludes.
- Small commits; run `pnpm check` before pushing. `main` builds and pushes
  `ghcr.io/mmattia09/campanella:{latest,sha-…}` for amd64+arm64.
