# SlotBack

[![CI](https://github.com/GihanthaDeshabi/Slotback-/actions/workflows/ci.yml/badge.svg)](https://github.com/GihanthaDeshabi/Slotback-/actions/workflows/ci.yml)

**Cancelled-appointment recovery for businesses that work with bookings.** A NestJS API, PostgreSQL and a Next.js app, built around one hard question: when a customer cancels, how do you give the free time to the next right person without ever giving it to two?

SlotBack asks the first suitable person on the waitlist, waits for an answer, then asks the next. An accepted time is held until staff confirm it. The project runs locally with five fictional businesses: a salon, physiotherapy, tutoring, vehicle service and a dental practice. Messages are simulated.

![Overview at 1:12 pm: a cancelled 4:00 pm haircut is on offer to the next person](docs/screenshots/overview.png)

| | | |
|---|---|---|
| ![Offer](docs/screenshots/offer-phone.png) The customer gets a private link with a deadline | ![Held](docs/screenshots/held-phone.png) Accepting holds the time; it is not a booking yet | ![Confirmed](docs/screenshots/confirmed-phone.png) The business confirms, and the page says so |

| | |
|---|---|
| ![Diary conflict](docs/screenshots/overview-conflict.png) A walk-in clash stops the confirmation | ![Dark mode](docs/screenshots/review/overview-1440-dark.png) Dark mode |

## What it does

- **Calendar:** day and week views, booking, moving, cancelling, blocked time, attended, paid and no-show. Providers can have several working periods a day, and services can need time afterwards.
- **Waitlist:** a public form and staff entry, preferences, pause, leave and rejoin. The order is first come, first served, and visible.
- **Recovery:** one offer at a time, a deadline, a hold, and a confirmation by staff. Every skipped person has a reason in plain words.
- **Customer pages:** accept, decline or leave the waitlist without an account.
- **Reports:** attended recovery rate and recovered sales, with a separate estimate that shows its assumptions.
- **Business settings:** type of business, ten currencies, team, hours, services, prices, offer and hold times, quiet hours, two roles. The type changes words and icons only, never a rule.
- **Practice mode:** a simulated inbox and a clock you can move, so ten minutes take one click.

## What is interesting inside

| Problem | Solution | Where |
|---|---|---|
| A customer accepts while staff book the same time | Bookings and holds share one table with a PostgreSQL exclusion constraint, so an overlap cannot be stored | [reservation_guards](apps/api/prisma/migrations/20261230000200_reservation_guards/migration.sql) |
| A hundred taps on one offer | A row lock, a check inside the lock and an idempotency key: one hold, and a retry gets the same receipt | [recovery.service.ts](apps/api/src/recovery/recovery.service.ts) |
| Two openings choose the same person at once | A partial unique index allows one live offer for each person; the loser searches again | [database.ts](apps/api/src/core/database.ts) |
| The server restarts while an offer is running | Deadlines are rows, not timers, and are caught up at startup | [recovery.scheduler.ts](apps/api/src/recovery/recovery.scheduler.ts) |
| A message is lost, or sent twice | The message is stored with its cause in one transaction, with a unique key for each fact | [delivery.service.ts](apps/api/src/delivery/delivery.service.ts) |
| A chat app previews the link | `GET` never changes anything, and the token sits after `#`, where servers and logs do not see it | [public.controller.ts](apps/api/src/public/public.controller.ts) |
| One business must never reach the data of another | The business comes from the session, and 32 two-column foreign keys refuse mixed links | [ownership migration](apps/api/prisma/migrations/20261231000200_buffers_shifts_ownership/migration.sql) |
| Times looked right but were stored 5½ hours off | The database session always uses UTC; a migration corrects old rows | [utc_instants](apps/api/prisma/migrations/20261231000300_utc_instants/migration.sql) |
| A demo needs time to pass | One injected clock for each business. Skipping time runs the normal rules, deadline by deadline | [clock.ts](apps/api/src/core/clock.ts) |

## Run it

You need [Node.js 22.12+ or 24+](https://nodejs.org/) and **one** of these: [PostgreSQL 14+](https://www.postgresql.org/download/) installed, or Docker running.

```
npm ci
npm run setup
npm run dev
```

Then open **http://localhost:3000**.

| Account | Role |
|---|---|
| `maya@palmandpine.example` | Owner: everything |
| `ruvi@palmandpine.example` | Receptionist: calendar, waitlist, recoveries |
| `inaya@coralandcomb.example` | Owner of a second, separate business without practice tools |

The password for all three is `DEMO_PASSWORD` in `.env` (by default `SlotBack!2026`).

**Five practice businesses.** `npm run build`, then `npm run practice` opens a second copy of the app at **http://localhost:3200** with a database of its own. The sign-in page lists the businesses. The password is made on your computer and written to `SlotBack-Academy/Private/Practice-Access.md`, which Git ignores.

Your existing PostgreSQL databases are not touched: without Docker, SlotBack uses the installed programs to run its own small server on a free port, with its files in `.local/`. `npm run setup` creates `.env` with random secrets and is safe to repeat; it keeps your values and data. After an update, stop the app and run `npm ci`, `npm run setup` and `npm run build`, so that new migrations are applied.

| Command | |
|---|---|
| `npm run dev` | Web and API with hot reload. `Ctrl C` stops both |
| `npm run build`, then `npm start` | The production build, which is faster to click through |
| `npm run practice` | Five fictional businesses on ports 3200 and 4200. Needs a build |
| `npm run check` | Lint, types and unit tests |
| `npm run test:integration` | API tests against a real PostgreSQL |
| `npm run test:race` | Simultaneous requests; writes [the measured results](docs/evidence/race-results.json) |
| `npm run test:e2e` | Browser tests. Needs `npm run build` and, once, `npx playwright install chromium` |
| `npm run docs:pdf`, `npm run docs:verify` | Make and check the learning guides as PDF |
| `npm run db:stop` | Stop SlotBack's database. `db:start` and `db:status` also exist |

**Port already in use?** Set `WEB_PORT` or `API_PORT` in `.env`. **Database problem?** Look in `.local/postgres.log`.

### Two-minute demo

The demo day is Wednesday 30 December 2026, 1:00 pm.

1. Sign in as Maya. Open the **4:00 pm haircut** with Anu Silva, then choose **Cancel & find a replacement**.
2. The time is offered to Amaya. Press **Skip 10 min**. Amaya's offer expires, Nimal needs 90 minutes and is skipped, and Sithu is next.
3. Open **Practice inbox** and choose **Open as customer** for Sithu. Accept. Refresh: the page still says "Waiting for Palm & Pine to confirm".
4. Back in the overview, press **Confirm booking**. The customer page changes by itself.
5. Practice clock, **⋯**, **Jump to visit end**. Open Sithu's visit and choose **Attended and paid**. Recovered sales go from LKR 7,500 to LKR 10,500.

To start again, choose **⋯** and **Replay this workspace…**. Also try declining, letting the hold run out, or **Demo: add a walk-in clash** before you confirm.

### Look inside the database

To browse the tables in pgAdmin, start SlotBack, choose **Register > Server** and enter host `127.0.0.1`, user `slotback`, and the `DB_PORT` and `DB_PASSWORD` from `.env`. The database is `slotback`.

### With Docker

If Docker is running, `npm run setup` starts PostgreSQL from [compose.yaml](compose.yaml) instead. The web app and API still run on your computer. To use your own server, set `DB_MODE=external` and both database addresses in `.env`.

## Architecture

```mermaid
flowchart LR
    S[Staff browser] --> W[Next.js web app]
    C[Customer phone] --> W
    S -- "REST, cookie + CSRF" --> A
    C -- "REST, link token" --> A
    A -. "Socket.IO: something changed" .-> S
    subgraph A [NestJS API]
        direction TB
        B[Booking] --- R[Recovery]
        WL[Waitlist] --- R
        R --- D[Delivery outbox]
        T[Scheduler, 1 s] --> R
        RP[Reports]
    end
    A --> P[(PostgreSQL)]
    D --> I[Simulated channel<br/>practice inbox]
```

An opening moves from *offering* to *held* to *filled*, or to *exhausted* or *closed*. [The state diagram and the rules](docs/ARCHITECTURE.md) are in the architecture notes.

**Stack:** TypeScript, NestJS 11, Prisma 7, PostgreSQL, Socket.IO, Swagger, Jest, Supertest · Next.js 16, React 19, Tailwind CSS 4, Radix UI (shadcn/ui style), TanStack Query, React Hook Form, Zod, Playwright, axe · GitHub Actions

### API

Swagger is at [localhost:4000/api/docs](http://localhost:4000/api/docs) while the app runs. To try a change, sign in first and enter the `csrfToken` from `GET /auth/me` under **Authorize**. All paths start with `/api`.

| Area | Endpoints |
|---|---|
| Session | `POST /auth/register`, `/auth/login`, `/auth/logout` · `GET PATCH /auth/me` · `GET POST DELETE /auth/members` |
| Business | `GET PATCH /studio` · `/staff` · `/services` · `/customers` |
| Diary | `GET /calendar`, `/availability` · `POST DELETE /availability/blocks` · `POST GET PATCH /appointments` · `POST /appointments/:id/cancel`, `/outcome` |
| Waitlist | `GET POST PATCH /waitlist` · `POST /waitlist/:id/status` |
| Recovery | `GET /recoveries`, `/recoveries/:id` · `POST /recoveries/:id/confirm`, `/conflict`, `/search`, `/close` |
| Customer, no account | `GET /public/offer` · `POST /public/offer/accept`, `/decline`, `/opt-out` · `GET /public/receipt` · `GET /public/studios/:slug` · `POST /public/studios/:slug/waitlist` |
| Figures | `GET /overview`, `/reports`, `/health`, `/health/options`, `/health/practice` |
| Practice only | `GET POST /demo/clock` · `GET /demo/inbox` · `POST /demo/inbox/:id/link`, `/demo/clash`, `/demo/reset` |

Errors always have the same shape: `{ "code": "SLOT_TAKEN", "message": "…", "fields": { } }`.

## Tests

162 automated tests passed locally on 31 December 2026: 55 unit, 74 integration with a real PostgreSQL, 6 with simultaneous requests and 27 in a browser. One of them sends 100 acceptances of one offer at the same time; exactly one hold was stored. The same suites also run on GitHub Actions for every push. [Commands, conditions and gaps](docs/TESTING.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md): the recovery workflow, races, retries, security, trade-offs
- [Database](docs/DATABASE.md): ER diagram, constraints, indexes
- [Testing](docs/TESTING.md): what is tested, the measured results, design review
- [Progress](PROGRESS.md): what is done, what was checked, what is next
- [SlotBack Academy](SlotBack-Academy/README.md): 24 guides with labs, a manual test workbook and the evidence behind each claim

## Known limitations

- **No real messages are sent.** SMS, WhatsApp and email are simulated by the practice inbox. A provider needs one class, consent wording and delivery receipts.
- A provider is the only resource. Rooms, bays and equipment are not modelled, and there are no repeating visits.
- No row-level security: isolation rests on the session filter in each query and on the foreign keys.
- No online payment. "Paid" is what staff record.
- The app is made for `localhost`. Before real customers use it, it needs HTTPS (`COOKIE_SECURE=true`), `DEMO_MODE=false`, backups, monitoring, password reset, a data-retention policy and a security review.
- Run one API process. The database rules are safe with more, but live updates and rate limits are kept in memory.
- Blocked time is checked by the application, not by a database constraint. [Why](docs/ARCHITECTURE.md#trade-offs).
- Docker Compose is written but has not been run, because the development laptop has no Docker.

All businesses, people and data are fictional.
