# Architecture

SlotBack is one NestJS application, one PostgreSQL database and one Next.js web app. The hard part is a race between people, clocks and retries, and that is easier to get right in one database transaction than across services.

## The life of an opening

```mermaid
stateDiagram-v2
    [*] --> WAITING: cancelled in quiet hours
    [*] --> OFFERING: cancelled, someone fits
    [*] --> EXHAUSTED: cancelled, nobody fits
    WAITING --> OFFERING: quiet hours end
    OFFERING --> OFFERING: declined or expired, next person
    OFFERING --> HELD: accepted
    OFFERING --> EXHAUSTED: nobody left
    HELD --> FILLED: staff confirm
    HELD --> OFFERING: hold ran out, next person
    HELD --> CLOSED: staff report a conflict
    EXHAUSTED --> OFFERING: staff search again
    OFFERING --> CLOSED: closed or booked by staff
    EXHAUSTED --> CLOSED: closed, booked, or time passed
    FILLED --> [*]
    CLOSED --> [*]
```

A hold is not a booking. The customer sees "Waiting for … to confirm" until a member of staff confirms it, because the diary may contain things SlotBack does not know about.

If a confirmed replacement is cancelled too, SlotBack makes a new opening that remembers the first one (`rootOpeningId`), so reports count the slot once.

## One transition, one transaction

Every transition in [recovery.service.ts](../apps/api/src/recovery/recovery.service.ts) works the same way:

1. Lock the opening row (`FOR UPDATE`).
2. Read the state and the business clock again, inside the lock.
3. Check the rules. A deadline is over at its exact instant.
4. Write the change, the audit event and the outgoing message together.
5. After the commit, hand messages to the delivery channel and tell open screens to refetch.

Locks are always taken in the order opening, offer or hold, reservation. Before a time is taken, `DiaryService.assertFree` also locks the provider's row, so a blocked time and a booking for the same person take turns. PostgreSQL may still ask for a retry (serialization failure, deadlock); that is repeated at most four times.

## Preventing a double booking

Application checks give friendly messages. The database gives the guarantee.

| Guard | Rule |
|---|---|
| `reservation_no_staff_overlap` | Bookings and holds share one table with a GiST exclusion constraint, so a held time and a manual booking cannot overlap |
| `reservation_no_customer_overlap` | The same for a customer's own visits |
| `offer_one_open_per_opening` | One live offer for each opening |
| `offer_one_open_per_customer` | One live offer for each person, even when two openings appear together |
| `hold_one_active_per_opening` | One live hold for each opening |
| `appointment_one_live_replacement` | One live replacement for each opening |
| `appointment_paid_only_when_attended` | Money exists only on a visit that happened |

Intervals are half-open, `[start, end)`, so back-to-back visits are legal. For a provider the interval ends at `busyUntil`, which includes the time a service needs afterwards.

## Repeated requests

| Request | What makes it safe |
|---|---|
| Accept | `Idempotency-Key`. The same attempt returns the same receipt; another attempt gets `OFFER_USED` |
| Book | `Idempotency-Key`, unique for each studio |
| Confirm, cancel, attended and paid | The state is read under the lock; a repeat returns the stored result |
| Edit a booking | A version number; an old version gets a conflict |
| Send a message | A unique `dedupeKey` for each fact |

A tap made without a connection fails at once with a message. The browser never stores it to send later.

## Who gets the offer

[matching.ts](../apps/api/src/recovery/matching.ts) is a pure function. It walks the queue in order of joining (then ID) and takes the first person whose service, provider, length, dates, times and notice all fit, who is not busy and has no other open offer. Each decision is stored with its reason in plain words. Staff see the reasons; customers never do. There is no hidden scoring.

Editing an entry keeps the place in the queue. Leaving and joining again starts at the end.

## Time

Instants are stored in UTC, and every database session is set to UTC: the Prisma adapter sends times without an offset, so another session zone would shift them. Days, opening hours and quiet hours use the time zone of the business.

All rules ask one injected [Clock](../apps/api/src/core/clock.ts). A normal business gets the real time. A practice workspace has its own clock, and moving it runs through every deadline in order using the normal rules, so "Skip 10 min" cannot take a short cut.

Deadlines live in the database, not in timers. The scheduler looks for due work each second and once at startup, so a restart loses nothing.

## Customer links

- A link carries a 256-bit token after `#`. Browsers do not send that part to a server, so it does not reach access logs or the `Referer` header. The page sends it in a request header.
- Only a SHA-256 hash is stored. The practice inbox derives the token again from the message ID and expiry with a server secret; this never extends the offer.
- `GET` never changes anything, so a link preview cannot accept an offer.
- After accepting, the customer gets a second, read-only receipt token. It shows the result and cannot act.
- Public answers contain the customer's own first name, the studio, the provider and the visit. No other customer, email address or internal ID is included.

## Staff security

- Passwords use scrypt. The session is a signed cookie (`HttpOnly`, `SameSite=Lax`) with a row in the database, so signing out or removing access works at once.
- Each change needs a CSRF token and an allowed `Origin`.
- Every query is limited to the business in the session, and composite foreign keys (`businessId`, `id`) stop rows of two businesses being linked. There is no row-level security, so a forgotten filter would be a leak.
- Signing out also closes the live connections of that session.
- Owners change settings, prices, staff and accounts and see reports. Receptionists run the calendar, waitlist and recoveries.
- Sign-in and registration allow 10 requests a minute from one address, the public form 10, other public calls 120.
- The practice clock, inbox and replay need `DEMO_MODE=true` and a member of a practice workspace. A replay also needs an owner and a confirmation, and deletes only the rows of that business. In this mode, Swagger UI may also send changes; the CSRF token is still needed.

## Messages

The message is stored in the same transaction as its cause (a transactional outbox), then given to a `DeliveryChannel`. Failed deliveries are tried five times with growing pauses. The only channel in this version is simulated: it sends nothing and marks messages CAPTURED, never SENT. The practice inbox shows the stored rows.

A real provider implements one method, `send`, in [channel.ts](../apps/api/src/delivery/channel.ts). Its message ID is stable, so a provider can use it as an idempotency key.

## Reports

- The *attended recovery rate* is attended replacements divided by eligible openings. With no eligible openings there is no rate, and the page says so.
- *Recovered sales* counts only replacements that were attended **and** paid.
- A customer who gives up another booking for the earlier time is not counted, because the studio gained no visit.
- *Estimated additional contribution* is separate and shows its assumptions: `sales × (1 − refilled anyway) × share kept − extra cost × extra visits`. It is not profit.

## Trade-offs

| Choice | Why, and the cost |
|---|---|
| One application | One transaction covers the whole change. Parts cannot be scaled separately |
| Polling scheduler | No extra broker. A deadline can be handled up to a second late, though rules already treat it as over |
| Live updates say only "something changed" | Screens refetch through the normal, authorised API. This costs a few more requests |
| First come, first served | Easy to explain to customers. It does not maximise revenue |
| Blocked time is checked by the application, under a lock on the provider | Staff must be able to record a clash with a held time. The database itself does not stop a block overlapping a booking |
| The type of a business changes wording only | One set of rules for every trade. Rooms, bays and equipment would need a new kind of resource |
