# Interview and study guide

A 30-second introduction, a two-minute overview, a five-minute demo and 26 questions with model answers, evidence and follow-ups.

## How to use this guide

Read the question, close the page and answer aloud. Then compare. Do not learn sentences by heart; learn the **reason**. A good answer has four parts: what the problem was, what you chose, what it costs, and how you know that it works.

## The 30-second introduction

> "SlotBack is a personal project for businesses that work with appointments. When a customer cancels, it asks one person on the waitlist at a time, holds the time when someone accepts, and lets the staff confirm. The interesting part is correctness: a hundred people can accept at once, and exactly one gets the time. It is TypeScript with NestJS, PostgreSQL and Next.js, and it runs locally with fictional data."

## The two-minute overview

1. **Problem (20 s).** Cancelled times stay empty, because phoning a waitlist is slow and nobody remembers who said yes first.
2. **Flow (30 s).** Cancel, one offer, deadline, next person, hold, confirmation, attended and paid.
3. **Structure (30 s).** A browser app, one API, one PostgreSQL. Rules only in the API. The database has the last word against double bookings.
4. **The hard part (30 s).** Lock the opening, read again, write everything in one transaction, repeat safely with a key.
5. **Honest end (10 s).** Local, simulated messages, no row-level security yet.

## The five-minute demo

| Minute | Show | Point to make |
|---|---|---|
| 0–1 | Overview, cancel the 4:00 pm haircut, Network panel open | One request, then only refreshes |
| 1–2 | **Skip 10 min**, *Who was considered* | Stored reasons, no hidden score |
| 2–3 | Private window, accept, refresh | A hold is not a booking |
| 3–4 | Confirm, visit end, paid | 7,500 becomes 10,500 only now |
| 4–5 | Race test result and `offerNext` or `accept` in the editor | Lock, read again, constraint |

Practise with the practice app already started and Palm & Pine replayed. Plan B if something fails: the pictures in `SlotBack-Academy/Screenshots`.

## Product

**1. Tell me about the project in one minute.**
SlotBack helps appointment businesses fill cancelled times. It asks one suitable person on the waitlist at a time, with a deadline. An accepted time is held until staff confirm. The hard part is correctness: two people must never get the same time. It is a NestJS API with PostgreSQL and a Next.js app. It runs locally with fictional data.
*Follow-up:* What would you build next? – A real message provider and row-level security.

**2. Why one person at a time and not everyone at once?**
Asking everyone fills the time faster, but most people who answer are disappointed. One at a time is fair and easy to explain. The cost is waiting. The offer time can be set for each business.

**3. Is it only for salons?**
No. The rules know providers, services, durations, buffers and working periods. The business type changes only words and icons. I tested a salon, physiotherapy, tutoring, vehicle service and dental scheduling as fictional workspaces. It has no rooms, equipment or patient records.

**4. What does "recovered sales" mean?**
Money from replacements that attended and paid. A confirmed booking alone does not count. It is also not profit: some times would have been filled anyway.

## Architecture

**5. Why a modular monolith?**
A cancellation changes a booking, an opening, an offer and a message together. In one database this is one transaction. With services I would need messages and repair steps. I would separate message delivery first, because it already works from a stored queue.

**6. What happens when I click "Cancel & find a replacement"?**
The browser sends a POST with the session cookie and a CSRF token. The guard checks both. The service locks the visit, marks it cancelled, removes its reservation, creates the opening and finds the first suitable person. It stores the offer and the message in the same transaction. After the commit, open screens get the event "changed" and fetch again.
*Evidence:* the trace in guide 09.

**7. Why Prisma and also raw SQL?**
Prisma is typed and good for normal queries. Row locks, `SKIP LOCKED` and exclusion constraints need SQL. I use raw SQL only there, always with parameters.

## Concurrency

**8. Two customers accept the same offer. What happens?**
Both transactions want the lock on the opening. One gets it and writes the hold. The other waits, reads again and sees ACCEPTED. It gets 409. In a local test with 100 simultaneous attempts, one got 200 and 99 got 409, with one hold row.

**9. Why do you need a constraint if you have locks?**
A lock protects only code that uses it. The constraint protects the table from any code, also code written next year. The lock gives a good message, the constraint gives the guarantee.

**10. What is an exclusion constraint?**
A unique constraint compares for equality. An exclusion constraint can use other operators, here "ranges overlap". It refuses a second reservation for the same provider with an overlapping time.

**11. How do you avoid deadlocks?**
All code locks in one order: opening, offer or hold, reservation. If PostgreSQL still reports a deadlock, the transaction runs again, at most four times. That is safe because nothing outside the database happens inside it.

**12. What is idempotency? Give an example.**
A repeat has the same effect as one call. The phone sends a key with "accept". If the answer is lost and the customer taps again, the same key returns the same receipt. Another key gets 409.

