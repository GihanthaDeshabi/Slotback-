# Product and feature map

What SlotBack does, who uses it, and where each feature lives. Read this before the walkthroughs, so that every screen has a meaning.

## The problem

A customer cancels at 1:00 pm for 4:00 pm. The business has a waitlist, but someone must phone people one by one. Two people may say yes, and nobody remembers who was first. Often the time stays empty.

SlotBack asks **one person at a time**, in the order they joined. Each person has a deadline. When someone accepts, the time is **held**, not booked. A member of staff confirms it, because the business may know something the computer does not.

![The overview of Palm & Pine at 1:00 pm, before anything is cancelled](../Screenshots/A-overview.png)

## Who does what

| Person | Can do | Cannot do |
|---|---|---|
| **Owner** | Everything below, plus settings, prices, team, accounts, reports and replaying a practice workspace | See another business |
| **Staff** | Calendar, bookings, customers, waitlist, recoveries, attendance and payment | See sales, open reports, change settings, prices or accounts |
| **Customer** | Join the public waitlist; accept, decline or leave with one private link; see the result | See any other customer. No account exists |

The server checks these rights on every request. Hiding a button is only a courtesy.

## Permission matrix

| Action | Owner | Staff | Customer link | Nobody signed in |
|---|---|---|---|---|
| Book, move, cancel, record outcome | Yes | Yes | No | No |
| Waitlist: add, edit, pause | Yes | Yes | No | Join only |
| Confirm a held time, report a conflict | Yes | Yes | No | No |
| Reports and recovered sales | Yes | No, 403 | No | No, 401 |
| Services, team, business settings | Yes | Read only | No | No |
| Accounts of colleagues | Yes | No, 403 | No | No |
| Practice clock and inbox | Practice only | Practice only | No | No |
| Replay a workspace | Practice only | No, 403 | No | No |
| Accept or decline one offer | No | No | Yes, once | No |

## Glossary

| Word | Meaning in SlotBack |
|---|---|
| **Opening** | A cancelled time that SlotBack tries to fill |
| **Waitlist entry** | One person waiting for one service, with wishes and consent |
| **Offer** | A question to one person, with a deadline (10 minutes by default) |
| **Hold** | An accepted time that waits for staff (5 minutes by default) |
| **Reservation** | The database row that really occupies time, for a hold or a booking |
| **Buffer** | Minutes a provider needs after a visit to clean up or prepare |
| **Provider** | The person who does the work: stylist, tutor, technician |
| **Recovered sales** | Money from replacements that were attended **and** paid |
| **Practice workspace** | A fictional business with its own clock, inbox and replay |

## Set up a business

Anyone can register at `/register`. A new business starts with zero customers, bookings, waitlist entries and sales. The owner chooses a type, which changes only words, icons and suggested services. No booking rule depends on it, so an unusual business can choose *Other appointments* and add its own services without a code change.

![Team and services of Palm & Pine](../Screenshots/A-team.png)

Ten currencies are supported: LKR, INR, USD, EUR, GBP, AUD, AED, SGD, JPY and KWD. Other currencies are refused, because a wrong number of decimals would show a wrong price.

## The features and where to find them

| Area | Screen | What works | Manual cases |
|---|---|---|---|
| Registration, sign-in | `/register`, `/login` | New empty business, unique public address, sessions | ONB-01 to 03, SES-01 to 04 |
| Overview | `/overview` | Today, live recovery, countdown, confirm | REC-01, REC-06 |
| Calendar | `/calendar` | Day, week, one provider, blocked time | CAL-01, CAL-02 |
| Bookings | New appointment, booking drawer | Free times, move, cancel, attended, paid, no-show | BKG-01 to 06 |
| Waitlist | `/waitlist`, `/join/…` | Public form, wishes, pause, leave, rejoin | WAI-01 to 04 |
| Recoveries | `/recoveries` | Every opening, who was asked and why others were not | REC-03 to 12 |
| Offer and receipt | `/offer`, `/receipt` | Customer pages without an account | OFR-01 to 04 |
| Customers | `/customers` | Search, history, edit, archive | CUS-01 |
| Reports | `/reports` | Recovery rate, recovered sales, estimate | REP-01, REP-02 |
| Team, services, settings | `/team`, `/settings` | Hours, split shifts, buffers, prices, offer and hold times | SET-01 to 05, ROL-01 |
| Practice tools | Clock, `/inbox` | Move time, open captured messages, replay | CLK-01, 02, INB-01, 02 |

The complete map, with endpoint, handler, tables and automated tests for each feature, is in `SlotBack-Academy/QA/feature-map.md`.

## What is simulated

- **Messages.** No SMS, WhatsApp or email is sent. The message is stored and shown as *Captured, not sent* in the practice inbox.
- **Time.** A practice business has its own clock, so ten minutes take one click. A normal business uses real time.
- **Payment.** *Paid* is what staff record. SlotBack takes no money.

## What is not supported

Group classes, shared rooms or chairs, vehicle bays, medical records, online payment, calendar synchronisation, several locations for one business, one login for several businesses, and password reset by email. Guide 24 explains which of these a real pilot would need first.

## Practise

Explain the product to a friend in five sentences, using the words *opening*, *offer*, *hold* and *confirm* correctly. Then find the screen where staff can see why a person was skipped.
