# Real-time updates and notifications

Deadlines that survive a restart, screens that refresh by themselves, and messages that are stored before they are handed over.

## In plain words

Three helpers work in the background. The **watchman** looks at the clock each second and asks: *is a deadline over?* The **bell** tells open screens that something changed. The **post box** keeps each letter until it is handed over. If the building loses power, the deadlines and letters are still there, because they are written in the database and not in someone's memory.

## The scheduler

![One tick of the scheduler](../Diagrams/scheduler.svg)

```ts apps/api/src/recovery/recovery.scheduler.ts
@Interval(1000)
async tick() {
if (this.running || this.config.schedulerOff) return;
this.running = true;
```

**Why not `setTimeout` for each offer?** A timer lives in memory. Restart the API, and all timers are gone. Offers would stay open forever. SlotBack stores `expiresAt` and looks for passed deadlines. After a restart, the first look finds everything that became due in between.

`apps/api/src/recovery/recovery.service.ts#RecoveryService.processDue` collects four kinds of deadlines: open offers, active holds, quiet hours that end, and exhausted openings whose start has passed. It sorts them by time and settles each in its **own** transaction. In that transaction it locks and reads again, because a customer may have accepted a millisecond before.

One bad record is logged and does not stop the others.

## Business time and real time

| Clock | Used for | Why |
|---|---|---|
| `Clock` (business time) | Offers, holds, notice, visits, reports | In a practice workspace you can move it |
| Real time | Sessions, message retries, rate limits | A practice clock must not end your sign-in or slow down retries |

**Skip 10 min** moves the clock in steps. If a hold ends at 1:05 and an offer at 1:10, the first is settled at 1:05 and the second at 1:10. A single jump would give both the time 1:10, and the record would be wrong.

## Messages: the transactional outbox

A cancellation must do two things: change the database and send a message. What if one works and the other fails?

| Order | Failure | Result |
|---|---|---|
| Send, then save | Saving fails | The customer has an offer that does not exist |
| Save, then send | The API stops in between | The offer exists, nobody knows it |
| **Save the change and the message together, send later** | Sending fails | The message is still there and is tried again |

The third is the *transactional outbox*. `queue` writes a `Delivery` row in the **same** transaction as the offer. After the commit, `apps/api/src/delivery/delivery.service.ts#DeliveryService.flush` takes due rows and hands them to the channel.

```sql apps/api/src/delivery/delivery.service.ts
"nextAttemptAt" = now() + make_interval(secs => 5 * power(3, "attempts"))
…
ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT ${limit})
```

- Before the message is handed over, the next attempt is already planned. If the program stops now, the message is tried again later.
- The waits grow: 5, 15, 45 and 135 seconds. After five attempts the status is FAILED.
- `SKIP LOCKED` lets a second worker take *other* messages and not wait.

This is **at-least-once** delivery. If the provider accepts a message and the program stops before it writes that down, the message goes out twice. A real provider should therefore get our message ID as its own idempotency key. *Exactly once* across two systems cannot be promised.

## What "captured" means

SlotBack has no provider for SMS, WhatsApp or email. The local channel keeps the message and returns CAPTURED.

| Status | Meaning |
|---|---|
| PENDING | Waiting to be handed over |
| CAPTURED | Kept in the practice inbox. **Not sent** |
| SENT | A provider accepted it. Not used today; `sentAt` is set only here |
| FAILED | Given up after five attempts |

![The practice inbox](../Screenshots/A-inbox-two.png)

The private link is not stored. The database has only its hash. In a practice workspace, the link is calculated again when you choose **Open as customer**. In a normal business this endpoint answers 403 `DEMO_ONLY`, and staff cannot see a customer's link.

**What a real provider still needs:** an account, a class with the method `send`, its message ID and status reports, sender rules of each country, consent texts, a stop word for SMS, and costs. None of this is built.

## Live updates

The web app opens one Socket.IO connection. The server checks the session cookie and the origin, and puts the connection in the room of its business:

```ts apps/api/src/realtime/realtime.gateway.ts
await socket.join([`business:${caller.businessId}`, `session:${caller.sessionId}`]);
…
changed(businessId: string) { this.server?.to(`business:${businessId}`).emit('changed'); }
```

| Situation | What happens |
|---|---|
| Something changed | Event `changed` without data. The page fetches again |
| Connection lost | The page shows it and asks every 8 seconds |
| Connection back | Event `ready`. The page loads everything again |
| Sign-out or 12 hours over | The server closes the connection |
| Customer page | No live connection. It asks every 4 seconds |

The client cannot choose a room. There is no message like "subscribe to business X", so there is nothing to attack.

**Why no events for customers?** A phone page is open for a few minutes. Asking every 4 seconds is simple and needs no second kind of permission.

## Limits of this design

- One API process. Several processes would need a shared adapter for Socket.IO. The locks already make double work harmless.
- `processDue` reads all open offers every second. This is fine for this size. For thousands of businesses, the query should ask only for due rows.
- A deadline is noticed up to about a second late. The *acceptance* is still exact, because it checks the time itself.

## Practical lab

1. Replay Palm & Pine and cancel the 4:00 pm haircut. Open **Network**, filter **WS**, choose the connection and its **Messages** tab.
2. Choose **Skip 10 min**. Watch the messages.
3. Stop the practice app with Ctrl+C while Sithu's offer is open. Look at the page. Start the app again.

**Expected observations.** One or more short messages with only the word `changed`. After the stop, the page says that it is reconnecting. After the start it recovers without a reload, and the offer is still there, because the practice clock is paused and the deadline is in the database.

**Common mistakes.** Looking for the new offer inside the WebSocket message. Waiting in real time for a practice deadline while the clock is paused. Reading CAPTURED as "delivered".

## Check yourself

1. The API was down for one hour. Which offers are wrong when it starts?
2. Why does the claim in `flush` plan the next attempt *before* the message is handed over?
3. A manager asks for "exactly one SMS". What do you answer?

**Answers.** (1) None after the first look. Passed deadlines are settled at the start, before the regular ticks. An accept in between is refused by its own time check. (2) If the program stops in the middle, the message must become due again without help. (3) We can promise at least once, and make doubles unlikely with an ID that the provider recognises.
