# Physiotherapy walkthrough: Coast Movement

Breaks and cleanup time. Learn why a time that looks free can still be refused, then recover a 2:00 pm appointment and record LKR 4,500.

## Limits of this example

This is a **scheduling** example. The names are fictional, and no complaint, diagnosis or treatment is stored. SlotBack is not a clinical system, and nothing here says that it meets health or privacy law. Do not type health details into the notes field.

## The setup

Sign in as the owner of **Coast Movement** and replay the workspace. The clock shows 9:00 am.

- *Physiotherapy appointment*: 60 minutes, LKR 4,500, **15 minutes to clean up**.
- Tarin Vale works 8:00 am to 12:00 pm and 1:00 pm to 5:00 pm. Two periods on one day are a *split shift*.
- Tarin already has Petra Lund at 9:30 am and Owen Hale at 2:00 pm.

![Hours with a lunch break, and a service with time to clean up](../Screenshots/B-team.png)

## The buffer rule

A *buffer* is time the provider needs after a visit. The customer pays for and sees 60 minutes. The provider is busy for 75. The visit **and** its buffer must fit inside one working period.

Work out Tarin's free times by hand before you look:

| Try | Why |
|---|---|
| 8:00 or 8:15 am | Already in the past; it is 9:00 am |
| 10:30 am | Petra's visit ends at 10:30, but cleaning lasts until 10:45 |
| **10:45 am** | Ends 11:45, clean until 12:00. It fits exactly |
| 11:00 am | Cleaning would last until 12:15, into lunch |
| 1:00 pm | Busy until 2:15 pm, but Owen starts at 2:00 pm |
| 3:00 pm | Owen's cleaning lasts until 3:15 pm |
| **3:15, 3:30, 3:45 pm** | 3:45 + 75 minutes = 5:00 pm, exactly the end of the day |
| 4:00 pm | Would end at 5:15 pm |

## Check it on the screen

Choose **New appointment**, *Physiotherapy appointment*, **With** Tarin Vale, today. The list has exactly 10:45 am, 3:15 pm, 3:30 pm and 3:45 pm (case BKG-04).

![Only times where the visit and its buffer fit are offered](../Screenshots/B-free-times.png)

Search for *Dana Whitlow*, choose **10:45 am** and book. In the calendar, the striped part below a visit is the buffer.

![The calendar shows the buffer as a striped area](../Screenshots/B-calendar.png)

If a colleague had taken 10:45 a second earlier, the save would be refused with a reason. The list is a help. The check at saving is the rule, and a database constraint stands behind it.

## Recover the 2:00 pm appointment

1. Open **Owen Hale**, 2:00 pm. Choose **Cancel & find a replacement** and confirm.
2. Open **View recovery**.

![Who was considered at Coast Movement](../Screenshots/B-considered.png)

| Person | Result | Reason on the screen |
|---|---|---|
| Elin Moreau | Skipped | Is available 8:00 am to 12:00 pm |
| Kaveh Lindo | Skipped | Only wants Mina Ortiz |
| Sanjay Brook | Offered | First eligible person in the queue |

3. Open **Practice inbox**, open Sanjay's message in a private window and accept. Refresh the page.
4. On the overview, choose **Confirm booking**.
5. **⋯**, **Jump to visit end**. Open Sanjay's visit and choose **Attended and paid**.

Recovered sales go from LKR 0 to **LKR 4,500**. The report counts one eligible opening and one attended replacement.

## Look at the stored time

```powershell
node SlotBack-Academy/Tools/lab.mjs 04 "Coast Movement"
```

`visit_ends` and `busy_until` differ by 15 minutes. The customer is free again at the first time, the provider at the second.

## Independent exercise

As the owner, add a service *Assessment*, 30 minutes with 10 minutes to clean up, and give it to Mina Ortiz. Mina has visits at 10:00 am (60 + 15 minutes) and 3:00 pm (30 + 10 minutes). Write down the last possible start before lunch. Then check it in **New appointment**.

*Answer: 11:15 am. The earlier visit blocks Mina until 11:15. The assessment needs 40 minutes, so 11:15 ends at 11:55, and 11:30 would run past 12:00.*
