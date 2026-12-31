# Testing

Results from 31 December 2026 on one Windows 11 laptop (8 GB memory, Node 24.16, PostgreSQL 19).

| Command | What it proves | Result |
|---|---|---|
| `npm run check` | Lint, types, 55 unit tests: matching, deadlines, quiet hours, time zones, money, working periods, public addresses | Pass |
| `npm run test:integration` | 74 tests over HTTP with a real PostgreSQL: the whole recovery, permissions, five businesses side by side, buffers, live updates, restart, reports, constraints, stored instants | Pass |
| `npm run test:race` | 6 tests with simultaneous requests | Pass |
| `npm run build` | Production build of both apps | Pass |
| `npm run test:e2e` | 27 browser tests in Chromium, with staff and customers in separate browser contexts, including a recovery in each of five businesses | Pass |

Tests use databases of their own and never the app's data. The browser tests run as two copies of the app side by side, each with its own database and ports (3100/4100 and 3101/4101).

## Simultaneous requests

Every number is in [race-results.json](evidence/race-results.json).

| Sent at the same time | Result |
|---|---|
| 100 accepts of one offer, different attempts | 1 accepted, 99 answered `OFFER_USED`; one hold |
| 100 repeats of one attempt | All got the same receipt; one hold, one message |
| 20 confirmations of one hold | One booking |
| 20 "attended and paid" | The sale counted once |
| 30 repeats of one booking form | One booking, returned 30 times |
| 3 manual bookings and 1 accept, 8 rounds | One winner in each round; the hold won 3 times, the booking 5 |
| 1 blocked time and 1 booking, 8 rounds | One winner in each round |
| 2 cancellations that suit the same people | Two different people got an offer |

This shows correctness under contention on one computer. It is not a capacity benchmark.

## Browser tests

- The full demo, with a refresh between accepting and confirming, and old links opened again.
- Decline, leaving the waitlist, an unanswered hold, a waitlist with no one left, a walk-in clash, a no-show, a lost connection.
- The public form, booking, moving and cancelling, sign-in mistakes, and the limits of the receptionist role.
- Five businesses, each with its own service, booking, public form and recovery up to the paid visit; two accounts in two tabs.
- During the demo, all public answers are searched for the names of other customers and staff accounts.

## Design review

Eleven kinds of screen were opened at 1440×960, 1024×768, 390×844 and 360×800, in light and dark. At each size the test checks:

- axe finds no WCAG 2.2 A or AA violation;
- the page does not scroll sideways;
- staff pages log no console error.

The overview and the customer offer were also compared by eye with [the](../design/staff-overview.png) [references](../design/customer-offer.png) at 1:12 pm with eight minutes left.

| | 1440 | 1024 | 390 | 360 |
|---|---|---|---|---|
| Overview | [light](screenshots/review/overview-1440-light.png), [dark](screenshots/review/overview-1440-dark.png) | [light](screenshots/review/overview-1024-light.png) | [light](screenshots/review/overview-390-light.png), [dark](screenshots/review/overview-390-dark.png) | [light](screenshots/review/overview-360-light.png) |
| Visit details | [light](screenshots/review/drawer-1440-light.png) | [light](screenshots/review/drawer-1024-light.png) | [light](screenshots/review/drawer-390-light.png) | [light](screenshots/review/drawer-360-light.png) |
| Offer | [light](screenshots/review/offer-1440-light.png) | [light](screenshots/review/offer-1024-light.png) | [light](screenshots/review/offer-390-light.png), [dark](screenshots/review/offer-390-dark.png) | [light](screenshots/review/offer-360-light.png) |
| Held | [light](screenshots/review/held-1440-light.png) | [light](screenshots/review/held-1024-light.png) | [light](screenshots/review/held-390-light.png), [dark](screenshots/review/held-390-dark.png) | [light](screenshots/review/held-360-light.png) |
| Confirmed | [light](screenshots/review/confirmed-1440-light.png) | [light](screenshots/review/confirmed-1024-light.png) | [light](screenshots/review/confirmed-390-light.png), [dark](screenshots/review/confirmed-390-dark.png) | [light](screenshots/review/confirmed-360-light.png) |

Error states: [diary conflict](screenshots/overview-conflict.png), [lost connection](screenshots/offer-offline-phone.png), [expired link](screenshots/review/expired-390-light.png).

Automated checks find only part of all accessibility problems. No screen reader and no real phone was used.

## Continuous integration

[GitHub Actions](../.github/workflows/ci.yml) runs the checks, integration, race and browser tests for each push to `main`. The first run on GitHub, on 31 December 2026, passed all four jobs on Ubuntu with PostgreSQL 17.

## Not tested

- Docker Compose.
- Firefox, Safari and real devices.
- macOS. On Linux, only the CI run.
- Long runs, large data and many businesses.

The [feature map](../SlotBack-Academy/QA/feature-map.md) links each feature to its tests, and [manual cases](../SlotBack-Academy/QA/manual-test-template.csv) cover what a person should check.
