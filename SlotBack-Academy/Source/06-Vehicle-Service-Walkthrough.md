# Vehicle service walkthrough: Harbour Auto

Conflicts. A customer has accepted a time, but the paper diary says that the technician is busy. Staff resolve it, and the time is booked once. Recovered sales go from LKR 0 to LKR 5,000.

## The setup

Sign in as the owner of **Harbour Auto** and replay the workspace. The clock shows 9:00 am.

- *Vehicle inspection*: 60 minutes, LKR 5,000.
- Technicians: Ravi Stone and Jude Marlow, 8:00 am to 5:00 pm.
- Silas Brandt has an inspection with Ravi at 2:00 pm.

> **Limit.** SlotBack plans the time of a **technician**. It does not know lifts, bays, tools or parts. Two technicians can both be booked at 2:00 pm even if the workshop has one lift. A workshop with one bay would have to block the time by hand.

## 1. Cancel and accept

1. Open **Silas Brandt**, 2:00 pm. Choose **Cancel & find a replacement** and confirm.
2. Open **View recovery**. Marek Doyle is skipped with *Is waiting for Oil and filter change*. Freya Nolan has the offer.
3. Open **Practice inbox**, open Freya's message in a private window and accept.

![Marek waits for another service, so Freya is asked](../Screenshots/D-considered.png)

## 2. Add a clash

On the overview, choose **Practice: add a clash**. This acts like a colleague who finds other work in the paper diary. Now choose **Confirm booking**.

![The booking is refused, and the reason is on the screen](../Screenshots/D-conflict.png)

The booking is **refused**: *Ravi Stone is busy from 2:00 pm to 3:00 pm*. Freya's page still says *Waiting for Harbour Auto to confirm*. This is why SlotBack never tells a customer "booked" before a person has confirmed.

## 3. Choose how to resolve it

| Situation | What staff do | Result |
|---|---|---|
| The other work can move | Calendar, **Block time**, remove *Other work written in the paper diary*, then **Confirm booking** | Freya is booked |
| The other work stays | **Report a conflict**, then **Release and tell the customer** | The opening closes, and Freya keeps the place on the waitlist |

Take the first way. Be quick on a running clock: a hold lasts five minutes. On a paused practice clock there is no hurry.

## 4. Try to book the time twice

Choose **New appointment**, *Vehicle inspection*, **With** Ravi Stone, today. 2:00 pm is not in the list. One technician, one time, one booking. Even if two members of staff press save in the same second, PostgreSQL accepts one of them (guide 15).

## 5. Finish

**⋯**, **Jump to visit end**. Open Freya's visit and choose **Attended and paid**. Recovered sales go from LKR 0 to **LKR 5,000**.

![Harbour Auto after the paid inspection](../Screenshots/D-paid.png)

## Why the conflict is checked twice

The database can stop two *bookings* from overlapping. It cannot know about work on paper. So SlotBack checks the diary, shows the result, and leaves the last word to a person. The check runs when the customer accepts and again when staff confirm, because five minutes can lie between them.

```ts apps/api/src/recovery/recovery.service.ts
await this.diary.assertFree(tx, { ...opening, busyUntil: busyUntil(opening), customerId: hold.customerId }, { holdId: hold.id });
```

`{ holdId: hold.id }` tells the check to ignore Freya's own hold. Without it, the hold would block its own booking.

## Independent exercise

Replay the workspace and go to the refused confirmation again. This time choose **Report a conflict**. Answer from the screens: What does Freya's page say? Is Freya still on the waitlist? Can 2:00 pm with Ravi be booked now? What do recovered sales show? (Case REC-08.)

*Answer: the time is no longer available; yes, still active; no, it is marked as busy; LKR 0.*
