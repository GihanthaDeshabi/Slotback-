# Automation results

Automated tests only. Your own manual results are in `Private/manual-test-results.csv`.

## Current results

**Date:** 31 December 2026. **Environment:** one Windows 11 laptop, 8 GB memory, Node 24.16.0, npm 11.13.0, PostgreSQL 19 as a private local server, Chromium from Playwright 1.66.1. **Code:** working copy after the time-zone and Swagger changes, not yet committed.

| Command | Checks | Result |
|---|---|---|
| `npm run check` | Types and lint of both apps, 55 unit tests | Pass |
| `npm run test:integration` | 74 tests over HTTP with real PostgreSQL | 74 passed, 0 skipped |
| `npm run test:race` | 6 tests with simultaneous HTTP requests, run alone | 6 passed, 0 skipped |
| `npm run build` | Production build of API and web app | Pass |
| `npm run test:e2e` | 27 browser tests, staff and customers in separate contexts | 27 passed, 0 skipped |
| `node SlotBack-Academy/Tools/backup-lab.mjs` | Backup, restore, checksum of 21 tables | Identical |
| `npm run docs:verify` | 24 PDFs | See [pdf-manifest.md](pdf-manifest.md) |

**Clean copy.** The files that Git would track were copied to an empty folder without `.env`, database or packages. There, `npm ci`, `npm run setup`, `npm run check`, `npm run build`, `npm run practice:setup`, `npm run docs:pdf` and `npm run docs:verify` all passed, with a new database on the next free port. This was the same computer, and not a `git clone`, because the changes are not committed.

## Simultaneous requests

Raw numbers: [race-results.json](../../docs/evidence/race-results.json).

| Experiment | Requests | Result | Slowest 5% at |
|---|---|---|---|
| 100 different attempts on one offer | 100 | 1 × 200, 99 × 409 `OFFER_USED`; one hold, one message | 1,226 ms |
| The same tap repeated 100 times | 100 | 100 × 200 with one receipt; no extra row | 859 ms |
| 20 confirmations of one hold | 20 | One booking; everyone gets its ID | 270 ms |
| 20 times "Attended and paid" | 20 | The sale is counted once | 221 ms |
| One acceptance against three manual bookings, 8 rounds | 32 | Always one winner: 3 times the hold, 5 times a booking | 116 ms |
| A blocked time against a booking, 8 rounds | 16 | Always one winner; here the blocked time each time | 41 ms |
| Two cancellations at once | 2 | Two different people are asked | 217 ms |
| One booking form sent 30 times | 30 | One booking | 708 ms |

This shows correct results under contention on one computer. It does not show how many customers the system can serve.

## Browser contexts

The customer pages were opened in contexts without the staff cookie. `e2e/businesses.spec.ts` runs a recovery in each of the five businesses and checks the change in sales, the row counts and that no message is marked SENT. `e2e/journey.spec.ts` does the salon story with a refresh between accepting and confirming.

## Tests that failed first

| Defect | Test | Before the fix |
|---|---|---|
| Stored instants moved by the server's time zone | `studio.spec.ts`, *stores real instants, whatever time zone the server prefers* | Expected 1798623000000, received 1798603200000 |
| Swagger UI could not make changes in practice mode | `studio.spec.ts`, *lets Swagger UI make changes in practice mode only* | A request from the docs page answered 403 `BAD_ORIGIN` (seen with curl) |

## Historical results

Version `841b7a5`, before this work: 37 unit, 52 integration, 5 race and 16 browser tests passed. A separate audit of that version refused 600 of 600 attempts to use IDs of other businesses, but showed that the database accepted three kinds of links between businesses, and that "Opal" could not register after "Opal 2". Both are fixed and have tests.

## GitHub Actions

The first run on GitHub, on 31 December 2026, passed all four jobs on Ubuntu with PostgreSQL 17. The numbers above are from the local runs.

## Not run

- Docker Compose: there is no Docker on this computer.
- Firefox, Safari, real phones, screen readers, macOS. Linux only in CI.
- Load tests and long runs.
