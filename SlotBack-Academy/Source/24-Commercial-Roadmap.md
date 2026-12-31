# Commercial roadmap

What SlotBack can do today on one computer, what a pilot with a real business would need, and in which order. Everything after the first section is future work and is **not built**.

## Where the product is today

| Area | Today, verified locally | Not there |
|---|---|---|
| Recovery | One offer at a time, hold, confirmation, reasons | – |
| Calendar | Working periods, buffers, blocked times | Rooms, chairs, bays, equipment, repeating visits, several services in one visit |
| Messages | Stored and captured | Sending |
| Accounts | Owner and staff, sign-in, sign-out, removal | Password reset, email verification, second factor |
| Isolation | Session scoping, two-column keys | Row-level security |
| Money | Staff record "paid" | Payment, invoices, subscriptions |
| Operation | One computer | Hosting, HTTPS, backups on a schedule, monitoring |

The best use of this version is a demonstration and a conversation. It is not ready for real customer data.

## First question: does anyone need it?

Code is not the largest risk. Before more engineering, talk to five owners of appointment businesses. Show the 75-second demo, then ask about the past, not about the future:

| Ask | Do not ask |
|---|---|
| "How many cancellations did you have last week?" | "Would you use this?" |
| "What did you do with the last one?" | "Is this a good idea?" |
| "Who is on your waitlist? Can I see it?" | "How much would you pay?" |
| "Which calendar do you use today?" | – |

Stop sign: if most have no waitlist, or fill every cancellation by phone in minutes, the problem is too small for them.

## Priorities

**P0** = needed before the first real customer data. **P1** = needed for a paid pilot. **P2** = after the pilot shows that people use it.

| No. | Gap | Evidence | Priority |
|---|---|---|---|
| 1 | Sending messages | `apps/api/src/delivery/channel.ts` has only a simulated channel | P0 |
| 2 | Hosting with HTTPS | The API listens on `localhost` only | P0 |
| 3 | Backups and restore exercises | Only the local lab of guide 19 | P0 |
| 4 | Account recovery | No endpoint for a password reset | P0 |
| 5 | Privacy review, retention, export, deletion | No automatic deletion | P0 |
| 6 | Row-level security | SQL lab 03: 0 of 20 tables | P0 |
| 7 | Monitoring and alerts | Only a health endpoint and a log | P0 |
| 8 | Outside security test | Never done | P1 |
| 9 | Connection to the calendar the business uses | No integration | P1, perhaps P0 for some |
| 10 | Languages | English only | P1 in Sri Lanka |
| 11 | Subscription billing | None | P1 |
| 12 | Finer permissions | Two roles | P2 |
| 13 | Rooms and equipment | A provider is the only resource | P2, but P0 for a garage with fewer bays than technicians |

## Real message delivery

The place in the code is ready: one class with the method `send`. The work around it is larger:

- **Choice of channel.** SMS works on every phone and costs per message. WhatsApp needs approved templates and a business account. Email is cheap, but slow for a 10-minute deadline.
- **Status.** The provider reports later: delivered, failed, unknown number. This needs a public address with a signature check.
- **Doubles.** Pass our message ID to the provider as an idempotency key.
- **Consent.** Which text did the person accept, and when? How does the person stop the messages by replying?
- **Fallback.** If a message fails, do not wait ten minutes. Ask the next person.

## Hosting

One long-running API process, because it has a scheduler and live connections. One managed PostgreSQL in the region of the customers. The web app on a Node host. Two environments: staging and production. Secrets in a secret store, `DEMO_MODE=false`, `COOKIE_SECURE=true`, HTTPS everywhere.

**Release and rollback.** Migrations run as their own step. Prefer changes that only add, so that yesterday's code still works. Practise the rollback once before you need it.

**Monitoring.** Alerts for: health not 200 for two minutes, 5xx above a limit, FAILED deliveries, a deadline handled more than 10 seconds late, and disk space.

**Restore test.** Once a month, restore the last backup into an empty database, run the comparison and write down how long it took.

## Privacy

Names, phone numbers and the kind of service are personal data. For a clinic, even the name of a service can say something about health. Before a pilot, a professional must review: the purpose of the data, consent texts, a contract with the business, where data is stored, how long, how a person gets or deletes the data, and what happens after a leak. In Sri Lanka, the Personal Data Protection Act is relevant; other countries have their own rules. This guide is no legal advice.

## Account recovery and permissions

Password reset with a link that works once, for a short time, and is stored only as a hash. The pattern exists already for offers. Verify the email at registration. Offer a second factor for owners. When a business grows: one role for reception, one for a manager who may see reports, and one user in several branches.

## Billing

Do not build it for the pilot. Send an invoice by hand. Later, use a payment provider with subscriptions. A price could depend on the number of providers or on replacements. A price per *recovered sale* sounds fair, but creates arguments: would the place have been filled anyway? The report already calls this an estimate.

## Languages and countries

Sinhala and Tamil for customer messages would come first in Sri Lanka. All texts must move out of the components. Ten currencies and all time zones already work. Text direction, date styles and longer words need layout tests.

## Limits of scale

| Limit | Why | Next step |
|---|---|---|
| One API process | Rate limits and live rooms are in memory | A shared store, for example Redis |
| The scheduler reads all open offers each second | Simple and correct | Ask only for due rows |
| 12 database connections | Set in `apps/api/src/core/database.ts` | Measure first |
| No load test | Only 100 requests at once for **one** offer | A test with many businesses |

Do not build these before a measurement asks for them.

## A pilot in stages

| Stage | Goal | Enough when |
|---|---|---|
| 0. Conversations | Five owners describe their last cancellation | Three have the problem each week |
| 1. By hand | You run a waitlist for one business with paper and phone | It fills places, and the owner wants to continue |
| 2. Private pilot | P0 finished, one business, few customers | Four weeks without a wrong booking |
| 3. Paid pilot | P1 as needed, three businesses | They pay without being asked twice |

What to measure: cancellations each week, share that was filled, minutes until filled, messages per filled place, and people who leave the waitlist. Agree on these numbers with the business before you start.

## What not to promise

No guaranteed income. No "never a double booking" for a calendar that also lives on paper. No legal conformity. No date for a feature that a customer needs before signing.

## Independent exercise

Choose one of the five practice businesses and a real owner with a similar business in your town. Write three questions about the last month. After the conversation, move at least one line of the priority table up or down and write down why.
