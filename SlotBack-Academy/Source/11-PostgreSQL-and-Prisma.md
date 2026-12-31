# PostgreSQL and Prisma

The tables, how they belong together, which rules the database enforces by itself, and how money and time are stored.

## In plain words

A *table* is a list with fixed columns. A *row* is one entry. A *primary key* (`id`) names one row. A *foreign key* points to a row in another table, and the database refuses a pointer to nothing. A *transaction* is a group of changes that happen completely or not at all.

**Prisma** is the library between TypeScript and PostgreSQL. `apps/api/prisma/schema.prisma` describes the tables. From it, Prisma generates typed functions, so a wrong column name is an error while writing code, not at night in production.

## The tables of the setup

![Accounts, team, services and customers](../Diagrams/er-setup.svg)

## The tables of a recovery

![A cancelled visit and everything that follows](../Diagrams/er-recovery.svg)

`businessId` is on every table that belongs to a business. It is left out of the drawings to keep them readable.

## What each model is for

| Model | Purpose | Fields worth knowing |
|---|---|---|
| `Business` | One tenant | `slug` unique, `timezone`, `currency`, `offerMinutes`, `isDemo` |
| `User` | A person who signs in | `email` unique, `passwordHash` |
| `Membership` | A user's role in a business | `role`, `archivedAt` |
| `Session` | One sign-in | `expiresAt`, `revokedAt` |
| `Staff` | A provider | `archivedAt` |
| `StaffHours` | Working periods | `weekday` 1–7, `startMin`, `endMin` |
| `Service` | What can be booked | `durationMin`, `bufferMin`, `priceMinor` |
| `StaffService` | Who offers what | Both IDs together are the key |
| `DiaryBlock` | A provider is busy outside SlotBack | `label` |
| `Customer` | A person at **one** business | `optedOutAt`, `archivedAt` |
| `Appointment` | A visit | `status`, `source`, `paidMinor`, `version` |
| `Reservation` | Occupied time, for a booking **or** a hold | `kind`, `startsAt`, `endsAt`, `busyUntil` |
| `WaitlistEntry` | A wish and a place in the queue | `joinedAt`, `consentAt`, `minNoticeMinutes` |
| `Opening` | A cancelled time being filled | `status`, `rootOpeningId`, `resumeAt` |
| `CandidateDecision` | Why someone was asked or skipped | `code`, `reason` |
| `Offer` | A question to one person | `tokenHash`, `expiresAt`, `acceptKey` |
| `Hold` | An accepted time | `receiptHash`, `expiresAt` |
| `Delivery` | A message to be handed over | `dedupeKey` unique, `attempts` |
| `AuditEvent` | Who did what | `seq` gives a total order |
| `DemoClock` | Practice time of one business | `mode`, `demoTime`, `anchoredAt` |

These are 20 tables. Prisma adds one more, `_prisma_migrations`, for its own notes.

## Money

Money is a whole number in the smallest unit. LKR 3,000 is `300000` cents. A decimal number such as `0.1 + 0.2` gives `0.30000000000000004` in JavaScript, and small errors add up in a report. Whole numbers do not have this problem.

The number of decimals depends on the currency: LKR has 2, JPY has 0, KWD has 3. `apps/api/src/core/money.ts#CURRENCIES` lists the ten that are accepted.

## Time

An *instant* is one moment for the whole world. It is stored as `timestamptz`. 4:00 pm on 30 December in Colombo is `2026-12-30 10:30` in UTC. Opening hours are different: "9 to 6" is a rule on a wall clock, so it is stored as minutes after midnight and combined with the time zone of the business.

### A defect that was found by looking at the raw rows

While these guides were written, SQL lab 04 showed a 9:30 am visit at 4:00 am. The app showed the right time. Why?

Prisma's adapter sends and reads times **without** their offset. This works only when the database connection runs in UTC. The local server's default was Asia/Colombo, so every instant was stored 5 hours 30 minutes too early, and every read moved it back. On a server west of UTC, messages would have waited for hours before the first try. Moving the data to a server with another time zone would have moved every booking.

Two changes fix it. The connection now always uses UTC:

```ts apps/api/src/core/database.ts
adapter: new PrismaPg({ connectionString: config.databaseUrl, max: 12, options: '-c timezone=UTC' }),
```

And the migration `apps/api/prisma/migrations/20261231000300_utc_instants/migration.sql` corrects rows that were already stored. It was tested on a practice database with old data: 24 API answers were identical before and after, while the stored instants became right. The regression test *stores real instants, whatever time zone the server prefers* fails on the old code.

**The lesson:** a write and a read with the same mistake hide each other. Check stored data with a second tool.

## Tenant ownership

A *tenant* is one business in a shared database. Most foreign keys contain **two** columns:

```prisma apps/api/prisma/schema.prisma
staff          Staff             @relation(fields: [businessId, staffId], references: [businessId, id])
```