## Time and background work

**13. How do offers expire if the server restarts?**
The deadline is a column in the database, not a timer in memory. Every second, and at the start, the API looks for passed deadlines. Also, accepting checks the time itself, so a late scheduler cannot make an old offer valid.

**14. Tell me about a difficult bug.**
A SQL check showed a 9:30 visit stored as 4:00, but the app showed 9:30. The database adapter wrote and read times without an offset, and the server used Asia/Colombo. Both directions had the same error. I set the connection to UTC, wrote a migration for old rows and a test that fails on the old code. The lesson: check stored data with a second tool.
*Follow-up:* How did you test the migration? – I compared 24 API answers before and after on a practice copy; they were identical.

**15. What is the transactional outbox?**
The message is saved in the same transaction as the change. A worker hands it over later and retries. So there is never an offer without a message, or a message for an offer that was rolled back. It is at-least-once, so a provider should recognise our message ID.

**16. Why do your live events contain no data?**
Clients fetch through the API, where permissions are checked. A missed event cannot leave wrong facts, because the next fetch gets the full state. The cost is one more request.

## Security

**17. How do you separate the businesses?**
The business ID comes from the session row, never from the request. Every query filters by it. Two-column foreign keys stop links between businesses. There is no row-level security yet, so a forgotten filter would be a leak. Tests try foreign IDs and expect 404.

**18. Why not only a JWT?**
A signed token cannot be taken back before it ends. I keep a session row, so signing out works at once. It costs one query for each request.

**19. How are the customer links protected?**
The token is a 256-bit HMAC. The database stores only its hash. The token is in the part of the address after `#`, which browsers do not send, and then in a header. It ends with the deadline. If someone forwards the link, the other person can use it. That is a known limit.

**20. How do you stop CSRF?**
The cookie is SameSite=Lax, the server checks the Origin header, and each change needs a token that another site cannot read.

## Testing and operations

**21. How did you test it?**
55 unit tests for rules, 74 integration tests with real PostgreSQL, 6 race tests with simultaneous HTTP requests, and 27 browser tests with accessibility checks. They passed locally. I also have a manual workbook with my own results.
*Say the last sentence only if you filled it in.*

**22. Why not mock the database?**
Important rules are inside the database. A mock would accept an overlapping booking and the test would be green for the wrong reason.

**23. Do you have CI/CD?**
There is a GitHub Actions workflow that runs checks and three test suites against a throwaway PostgreSQL. [Before the first push: it has not run remotely yet.] There is no deployment, so no CD.

**24. How would you deploy it?**
A managed PostgreSQL with backups, one long-running API process because of the scheduler and WebSockets, the web app on a Node host, HTTPS, secrets in a secret store, practice mode off. Migrations run as their own step. I have not done this for the project.

**25. What breaks first with 1,000 businesses?**
The scheduler reads all open offers each second; it should ask only for due rows. The rate limiter and Socket.IO rooms live in one process. And I have no load test, so I would measure before I change anything.

**26. What would you do differently?**
Check the stored data with SQL from the first day, not only through the app. Add row-level security early, because it is harder later. And put monitoring before new features.

## Design trade-offs in one table

| Choice | Gain | Price |
|---|---|---|
| One application | One transaction | Parts cannot grow separately |
| One person at a time | Fair, easy to explain | Slower than asking everyone |
| Staff confirm each hold | The real diary wins | One more click; a hold can run out |
| Deadlines in the database | Survive a restart | A query every second |
| Events without data | Permissions in one place | More requests |
| Lock on the provider | Blocks and bookings cannot clash | Bookings for one provider wait for each other |

## Questions that test honesty

| Question | Bad answer | Good answer |
|---|---|---|
| How many users? | "Five businesses" | "None. Five fictional workspaces for testing" |
| Is it production-ready? | "Yes" | "No. Provider, hosting, backups, monitoring, RLS and a privacy review are missing" |

## Tell a story: STAR

**Situation:** a time looked right in the app and wrong in the database. **Task:** find out which one is true, without breaking existing data. **Action:** compared the raw row, the driver and the server setting; wrote a failing test; then the fix and the migration. **Result:** the test passes, old data is correct, and the screens did not change.

## Teach-back exercises

1. Explain a *race condition* to someone with one chair and two people. No computer words.
2. Draw the sequence of an acceptance from memory. Compare with guide 09.
3. Explain why the message is stored first, with the example of a letter and a post box.
4. Let a friend play a sceptical customer: "Your program gave my time to somebody else!" Use the full record to answer.

## Independent exercise

Choose five questions, one from each area. Record your answers, at most 90 seconds each. Listen once. Count how often you say what you *know* and how often you say what you *measured*. Improve one answer.
