# Progress

Updated 31 December 2026.

## Done

- API: accounts and roles, studio settings, calendar, customers, waitlist, recovery, delivery outbox, live updates, reports, demo tools, Swagger.
- Web: all staff screens, the public waitlist form, and the customer offer and result pages, in light and dark, from 360 px wide.
- Database: two migrations, with overlap constraints for bookings and holds.
- Scripts for setup, development and tests; a CI workflow; documentation.

## Checked

Lint, types, 37 unit, 52 integration, 5 race and 16 browser tests pass, and the production build works. Details and the untested parts are in [docs/TESTING.md](docs/TESTING.md).

## Default choices

| Question | Choice |
|---|---|
| Queue order | First to join, then ID |
| Time to reply, time to confirm | 10 and 5 minutes, set for each studio |
| Shortest notice | 30 minutes, or the customer's own notice if it is longer |
| Quiet hours | 9 pm to 7 am; offers wait until the end |
| A hold runs out | The next person is asked; the first keeps their place |
| Staff report a conflict | The opening closes and the time is marked as busy |
| Editing a waitlist entry | Keeps the place; rejoining does not |
| Cookies | `localhost` only; `COOKIE_SECURE=true` for HTTPS |

## Next

1. Run the CI workflow for the first time and fix what it finds.
2. Before real customers: a message provider with consent and opt-out wording, HTTPS, password reset, backups, a data-retention policy, and a security review.

---

# Checkpoint: five businesses, learning material and portfolio (31 December 2026)

The notes above describe the version before this work and are kept as history. The newer state is below.

## Changed

- **Rules:** time after a visit (buffer), several working periods a day, type of business, ten currencies, unique public addresses.
- **Defects fixed:** instants stored with the server's offset; a blocked time and a booking could both win; three kinds of links between businesses were accepted by the database; "Opal" refused after "Opal 2"; simulated messages marked SENT; live connections open after signing out; Swagger UI could not send changes.
- **Migrations:** `20261231000100_business_type_and_capture`, `20261231000200_buffers_shifts_ownership`, `20261231000300_utc_instants`.
- **Practice app:** `npm run practice`, five fictional businesses in the database `slotback_practice`, ports 3200 and 4200.
- **SlotBack-Academy:** 24 guides (01 to 24) with sources, diagrams, screenshots, labs, manual register, evidence and portfolio texts. Tools: `docs:pdf`, `docs:verify`.
- README and `docs/` updated.

## Checked

| Command | Result |
|---|---|
| `npm run check` | Pass, 55 unit tests |
| `npm run test:integration` | 74 passed |
| `npm run test:race` | 6 passed, run alone |
| `npm run build` | Pass |
| `npm run test:e2e` | 27 passed |
| `npm run docs:verify` | 24 of 24 |
| Clean copy in a new folder | Pass, see [automation results](SlotBack-Academy/QA/automation-results.md) |

## Remaining

- By a person: the 65 manual cases and the licence. The project was pushed on 31 December 2026, and the first CI run passed.
- Known issues: [known-issues.md](SlotBack-Academy/QA/known-issues.md). Roadmap: guide 24.

## Next action

Stop the running app, then `npm ci`, `npm run setup`, `npm run build`, `npm run practice`, and work through guide 03.