This says: the staff member must exist **in the same business**. A plain key on `staffId` would accept a staff member of another business. There are 32 of these two-column keys. An earlier audit found that three kinds of links were still plain; the migration `20261231000200_buffers_shifts_ownership` changed them.

There is **no row-level security** in this release. Guide 17 explains what that means.

## Constraints that carry the business rules

| Constraint | It makes this impossible |
|---|---|
| `reservation_no_staff_overlap` | Two occupied times for one provider, buffer included |
| `reservation_no_customer_overlap` | One customer in two places |
| `offer_one_open_per_opening` | Two open offers for one time |
| `offer_one_open_per_customer` | One person with two open offers |
| `hold_one_active_per_opening` | Two live holds |
| `appointment_one_live_replacement` | Two replacements for one opening |
| `appointment_paid_only_when_attended` | Money without a visit |
| `staff_hours_no_overlap` | Overlapping working periods |
| `waitlist_one_place` | Two places for one person and service |

The first one is an *exclusion constraint*:

```sql apps/api/prisma/migrations/20261231000200_buffers_shifts_ownership/migration.sql
ADD CONSTRAINT "reservation_no_staff_overlap" EXCLUDE USING gist (
"businessId" WITH =, "staffId" WITH =, tstzrange("startsAt", "busyUntil", '[)') WITH &&
```

Read it as: refuse a new row if another row has the same business **and** the same provider **and** an overlapping range. `[)` means that the start belongs to the range and the end does not. So 4:00–4:45 and 4:45–5:30 are neighbours, not a clash.

## Indexes

An *index* is a sorted shortcut, like the index of a book.

| Index | Question it answers quickly |
|---|---|
| `Appointment (businessId, startsAt)` | What is in the calendar this week? |
| `WaitlistEntry (businessId, status, joinedAt, id)` | Who is next in the queue? |
| `Offer (status, expiresAt)` | Which offers are over? Asked every second |
| GiST indexes of the exclusion constraints | Does this time overlap? |

## Migrations and seeds

A *migration* is a numbered SQL file that changes the tables. Applied files are never edited, because other databases have already run them. A mistake is corrected with a new file.

| Migration | Content |
|---|---|
| `20261230000100_init` | Tables, keys, indexes |
| `20261230000200_reservation_guards` | Overlap rules, checks, partial unique indexes |
| `20261231000100_business_type_and_capture` | Business type, status CAPTURED |
| `20261231000200_buffers_shifts_ownership` | Buffers, split shifts, two-column keys |
| `20261231000300_utc_instants` | Correct instants on servers outside UTC |

*Seeds* are the practice data in `apps/api/src/demo/practice.ts#PRACTICE`. The command adds a business only if it is missing.

## Transactions

`apps/api/src/core/database.ts#Database.tx` runs a group of changes. If PostgreSQL reports a deadlock or a serialization failure, it tries again, at most four times. Calls to the outside world never happen inside a transaction. Otherwise a slow message provider would keep rows locked.

## Example rows of case SAL-1600

| Table | After the cancellation | After the payment |
|---|---|---|
| Appointment (original) | CANCELLED, version 2 | CANCELLED, version 2 |
| Opening | OFFERING | FILLED |
| Offer | Amaya OPEN | Amaya EXPIRED, Sithu ACCEPTED |
| Hold | none | CONFIRMED |
| Reservation, 4:00 pm | none | APPOINTMENT for Sithu |
| Appointment (new) | none | COMPLETED, RECOVERY, 300000 |

## Practical lab

```powershell
node SlotBack-Academy/Tools/lab.mjs 01 "Palm & Pine"
node SlotBack-Academy/Tools/lab.mjs 02 "Palm & Pine"
node SlotBack-Academy/Tools/lab.mjs 03
node SlotBack-Academy/Tools/lab.mjs 04 "Coast Movement"
```

The runner opens a **read-only** connection, so a typing mistake cannot change anything. You can also paste the files from `SlotBack-Academy/Labs` into pgAdmin (database `slotback_practice`).

Now write one query of your own: how many people are waiting at each business? Start from `"WaitlistEntry"` and group by business.

**Expected observations.** Lab 02 gives 750000 before and 1050000 after case SAL-1600. Lab 03 shows 32 keys, 20 tables with 0 row-level security, and 0 mixed links. Lab 04 shows `busy_until` 15 minutes after `visit_ends`.

**Common mistakes.** Forgetting the double quotes: PostgreSQL turns `Appointment` into `appointment` and says that the table does not exist. Reading UTC times as local times. Editing rows by hand: the audit trail and the reports would no longer agree.

## Check yourself

1. Why do holds and bookings share the table `Reservation`?
2. Why does a booking copy the service name and price?
3. What would `[]` in place of `[)` break?

**Answers.** (1) One constraint can then stop a hold and a booking from overlapping. A constraint cannot look at two tables. (2) A later price change must not rewrite old sales. (3) Back-to-back visits would be refused, because both would contain 4:45.
