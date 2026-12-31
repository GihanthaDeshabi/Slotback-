# System architecture

How the parts of SlotBack work together, why there is one application and not many, and what happens behind every click of case SAL-1600.

## In plain words

Think of a small shop. The **web app** is the counter where people talk. The **API** is the office that knows the rules. The **database** is the locked book where the truth is written. Nobody at the counter may write in the book. They ask the office.

![System context: people, web app, API and database](../Diagrams/context.svg)

The office can also ring a small bell: *something changed*. The bell says nothing else. The counter then asks again. This is how other screens stay fresh.

## Runtime components

| Component | Technology | Job | Started by |
|---|---|---|---|
| Web app | Next.js 16, React 19 | Sends pages and scripts to the browser | `scripts/run.mjs` |
| API | NestJS 11 on Node.js | Rules, permissions, REST, Socket.IO, Swagger | `apps/api/src/main.ts#main` |
| Scheduler | Part of the API process | Looks for passed deadlines each second | `apps/api/src/recovery/recovery.scheduler.ts#RecoveryScheduler` |
| Database | PostgreSQL | Stores everything, enforces the last guarantees | `scripts/db.mjs` |

The browser calls the API directly, on another port. The web server does not sit in between, so permissions are checked in one place only.

## Repository map

| Path | Contents |
|---|---|
| `apps/api/src/booking/diary.service.ts` | "Is this time free?" for every kind of booking |
| `apps/api/src/recovery/recovery.service.ts` | The life of an opening |
| `apps/api/src/recovery/matching.ts` | Who may get an offer; pure functions |
| `apps/api/src/core/database.ts` | Connection, transactions, retries |
| `apps/api/prisma/schema.prisma` | Tables and relations |
| `apps/web/src/components/shell.tsx` | Frame of all staff pages, session, live updates |
| `apps/web/src/components/recovery-panel.tsx` | Live recovery, countdown, confirm |
| `e2e/journey.spec.ts` | The salon story as a browser test |
| `scripts/practice.mjs` | The five practice businesses |

## Module dependencies

A NestJS *module* groups classes that belong together. An arrow means "uses".

![Modules of the API and who uses whom](../Diagrams/modules.svg)

Booking, waitlist and recovery are in **one** module on purpose. A cancellation changes a booking, an opening, an offer and a message together. If they were separate services, a failure in the middle could cancel the visit and lose the search for a replacement.

This style is called a *modular monolith*: one program with clear parts inside.

| | One application (chosen) | Several services |
|---|---|---|
| A change across parts | One database transaction | Messages, retries and repair steps |
| Start and debug | One process, one breakpoint | Many processes and logs |
| Scale parts separately | No | Yes |
| Fits | One team, one database | Many teams or very different loads |

## Trust boundaries

A *trust boundary* is a line where data must be checked, because the other side can lie.

![Where data is checked](../Diagrams/trust.svg)

A browser can send any `businessId` it likes. So the API never reads one from a request. It takes it from the session row (guide 17).

## The first half: from cancellation to the next offer

![Sequence 1: cancel, offer, expiry, next offer](../Diagrams/seq-offer.svg)

## The second half: from acceptance to payment

![Sequence 2: accept, confirm, attend, pay](../Diagrams/seq-confirm.svg)

<div class="wide">

## The trace of case SAL-1600

These values were recorded from a real run by `SlotBack-Academy/Tools/capture.mjs`. IDs are aliases. The full record with all rows is `SlotBack-Academy/QA/trace-SAL-1600.md`.

