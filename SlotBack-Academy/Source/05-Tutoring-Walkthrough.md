# Tutoring walkthrough: Bright Path

Preferences. Noor wants one special tutor, so Noor is skipped. You change the preference, and the next offer goes to Noor. Recovered sales go from LKR 0 to LKR 2,500.

## The setup

Sign in as the owner of **Bright Path** and replay the workspace. The clock shows 9:00 am.

- *English lesson*: 45 minutes, LKR 2,500, one student at a time.
- Tutors: Leona Marsh and Imran Vale, 9:00 am to 7:00 pm.
- Leona has a *Training afternoon* from 3:00 to 6:00 pm, so Leona cannot teach at 4:00 pm.
- Hugo Penn has a lesson with **Imran** at 4:00 pm.

![Bright Path uses its own words and icon](../Screenshots/C-overview.png)

## Who is waiting

| Place | Person | Wish |
|---|---|---|
| 1 | Noor Castell | Only with Leona Marsh |
| 2 | Theo Ahlgren | Anyone |
| 3 | Cleo Varga | Only 9:00 am to 12:00 pm |
| 4 | Rafe Lindholm | Anyone |

A waitlist wish has a service, a provider or *Anyone*, dates, a time window, a length and a minimum notice. **All** of them must fit. SlotBack does not guess that Noor "might also like" Imran.

## 1. Cancel and look at the decision

Open **Hugo Penn**, 4:00 pm. Choose **Cancel & find a replacement** and confirm. Open **View recovery**.

![Noor is first in the queue, but wants another tutor](../Screenshots/C-considered.png)

Noor is skipped with *Only wants Leona Marsh*. Theo gets the offer. Being first in the queue is not enough.

## 2. Change the preference

Imagine that Noor calls and says: "Imran is fine too." Open **Waitlist**, choose **Edit** next to Noor, change **With** to **Anyone** and save.

Editing keeps Noor's place in the queue. Theo's open offer also stays, because it was made fairly under the wishes of that moment.

## 3. Decline as Theo

Open **Practice inbox** and open Theo's message in a private window. Choose **Decline**. The queue is read again from the start. Now Noor fits and is asked.

![Two decisions for Noor: first skipped, then offered](../Screenshots/C-preference.png)

SlotBack stores both decisions. This is useful when a customer asks, "Why was I not asked?"

## 4. Finish the journey

1. Open Noor's message in a private window and choose **Accept this time**. Refresh the page: it still says *Waiting for Bright Path to confirm*.
2. On the overview, choose **Confirm booking**.
3. **⋯**, **Jump to visit end**. Open Noor's lesson and choose **Attended and paid**.

Recovered sales go from LKR 0 to **LKR 2,500**.

## What decides the match

The rule is one line of code. It compares the wish with the provider of the opening:

```ts apps/api/src/recovery/matching.ts
if (person.staffId && person.staffId !== slot.staffId) return skip('STAFF', `Only wants ${person.staffName ?? 'another provider'}`);
```

`person.staffId` is empty for *Anyone*, so the line does nothing. If this check were missing, Noor would get an offer for a tutor Noor does not want, and ten minutes would be lost.

## Limits

One student per tutor at a time. Group lessons, a series of lessons, online meeting links and tutor matching by subject level are not part of this release.

## Independent exercise

Replay the workspace. Change **Cleo Varga** to the time window 9:00 am to 5:00 pm *before* you cancel Hugo's lesson. Predict the order of offers if everybody declines. Then test it.

*Answer: Theo, Cleo, Rafe. Noor is still skipped. Cleo now fits, because 4:00 to 4:45 pm lies inside the window, and Cleo keeps the third place.*
