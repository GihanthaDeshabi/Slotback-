# Salon walkthrough: Palm & Pine

The main example of this academy, case SAL-1600. A 4:00 pm haircut is cancelled, Amaya does not answer, Nimal does not fit, and Sithu takes the time. Recovered sales go from LKR 7,500 to LKR 10,500.

## Before you start

- Practice app running, signed in as the **owner of Palm & Pine**.
- Replay the workspace: **⋯** next to the practice clock, **Replay this workspace…**, **Reset this workspace**.
- The practice clock shows Wednesday 30 December 2026, 1:00 pm, and stands still.
- **Recovered sales** on the overview shows LKR 7,500. This is not a typed-in number: it is the sum of two paid replacements that happened earlier that day, a hair treatment for LKR 4,500 and a haircut for LKR 3,000.

| Person | Role in the story |
|---|---|
| Ishan Cooray | Has the 4:00 pm haircut with Anu Silva, 45 minutes, LKR 3,000 |
| Amaya Jayasuriya | First on the waitlist, fits |
| Nimal Rathnayake | Second, but needs 90 minutes |
| Sithu Fernando | Third, fits |

## Check the setup

Open **Team & services**. Haircut is 45 minutes, LKR 3,000. Anu Silva works 9:00 am to 6:00 pm and offers it. Open **Settings**. A customer has 10 minutes to reply, and staff have 5 minutes to confirm.

![Business and offer settings of Palm & Pine](../Screenshots/A-settings.png)

## 1. Cancel the haircut

On the overview, open **Ishan Cooray**, 4:00 – 4:45 pm. Choose **Cancel & find a replacement**. Read the question, then confirm.

![The question before cancelling says what will happen](../Screenshots/A-cancel-dialog.png)

The live recovery now shows Amaya with ten minutes. Recovered sales did not change, because nothing has been earned.

![Amaya has the first offer. The panel says that the message is simulated](../Screenshots/A-offer-amaya.png)

## 2. Let the first offer expire

Choose **Skip 10 min**. The clock shows 1:10 pm. A deadline is over at its exact instant, so Amaya's offer has ended. SlotBack looks for the next person.

Choose **View recovery** and read *Who was considered*.

![Every person has a reason: Nimal needs 90 minutes and the opening has 45](../Screenshots/A-decisions.png)

Why does Nimal not get half a visit? The stored wish is 90 minutes. An offer that cannot be kept would waste ten minutes and disappoint a customer.

## 3. Answer as Sithu

Open **Practice inbox**. The message to Sithu has the button **Open as customer**. To see it with an independent customer session, choose **Copy link** and paste it into a private window.

![Two messages. Both are captured on this computer, and only Sithu's can still be answered](../Screenshots/A-inbox-two.png)

![The customer page on a phone-sized screen](../Screenshots/A-phone-offer.png)

Choose **Accept this time**. The page says *Waiting for Palm & Pine to confirm*. Refresh it: the page stays the same, because the state is in the database and not in the browser.

![Held, not booked. The page looks the same after a refresh](../Screenshots/A-phone-held.png)

## 4. Confirm as staff

Go back to the overview. It says *Accepted, waiting for you*. SlotBack has already checked the diary again. Choose **Confirm booking**.

![Staff see the diary check before they confirm](../Screenshots/A-held.png)

The customer page changes to *You're booked* by itself. Recovered sales are **still** LKR 7,500. A confirmed booking is a promise, not income.

## 5. Record the visit

Open **⋯** next to the clock and choose **Jump to visit end**. Open Sithu's visit and choose **Attended and paid**.

![After the visit, staff record what happened](../Screenshots/A-outcome.png)

![Recovered sales are LKR 10,500](../Screenshots/A-paid-10500.png)

| Moment | Recovered sales |
|---|---|
| Before | LKR 7,500 |
| Offer open, time held, booking confirmed | LKR 7,500 |
| Attended and paid | LKR 10,500 |

Open the visit again. The question is gone, so the sale cannot be recorded twice.

## 6. Compare with a no-show

Replay the workspace and repeat steps 1 to 4. After **Jump to visit end**, choose **No-show**. Recovered sales stay at LKR 7,500, and the report counts one replacement no-show. Without this rule, the owner would believe that a time was saved when nobody came.

## 7. Check the other businesses

Sign in to another practice business in a different browser or a private window. Its calendar, inbox, clock and sales are unchanged.

## Independent exercise

Replay the workspace. This time **decline** as Amaya in place of waiting. Before you click, write down: Who is asked next? How many minutes have passed on the clock? Does Amaya keep the place on the waitlist? Then check your answers on the screen (case OFR-02).
