# Concurrency and data integrity

What happens when two people click in the same moment. Transactions, locks, constraints and safe repeats, with measured results.

## In plain words

Two people see one free chair and both sit down. In software this happens because each looks first and acts a moment later. Between looking and acting, the world can change. This is a **race condition**.

The remedy has two parts. First a *lock*: only one person at a time may look **and** act. Then a *constraint*: even if someone forgets the lock, the chair itself has only one seat.

## The danger, shown in time

| Time | Request 1 | Request 2 |
|---|---|---|
| 0 ms | Is 4:00 pm free? Yes | |
| 2 ms | | Is 4:00 pm free? Yes |
| 5 ms | Book it | |
| 7 ms | | Book it. **Double booking** |

Checking more carefully does not help. Both checks were correct when they were made.

## Transactions and isolation

A *transaction* makes several changes at once: all or none. PostgreSQL's normal level is **Read Committed**: each statement sees what other transactions have already committed. It does not stop the table above. So SlotBack adds locks.

## Row locks

`SELECT … FOR UPDATE` reads a row and keeps it. Another transaction that wants the same lock waits until the first commits.

![Two acceptances of one offer](../Diagrams/race.svg)

The important step is the last one. After waiting, the second request **reads again**. It would be wrong to decide with what it knew before the wait.

```ts apps/api/src/recovery/recovery.service.ts
const { opening, offer, now } = await this.lockOffer(tx, token);
if (offer.status === 'ACCEPTED' && offer.acceptKey === key && offer.hold) return { hold: offer.hold, repeated: true };
this.assertOpen(offer, now);
```

## The same order everywhere

Transaction A locks 1 and wants 2. Transaction B locks 2 and wants 1. Both wait forever. This is a **deadlock**. PostgreSQL ends one of them after about a second.

SlotBack avoids it with one order: **opening, then offer or hold, then reservation**. A cancellation locks the appointment and creates its opening inside the same transaction. If a deadlock still happens, `apps/api/src/core/database.ts#Database.tx` runs the whole transaction again, at most four times.

A repeat is safe only because the transaction contains nothing but database changes. A sent email could not be taken back.

## One door for every booking

Manual bookings, moved visits, customer acceptances, confirmations and blocked times all call `apps/api/src/booking/diary.service.ts#DiaryService.assertFree`. It locks the row of the **provider**:

```ts apps/api/src/booking/diary.service.ts
await tx.$queryRaw`SELECT "id" FROM "Staff" WHERE "id" = ${slot.staffId}::uuid FOR NO KEY UPDATE`;
```

**Why the provider?** A blocked time is in another table, `DiaryBlock`. The overlap constraint protects only `Reservation`. With the lock, a block and a booking for the same provider take turns. An earlier version had no such lock, and a review found that both could win. The race test *a blocked time and a booking never both win* now covers it.

The price: two bookings for one provider wait for each other for some milliseconds, even at different times. Two providers do not wait.

## The last line of defence

If a developer forgets the lock next year, the exclusion constraint `reservation_no_staff_overlap` still refuses the second row. The user reads "That time was just taken". Guide 11 explains the constraint.

| Layer | Purpose | Without it |
|---|---|---|
| Lock and check again | A correct decision and a friendly message | The constraint would answer, later and less precisely |
| Constraint | A guarantee for every path, also future ones | One forgotten lock makes a double booking |

## Neighbours are not a clash

A visit from 4:00 to 4:45 and one from 4:45 to 5:30 may stand next to each other. Ranges are *half-open*: the start belongs to the visit, the end does not. Two ranges overlap only if each starts before the other ends. With `<=` in place of `<`, every full day would be impossible. Bay Dental in guide 07 has such neighbours at 11:30 am. With a buffer, the *busy* time counts and not the visit.

## From hold to booking without a gap

When staff confirm, the hold must become a booking. Deleting one row and inserting another would be correct inside a transaction. Changing the owner of the **same** row is simpler: the time is never free, not even in the middle.

```ts apps/api/src/recovery/recovery.service.ts
await tx.reservation.update({ where: { holdId: hold.id }, data: { kind: 'APPOINTMENT', appointmentId: appointment.id } });
```

## Idempotency: a repeat is not a new order

*Idempotent* means that doing it twice has the same effect as doing it once. A phone loses its network after the tap. The customer taps again. Did the first tap work?

| Action | How a repeat is recognised | Second answer |
|---|---|---|
| Accept an offer | `idempotency-key` stored in `acceptKey` | The same receipt |
| Accept with another key | Another person or another tap | 409 `OFFER_USED` |
| Cancel a visit | The visit already has an opening | The same opening, `repeated: true` |
| Confirm a hold | The opening is FILLED | The same booking |
| New booking | `idempotency-key` stored on the visit | The same booking |
| Record the same outcome | The status already has this value | The same visit |
| Queue a message | `dedupeKey` is unique | No second message |

## Two editors: the version number

Two colleagues open the same visit. One moves it. The other saves an old form. A lock does not help, because people think for minutes. So the form sends the `version` it saw. If the stored version is higher, the answer is 409 `STALE`, and the person looks again. This is *optimistic locking*: no waiting, but a check at the end.

## Local results

The race suite starts the real API and sends real HTTP requests at the same time. This run was made alone on the development computer, with the API, the database and the client together on 8 GB of memory.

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

In another run the hold won 4 of 8 rounds. Which side wins depends on milliseconds. That exactly one wins does not.

**What this proves, and what not.** It proves that these conflicts have one winner and leave exactly one row. It does not prove a capacity. No load test with many businesses was made, and the times are from one laptop. The 100 requests share 12 database connections, so the slowest wait longest.

## Practical lab

1. Open the overview of **Palm & Pine** in two browser windows, both signed in as the owner. Replay, cancel the 4:00 pm haircut and accept Amaya's offer.
2. Choose **Confirm booking** in both windows as fast as you can.
3. Run `node SlotBack-Academy/Tools/lab.mjs 01 "Palm & Pine"`.
4. Now see a lock with your own eyes. Open two pgAdmin query windows on `slotback_practice`. In the first run `BEGIN; SELECT id FROM "Opening" LIMIT 1 FOR UPDATE;`. In the second run the same. The second waits. Run `ROLLBACK;` in the first, then in the second.

**Expected observations.** Both windows show success, and there is one replacement booking. In step 4, the second query answers the moment the first transaction ends.

**Common mistakes.** Leaving the transaction of step 4 open: the app then waits for the same row and answers with an error after some seconds. Always finish with `ROLLBACK`. Thinking that `await` in JavaScript protects from races: it orders work inside one request, not between two.

## Check yourself

1. Why must the second request read the offer again after it gets the lock?
2. Would a unique index on `(staffId, startsAt)` be enough against double bookings?
3. Why is a lock the wrong tool for two people editing a form?

**Answers.** (1) The first request changed it while the second was waiting. (2) No. 4:00–4:45 and 4:15–5:00 have different starts but overlap. (3) A lock would be held while a person thinks or goes to lunch.