| Step | Action | UI file | Request or event | Handler | Rows that change | Visible result | Test |
|---|---|---|---|---|---|---|---|
| 1 | Staff cancel the haircut | `appointment-drawer.tsx` | `POST /api/appointments/visit-original-1/cancel` with `{"findReplacement":true}` → 200 | `RecoveryService.cancelAppointment` | Appointment CANCELLED, version 1 → 2; Reservation deleted; Opening created | "SlotBack is asking the waitlist now." | REC-01 |
| 2 | Choose the first person | – | Internal, same transaction | `offerNext`, `evaluate` | Offer OPEN for Amaya; CandidateDecision OFFERED; Delivery PENDING | – | REC-03 |
| 3 | Keep the message | `inbox/screen.tsx` | Internal, after the commit | `DeliveryService.flush` | Delivery CAPTURED, `sentAt` stays empty | "Captured, not sent" | INB-01 |
| 4 | Tell the screens | `lib/live.ts` | Socket.IO event `changed`, no data | `Realtime.changed` | None | Amaya, 10 minutes | LIV-01 |
| 5 | Ten minutes pass | `demo-clock.tsx` | `POST /api/demo/clock` with `{"action":"ADVANCE","minutes":10}` → 200 | `DemoService.setClock`, `RecoveryService.processDue` | Offer EXPIRED; Nimal DURATION; Offer OPEN for Sithu | Sithu, 10 minutes | REC-04 |
| 6 | Sithu accepts | `offer/screen.tsx` | `POST /api/public/offer/accept` → 200 with a receipt | `RecoveryService.accept` | Offer ACCEPTED; Hold ACTIVE; Reservation HOLD; Opening HELD | "Waiting for Palm & Pine to confirm" | OFR-01 |
| 7 | Staff confirm | `recovery-panel.tsx` | `POST /api/recoveries/opening/confirm` → 200 | `RecoveryService.confirm` | Appointment BOOKED, source RECOVERY; Hold CONFIRMED; Reservation HOLD → APPOINTMENT; Opening FILLED | "You're booked" | REC-06 |
| 8 | Attended and paid | `appointment-drawer.tsx` | `POST /api/appointments/visit-new/outcome` with `{"outcome":"ATTENDED","paid":true}` → 200 | `AppointmentsService.outcome` | COMPLETED, `paidMinor` 300000 | LKR 7,500 → LKR 10,500 | BKG-05 |

</div>

Steps 2 and 3 have **no HTTP call**. You cannot see them in the Network panel, only in the database and in the full record.

When does the opening become visible to others? At the *commit*, the moment when PostgreSQL makes all changes of the transaction valid at once. Before that, no other request can see a cancelled visit without its opening.

## Where the 10,500 comes from

The dashboard number is never stored. `apps/api/src/reports/money.ts#summarise` adds the paid, attended replacements each time: 450000 + 300000 + 300000 = 1050000 minor units, which is LKR 10,500. You can repeat the sum with SQL lab 02.

## When something fails

| Failure | What the user sees | What happens to the data |
|---|---|---|
| No network at step 6 | "No connection right now. Check it and try again." | Nothing. The tap is not stored for later |
| The answer is lost after step 6 | A second tap works | The same key returns the same receipt |
| The API stops at step 5 | "Reconnecting" on staff pages | The deadline is in the database. It is handled at the next start |
| Two people confirm at step 7 | Both see success | One booking; the second gets the same ID |

## Practical lab

1. Replay Palm & Pine. Press F12, open **Network**, tick *Preserve log*, filter *Fetch/XHR*.
2. Cancel the 4:00 pm haircut. Click the request that ends in `/cancel`. Read the payload and the answer.
3. Run `node SlotBack-Academy/Tools/lab.mjs 01 "Palm & Pine"`.
4. Choose **Skip 10 min** and run the lab again.

**Expected observations.** One `cancel` request, then several `GET` requests that refresh the page. The first lab shows OFFERING and one open offer. The second shows Amaya EXPIRED, Nimal skipped with DURATION and Sithu OPEN.

**Common mistakes.** Forgetting *Preserve log*, so the list is emptied. Looking for a request that made Sithu's offer: there is none, the scheduler code did it. Expecting the opening ID in the address of the cancel request: it is in the answer.

## Check yourself

1. Why does the event `changed` contain no data?
2. Which parts would you separate first if one team grew into three, and what would become harder?
3. Where exactly is LKR 10,500 stored?

**Answers.** (1) Clients fetch through the API, so permissions are checked in one place, and a missed event cannot leave wrong facts. (2) Delivery is the most natural candidate, because it already works from stored messages. A failure between the parts would then need its own handling. (3) Nowhere. It is the sum of three `paidMinor` values.
