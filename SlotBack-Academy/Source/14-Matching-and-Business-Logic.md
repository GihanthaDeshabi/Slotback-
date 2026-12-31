# Matching and business logic

Who is asked, in which order, and why someone is skipped. All examples can be repeated in the practice app.

## In plain words

Imagine a queue at a door. When a place becomes free, you go along the queue from the front. You ask each person's card three kinds of questions: *May I ask you? Does this fit you? Is there still time?* The first person with only good answers gets the place **offered**. You do not ask the second person until the first has answered or the deadline has passed.

There is no hidden score. The first person who fits is asked. This is easy to explain to a customer who complains.

## The rules, in order

The function is short and has no database and no clock. Everything it needs is given to it.

```ts apps/api/src/recovery/matching.ts
export function evaluate(slot: Slot, rules: StudioRules, person: Candidate, situation: Situation): Verdict {
if (person.status !== 'ACTIVE') return skip('NOT_ACTIVE', 'Not active on the waitlist');
if (!person.consentAt) return skip('NO_CONSENT', 'Has not agreed to receive offers');
if (person.optedOut) return skip('OPTED_OUT', 'Opted out of offers');
```

| No. | Code | Question | Example |
|---|---|---|---|
| 1 | `NOT_ACTIVE` | Is the entry active? | Paused people keep their place but are not asked |
| 2 | `NO_CONSENT` | Did the person agree to messages? | Stored with a time |
| 3 | `OPTED_OUT` | Did the person say stop? | Counts for every waitlist of this business |
| 4 | `SERVICE` | Is it the same service? | A haircut place is not offered to someone waiting for colour |
| 5 | `DURATION` | Is the time long enough? | Nimal needs 90 minutes, the opening has 45 |
| 6 | `STAFF` | Is it the wished provider? | Kaveh only wants Mina Ortiz |
| 7 | `DATE` | Is the date in the range? | Oscar is free only from 1 January |
| 8 | `TIME` | Does the **whole** visit fit in the wished hours? | Elin is available 8:00 am to 12:00 pm |
| 9 | `NOTICE` | Is there enough time to travel? | Emil needs one day |
| 10 | `BUSY` | Is the customer already booked then? | Overlapping visit or hold |
| 11 | `OPEN_OFFER` | Is another offer waiting for this customer? | Two openings at the same time |

The first "no" ends the check. The code and the sentence are stored as a `CandidateDecision`, so the screen can always answer the question "Why was I not asked?".

## The queue

```ts apps/api/src/recovery/matching.ts
export const byQueueOrder = (a: Pick<Candidate, 'joinedAt' | 'id'>, b: Pick<Candidate, 'joinedAt' | 'id'>) =>
a.joinedAt.getTime() - b.joinedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
```

The earliest `joinedAt` wins. If two people joined in the same millisecond, the ID decides. The ID has no meaning, but it is **stable**: the same data always gives the same order. Without it, the database could return the two in any order, and a test would sometimes fail.

Pausing and resuming keeps the place. Leaving and joining again gives a new place at the end.

## The search as pseudocode

This is `apps/api/src/recovery/recovery.service.ts#RecoveryService.offerNext` in short form:

```text
inside the transaction that has locked the opening:
  people  = active entries of this business, ordered by joinedAt, then id
  asked   = everyone who ever got an offer for the same root opening
  busy    = customers with a visit or hold that overlaps the opening
  open    = customers with another open offer
  for each person in people:
      if person is in asked:            continue
      verdict = evaluate(opening, rules, person, now, busy, open)
      if verdict is a refusal:          store code and reason; continue
      lock the entry; if it is no longer active: continue
      store offer, decision, message and record; opening = OFFERING
      stop, one person was found
  nobody was found: opening = EXHAUSTED
```

## Three answers for case SAL-1600

The opening is Wednesday 30 December, 4:00 pm to 4:45 pm, *Signature haircut*, 45 minutes. The time is 1:00 pm.

| Place | Person | Check that decides | Result |
|---|---|---|---|
| 1 | Amaya | All eleven pass | Offer until 1:10 pm |
| 2 | Nimal | No. 5: 90 > 45 | Skipped, *Needs 90 minutes; this opening is 45* |
| 3 | Sithu | All eleven pass | Offer until 1:20 pm |

Nimal is judged only at 1:10 pm, when the code goes on after Amaya. That is why the decision list first shows only one name.

