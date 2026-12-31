# LinkedIn post

Not published. Replace the link before you use it.

---

A customer cancels at 1 pm. The waitlist has five people. Who do you call first?

I built SlotBack to explore that question. When an appointment is cancelled, it asks the first suitable person on the waitlist, waits for the answer, then asks the next. Staff always confirm.

The interesting part was not the screens. It was the moment when two people accept at once. SlotBack uses row locks and a PostgreSQL exclusion constraint. In a local test, 100 simultaneous attempts gave exactly one hold.

My favourite bug: every time on the screen was right, and every time in the database was 5½ hours off. Writing and reading had the same mistake, so they hid each other.

Stack: TypeScript, NestJS, PostgreSQL, Prisma, Next.js.
It runs locally with fictional businesses, and messages are simulated.

Code and guides: [your repository link]

How would you handle a customer who accepts five seconds too late?

#typescript #postgresql #nestjs #softwareengineering
