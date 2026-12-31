# Database

PostgreSQL through Prisma. The schema is in [schema.prisma](../apps/api/prisma/schema.prisma). Rules Prisma cannot describe are in the [reservation_guards](../apps/api/prisma/migrations/20261230000200_reservation_guards/migration.sql) and [buffers_shifts_ownership](../apps/api/prisma/migrations/20261231000200_buffers_shifts_ownership/migration.sql) migrations.

```mermaid
erDiagram
    Business ||--o{ Membership : has
    User ||--o{ Membership : holds
    User ||--o{ Session : "signs in"
    Business ||--o{ Staff : employs
    Business ||--o{ Service : sells
    Business ||--o{ Customer : knows
    Business ||--o| DemoClock : "practice only"
    Staff ||--o{ StaffHours : works
    Staff ||--o{ StaffService : performs
    Service ||--o{ StaffService : "performed by"
    Staff ||--o{ DiaryBlock : "is busy"

    Customer ||--o{ Appointment : books
    Staff ||--o{ Appointment : serves
    Service ||--o{ Appointment : "is booked"
    Appointment ||--o| Reservation : "occupies time"
    Hold ||--o| Reservation : "occupies time"

    Customer ||--o{ WaitlistEntry : joins
    Service ||--o{ WaitlistEntry : "wanted"
    Appointment ||--o| Opening : "cancelled into"
    Opening ||--o{ CandidateDecision : explains
    WaitlistEntry ||--o{ CandidateDecision : "considered in"
    Opening ||--o{ Offer : makes
    WaitlistEntry ||--o{ Offer : receives
    Offer ||--o| Hold : "accepted into"
    Offer ||--o| Delivery : "sent as"
    Opening ||--o{ Appointment : "filled by"
    Opening ||--o{ AuditEvent : records

    Reservation {
        uuid staffId
        uuid customerId
        enum kind "APPOINTMENT or HOLD"
        timestamptz startsAt
        timestamptz endsAt
        timestamptz busyUntil "end plus buffer"
    }
    Appointment {
        enum status "BOOKED COMPLETED NO_SHOW CANCELLED"
        enum source "STAFF or RECOVERY"
        int priceMinor
        int paidMinor "null until paid"
        int version
    }
    Opening {
        enum status "WAITING OFFERING HELD FILLED EXHAUSTED CLOSED"
        uuid rootOpeningId "the first opening of this slot"
        timestamptz resumeAt "end of quiet hours"
    }
    Offer {
        enum status "OPEN ACCEPTED DECLINED EXPIRED WITHDRAWN"
        string tokenHash "SHA-256 only"
        timestamptz expiresAt
    }
    Hold {
        enum status "ACTIVE CONFIRMED EXPIRED CONFLICT RELEASED"
        string receiptHash "SHA-256 only"
        timestamptz expiresAt
    }
    WaitlistEntry {
        enum status "ACTIVE PAUSED BOOKED LEFT"
        timestamptz joinedAt "queue order"
        timestamptz consentAt
        int minNoticeMinutes
    }
    Delivery {
        enum status "PENDING CAPTURED SENT FAILED"
        string dedupeKey "unique"
        int attempts
    }
```

`businessId` is on every tenant table and is left out of the diagram.

## Conventions

- **Money** is a whole number of minor units: LKR 3,000 is `300000`.
- **Instants** are `timestamptz`, and each session runs in UTC (see `core/database.ts`). Waitlist dates are `date`, and times of day are minutes after midnight in the time zone of the business.
- **History is kept.** Staff, services and customers are archived, not deleted. A booking copies the service name, length and price, so later changes do not rewrite it.
- **Tenants** cannot mix: all 32 foreign keys between tenant tables include `businessId`. There is no row-level security.

## Migrations

| Migration | Content |
|---|---|
| `20261230000100_init` | Tables, keys, indexes |
| `20261230000200_reservation_guards` | Overlap rules, checks, partial unique indexes |
| `20261231000100_business_type_and_capture` | Type of business, delivery status `CAPTURED` |
| `20261231000200_buffers_shifts_ownership` | Time after a visit, several working periods, ownership keys |
| `20261231000300_utc_instants` | Corrects instants stored by a server outside UTC. Does nothing on a UTC server |

Back up a database with real data before you migrate it.

## Indexes worth knowing

| Index | Used for |
|---|---|
| `Appointment (businessId, startsAt)` | Calendar and reports |
| `WaitlistEntry (businessId, status, joinedAt, id)` | Walking the queue in order |
| `Offer (status, expiresAt)`, `Hold (status, expiresAt)`, `Opening (status, resumeAt)` | Finding due work each second |
| GiST indexes behind the two exclusion constraints | Overlap checks |

## Test databases

Tests use their own databases (`slotback_test_…`), created when needed. The runner refuses a test address whose name does not contain `test` or equals the app database.
