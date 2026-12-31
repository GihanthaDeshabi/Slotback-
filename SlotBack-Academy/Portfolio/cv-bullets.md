# CV bullets

Each number comes from [automation results](../QA/automation-results.md). Use three or four bullets, only those you can explain. Guide 20 has the rules.

**SlotBack – cancellation recovery for appointment businesses** (personal project, 2026)
TypeScript, NestJS, PostgreSQL, Prisma, Next.js, React, Socket.IO, Playwright

## Full-stack or software engineering

- Built a multi-tenant appointment app in TypeScript (NestJS, PostgreSQL, Next.js) that offers a cancelled time to one waitlisted customer at a time, with deadlines and staff confirmation.
- Prevented double bookings with row locks and PostgreSQL exclusion constraints; verified one committed hold under 100 concurrent local attempts.
- Made repeated requests safe with idempotency keys, so a lost network answer does not create a second booking.
- Separated businesses through session-based scoping and two-column foreign keys, covered by integration tests that try foreign IDs.
- Wrote 162 automated tests at unit, integration, concurrency and browser level, including axe accessibility checks.

## DevOps or platform engineering

- Wrote a one-command local setup that creates secrets, starts an isolated PostgreSQL and applies migrations without touching existing databases.
- Designed a GitHub Actions workflow with parallel test jobs, a throwaway PostgreSQL service and read-only permissions (prepared; not yet run remotely).
- Found and fixed a time-zone defect that shifted stored timestamps on servers outside UTC, with a data migration and a regression test.
- Built restart-safe background work with database deadlines and a transactional outbox with limited, growing retries.
- Scripted a local backup and restore check that compares every table by checksum.
