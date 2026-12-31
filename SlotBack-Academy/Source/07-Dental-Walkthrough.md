# Dental walkthrough: Bay Dental

One provider, a customer who says no, and the difference between a paid visit and a no-show. Paid attendance adds LKR 3,500. A no-show adds nothing.

## Limits of this example

This is a **scheduling** example with fictional names. It stores no treatment, no reason for the visit and no health data. SlotBack plans the time of one provider. It does not manage chairs, rooms or patient records, and it makes no claim about legal compliance. The offer text names the service, so a real clinic would need to decide with a professional which words may appear in a message.

## The setup

Sign in as the owner of **Bay Dental** and replay the workspace. The clock shows 9:00 am.

- *Dental appointment*: 30 minutes, LKR 3,500.
- One provider: Dr Ana Quill, 9:00 am to 5:00 pm. Every appointment competes for the same time.
- Felix Harrow is at 11:00 am and Greta Voss at 11:30 am. They are *adjacent*: one ends when the next begins. That is allowed.

## Who is waiting

| Place | Person | Wish |
|---|---|---|
| 1 | Zadie Holt | Fits |
| 2 | Emil Thorne | Needs one day's notice |
| 3 | Lina Farrow | Fits |
| 4 | Oscar Bell | Only from 1 January |

## 1. Cancel, then decline

1. Open **Greta Voss**, 11:30 am. Choose **Cancel & find a replacement** and confirm. Zadie has the offer.
2. Open **Practice inbox**, open Zadie's message in a private window and choose **Decline**.

Zadie keeps the place on the waitlist. *Decline* means "not this time". *Leave the waitlist* is a separate choice with a second question.

![Zadie declined, Emil needs more notice, Lina is asked](../Screenshots/E-considered.png)

Emil is skipped with *Needs 1440 minutes' notice*. The visit is 150 minutes away. SlotBack uses the longer of two values: the notice of the business and the notice of the person.

## 2. Accept and hold

Open Lina's message in a new private window and accept. The time is held for five minutes. During this time:

- nobody else can book or be offered 11:30 am;
- Lina sees *Waiting for Bay Dental to confirm*;
- there is no booking and no sale yet.

![A held time on the customer's phone](../Screenshots/E-held.png)

On the overview, choose **Confirm booking**.

## 3a. Lina comes and pays

**⋯**, **Jump to visit end**. Open Lina's visit and choose **Attended and paid**. Recovered sales go from LKR 0 to **LKR 3,500**.

![Paid attendance counts](../Screenshots/E-paid-3500.png)

## 3b. Lina does not come

Replay the workspace and repeat steps 1 and 2. After the visit time, choose **No-show**. Recovered sales stay at LKR 0.

![A no-show adds nothing](../Screenshots/E-no-show.png)

| | Paid | No-show |
|---|---|---|
| Visit status | `COMPLETED` | `NO_SHOW` |
| `paidMinor` | 350000 | empty |
| Eligible openings | 1 | 1 |
| Attended replacements | 1 | 0 |
| Attended recovery rate | 100% | 0% |
| Recovered sales | LKR 3,500 | LKR 0 |

The rate becomes 0%, not "no data". There was an opening, and it did not lead to a visit.

The database also refuses money on a visit that did not happen (`appointment_paid_only_when_attended`). Even a mistake in the code cannot store it.

## What the customer page shows

The page contains the business, the city, the service, the provider, the time, the price and the first name of the person who owns the link. It does not show the queue, other customers, email addresses or internal IDs.

## Independent exercise

Replay the workspace. Accept as Zadie, then do **not** confirm. Choose **Skip 10 min**. What does Zadie's page say? Who has the offer now? At which minute did the hold end, and where can you read it? (Case REC-09.)

*Answer: the hold has ended; Lina; at 9:05 am, in the full record under View recovery. The clock stops at each deadline on the way.*
