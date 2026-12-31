# LinkedIn project presentation

A post, a short demo video, the pictures to use and answers to comments. Nothing here has been published. You decide what and when.

## Before you publish

| Check | Why |
|---|---|
| You did the salon walkthrough without help | Someone will ask you to show it |
| The repository is public and the README works | People click |
| All names are fictional and the page says so | Privacy |
| No tab, notification, email or path is visible | Privacy |
| The post says "local" and "simulated messages" | Honesty |

## The post

> **A customer cancels at 1 pm. The waitlist has five people. Who do you call first?**
>
> I built SlotBack to explore that question. When an appointment is cancelled, it asks the first suitable person on the waitlist, waits for the answer, then asks the next. Staff always confirm.
>
> The interesting part was not the screens. It was the moment when two people accept at once. SlotBack uses row locks and a PostgreSQL exclusion constraint. In a local test, 100 simultaneous attempts gave exactly one hold.
>
> My favourite bug: every time on the screen was right, and every time in the database was 5½ hours off. Writing and reading had the same mistake, so they hid each other.
>
> Stack: TypeScript, NestJS, PostgreSQL, Prisma, Next.js.
> It runs locally with fictional businesses, and messages are simulated.
>
> Code and guides: [your repository link]
>
> How would you handle a customer who accepts five seconds too late?

The same text is in `SlotBack-Academy/Portfolio/linkedin-post.md`.

**Tags:** three to five that fit, for example #typescript #postgresql #nestjs #softwareengineering.

## Short project description

For the *Projects* section of your profile:

> SlotBack is a local portfolio project that fills cancelled appointments from a waitlist. It asks one suitable customer at a time and holds an accepted time until staff confirm. TypeScript, NestJS, PostgreSQL, Next.js. Tested with five fictional businesses; messages are simulated.

## The demo video: 75 seconds

Prepare: practice app running, Palm & Pine replayed, browser at 110%, notifications off, bookmarks hidden.

| Seconds | Show | Say |
|---|---|---|
| 0–8 | Overview at 1:00 pm | "A salon has a full afternoon. At one o'clock, a customer cancels the four o'clock haircut." |
| 8–18 | Cancel & find a replacement | "One click. SlotBack asks the first suitable person on the waitlist, and only that person." |
| 18–30 | Skip 10 min, open *Who was considered* | "Amaya does not answer in ten minutes. Nimal needs ninety minutes, so he is skipped, and the reason is saved. Now Sithu is asked." |
| 30–45 | Customer page, accept | "Sithu accepts on the phone. The time is held for five minutes, not booked yet." |
| 45–55 | Confirm booking | "The salon confirms. Only now it is a booking." |
| 55–65 | Paid, the number changes | "The sale counts after the visit is attended and paid. This is demo data." |
| 65–75 | Race test output | "And if a hundred people tap at once, exactly one gets it. The database makes sure." |

In the text of the screen, use *they* for the fictional people if you do not want to give them a gender. For example: "Nimal needs ninety minutes and is skipped."

**Recording on Windows:** open the Snipping Tool, choose the video button, select the browser area. Record without sound first, then speak. Make several short clips and keep the best. Do not record the private access file.

**Captions:** add them. Many people watch without sound.

## Pictures

| Picture | Caption |
|---|---|
| `SlotBack-Academy/Screenshots/A-offer-amaya.png` | "One cancelled time, one person asked, ten minutes to answer." Use it first |
| `SlotBack-Academy/Screenshots/A-decisions.png` | "Every skipped person has a stored reason." |
| `SlotBack-Academy/Screenshots/A-phone-offer.png` | "The customer needs no account, only a private link with a deadline." |
| `SlotBack-Academy/Diagrams/race.svg` | "Two people accept at once. The second waits, reads again and is refused." Export as PNG first |

![First picture for the post](../Screenshots/A-offer-amaya.png)

Write an alternative text, for example: "SlotBack overview. A 4:00 pm opening is offered to Amaya with ten minutes left."

## Answers to likely comments

| Comment | Answer |
|---|---|
| "Is it live? Can I use it?" | "Not yet. It runs locally. Messages, hosting and backups would come first." |
| "Why not just use Calendly?" | "For bookings, use it. I wanted to learn what happens after a cancellation." |
| "Why not send to everyone and take the fastest?" | "That is a valid product choice. I chose one at a time, because nobody should lose a race they did not know about." |
| "What about row-level security?" | "Not in this version. Scoping and two-column keys are there; RLS is next on my list." |

If you do not know an answer: "I do not know. I will look at it." Then do it.

## A plan for the first week

1. Day 1: publish the repository. Wait for the first CI run and fix it if it is red.
2. Day 2: record the video.
3. Day 3: post in the morning of your readers' time zone. Answer comments the same day.
4. Day 5: write a second, short post about one bug only.

There is no promise about views. The goal is one good conversation.

## Independent exercise

Record a 30-second version for a person who is not technical. You may not say *database*, *API* or *transaction*. Show it to a friend and ask them to explain it back.
