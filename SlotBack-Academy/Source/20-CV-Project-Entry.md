# CV project entry

How to show SlotBack on a CV without saying more than is true. With ready bullets for a full-stack role and a DevOps role.

## Honest first

An interviewer will test every line. One line that you cannot defend damages all others. These rules keep you safe:

| Do not write | Write | Why |
|---|---|---|
| "Used by 5 clients" | "Tested with five fictional businesses" | There are no clients |
| "Recovered LKR 10,500 in sales" | Leave it out | It is demo data |
| "Deployed to production" | "Runs locally; CI workflow prepared" | Nothing is deployed |
| "Dockerised application" | "PostgreSQL compose file" or nothing | The API and web app have no image |
| "CI/CD pipeline" | "GitHub Actions workflow for CI (not yet run remotely)" | After the first green run, remove the note |
| "Sends SMS and WhatsApp" | "Outbox with a simulated channel" | No provider is connected |
| "Secure", "GDPR compliant" | Name the measure | No audit was made |

## What ATS means

An *applicant tracking system* stores CVs and lets recruiters search them. It reads text. So use one column, normal headings, no text inside pictures, and the words of the job advert *if they are true for you*. There is no secret score that this guide could promise.

## The project entry

**SlotBack – cancellation recovery for appointment businesses** · Personal project, 2026
*TypeScript, NestJS, PostgreSQL, Prisma, Next.js, React, Socket.IO, Playwright*

Choose three or four bullets. Do not use all.

## Bullets for a full-stack or software role

- Built a multi-tenant appointment app in TypeScript (NestJS, PostgreSQL, Next.js) that offers a cancelled time to one waitlisted customer at a time, with deadlines and staff confirmation.
- Prevented double bookings with row locks and PostgreSQL exclusion constraints; verified one committed hold under 100 concurrent local attempts.
- Made repeated requests safe with idempotency keys, so a lost network answer does not create a second booking.
- Separated businesses through session-based scoping and two-column foreign keys, covered by integration tests that try foreign IDs.
- Wrote 162 automated tests at unit, integration, concurrency and browser level, including WCAG checks with axe.

## Bullets for a DevOps or platform role

- Wrote a one-command local setup that creates secrets, starts an isolated PostgreSQL and applies migrations without touching existing databases.
- Designed a GitHub Actions workflow with parallel test jobs, a throwaway PostgreSQL service and read-only permissions *(prepared; not yet run remotely)*.
- Found and fixed a time-zone defect that shifted stored timestamps on servers outside UTC, with a data migration and a regression test.
- Built restart-safe background work with database deadlines and a transactional outbox with limited, growing retries.
- Scripted a local backup and restore check that compares every table by checksum.

## Which bullet needs which knowledge

| If you write | Be ready to explain | Guide |
|---|---|---|
| Row locks, exclusion constraints | Draw two requests on a time line | 15 |
| Idempotency | Same key and different key | 15 |
| Multi-tenant | Why there is no row-level security, and what it would add | 17 |
| Outbox | At-least-once against exactly-once | 16 |
| GitHub Actions | Each job in `.github/workflows/ci.yml` | 18, 19 |
| Time-zone defect | Why the app looked correct | 11 |

## The numbers you may use

All are in `SlotBack-Academy/QA/automation-results.md`: 162 automated tests (55 unit, 74 integration, 6 race, 27 browser), 100 simultaneous acceptances with one hold, five fictional workspaces. Always say *local*. Response times come from one laptop and do not belong on a CV.

## GitHub before you share the link

1. Read the README as a stranger. Can you start the project with it?
2. Check that no secret is tracked: `git ls-files | Select-String "\.env$"` prints nothing.
3. Decide about the license. `package.json` says MIT, but there is no LICENSE file. This is your decision.
4. Pin the repository and add the description from `SlotBack-Academy/Portfolio/github-description.md`.
5. After the first push, open the **Actions** tab. Only a green run allows the words "CI passes".

## Skills section

List a tool only if you can answer a question about it: TypeScript, NestJS, React, Next.js, PostgreSQL, Prisma, REST, WebSockets, Jest, Playwright, Git, GitHub Actions. Leave out Docker, Kubernetes and cloud names unless you learned them in another project.

## Independent exercise

Take one job advert that interests you. Mark every requirement that SlotBack really shows. Choose three bullets and change the first words so that they fit. Read each aloud and answer: "How do you know?" If you cannot answer, remove the bullet.