![Decisions after the first deadline](../Screenshots/A-decisions.png)

## Time rules

**Notice.** The longer of two values counts: the notice of the business and the notice of the person. With 60 minutes for the business and 1,440 for Emil, Emil needs 1,440. At exactly the limit the person is still eligible, because the code asks for *less than*.

**Offer deadline.** The offer lasts 10 minutes, or shorter if the visit starts earlier:

```ts apps/api/src/recovery/recovery.service.ts
const expiresAt = earliest(addMinutes(now, business.offerMinutes), opening.startsAt);
```

**The exact instant.** A deadline at 1:10:00 means that 1:10:00 is too late:

```ts apps/api/src/recovery/matching.ts
export const isOver = (deadline: Date, now: Date) => now.getTime() >= deadline.getTime();
```

One function is used everywhere. If the accept code said `>` and the scheduler `>=`, one instant would belong to both or to neither.

**Quiet hours.** By default, no offer is sent from 9:00 pm to 7:00 am. The opening gets the status WAITING and a `resumeAt`. At 7:00 am the search starts with the notice of *that* moment.

## The buffer is for the provider, not the customer

A physiotherapy visit takes 60 minutes and needs 15 to clean up. The buffer blocks the provider. It is **not** part of the customer's wish. A customer who is free from 2:00 to 3:00 pm fits a 2:00 pm visit, although the room is busy until 3:15.

## The life of an opening

![States of an opening](../Diagrams/opening-states.svg)

Not every arrow is possible. A FILLED opening cannot get a new offer. If the replacement is cancelled later, a **new** opening is made. It remembers the first one in `rootOpeningId`. So the report counts one eligible opening, and people who were already asked are not asked again.

## What the numbers mean

`apps/api/src/reports/money.ts#summarise` is also a pure function.

| Number | Definition |
|---|---|
| Eligible openings | Different root openings in the period |
| Confirmed | Openings with a booked replacement |
| Attended | Replacements that came |
| Recovery rate | Attended ÷ eligible. Empty if nothing was eligible |
| Recovered sales | Sum of `paidMinor` of attended replacements |
| Moved visits | Replacements who only moved their own visit of the same service. Not counted as recovered |

The report also shows an **estimated contribution**. The owner enters how many places would have been filled anyway, the margin and extra costs per visit:

`sales × (1 − refill) × margin − visits × (1 − refill) × extra cost`

With the defaults 30%, 60% and 0, LKR 10,500 gives 10,500 × 0.7 × 0.6 = **LKR 4,410**. This is an estimate from assumptions, not a profit.

## Edge cases worth a question

| Case | What happens | Why |
|---|---|---|
| Nobody fits | EXHAUSTED; a "Search again" button | New people may join later |
| Two openings, one waiting person | One offer. The second opening skips with OPEN_OFFER | One question at a time for each customer |
| The customer accepts, then a colleague reports a conflict | The hold ends, a message says so, the time becomes busy | The diary of the real world wins |
| A person is paused while an offer is open | The offer is withdrawn, the next person is asked | Staff decision |
| The business changes the offer time to 20 minutes | Only new offers are longer | A promise already made is kept |

## Practical lab

1. Replay **Bright Path** and cancel Hugo Penn's lesson. Before you open **View recovery**, write down for each waiting person which rule decides.
2. Compare with *Who was considered*.
3. Now try a boundary in a unit test. Open `apps/api/test/unit/matching.spec.ts`, find the notice test, and change one number so that it must fail. Run `npm run test:unit`. Put the number back.

**Expected observations.** The unit test names the rule and prints expected and received values. It finishes without a database.

**Common mistakes.** Looking only at the start time for rule 8: a 90-minute visit at 4:30 pm does not fit "until 5:30 pm" by half an hour. Thinking that skipped people lose their place: they keep it. Expecting a decision row for someone behind the first eligible person: nobody has looked at them yet.

## Check yourself

1. Why is `evaluate` given `now` as a value and does not call a clock?
2. Two people both fit. The second is a better customer. Who is asked, and where would you change that?
3. A business has a recovery rate that is empty, not 0%. What does this tell you?

**Answers.** (1) A test can choose any moment, and all checks of one decision use the same time. (2) The first. A different order belongs in `byQueueOrder`, with a rule that can be explained to customers. (3) There was no eligible opening in the period, so there is nothing to divide.
