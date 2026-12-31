# Automated testing and CI

What each test suite proves, how to read a failure, how to write a test, and what the pipeline does. Automated results are kept apart from your own manual results.

## In plain words

A test is a small program that uses the app and complains if something is different from the promise. Cheap tests check single rules. Expensive ones click through the whole app. You need both: many cheap ones to find *where* it is broken, some expensive ones to know *that* it works for a person.

## The four suites

| Suite | Command | Uses | Finds |
|---|---|---|---|
| Unit | `npm run test:unit` | Pure functions | Wrong rules, limits, sums |
| Integration | `npm run test:integration` | Real API and real PostgreSQL | Wrong rows, permissions, status codes, time rules |
| Race | `npm run test:race` | Real HTTP requests at the same time | Double bookings, missing locks |
| Browser | `npm run test:e2e` | Built app and Chromium | Broken journeys, layout, accessibility |

`npm run check` runs types, lint and unit tests together. The browser suite needs `npm run build` first.

Last full run, 31 December 2026, on the development computer:

| Suite | Tests | Result |
|---|---|---|
| Unit | 55 | All passed |
| Integration | 74 | All passed |
| Race | 6 | All passed |
| Browser | 27 | All passed |

The unit number is higher than the number of `it(` lines, because some tests run once for each row of a table.

The full output summary, with dates and conditions, is in `SlotBack-Academy/QA/automation-results.md`. What is tested and what is not is in `SlotBack-Academy/QA/coverage.md`.

## Why a real database

A fake database would accept overlapping bookings. The rule *is* in PostgreSQL. So integration tests start the real application with the same setup as the server, and use databases whose name contains `test`:

`apps/api/test/harness.ts` refuses to empty anything else. Each worker has its own database, so two files can run side by side.

## Tests and time

Tests that wait ten real minutes are useless. In the integration tests the business clock stands still and is moved by the test. The scheduler is off, so a deadline is settled when the test says so. In the browser tests the scheduler is on, because there the whole app is under test.

The browser suite runs in two separate copies of the app, each with its own database and ports. Specs that share a clock run one after the other.

## Reading one test

```ts apps/api/test/race/race.spec.ts
const answers = await storm('100 accepts, different attempts', Array.from({ length: 100 }, (_, i) => accept(token, `attempt-${i}`)));
expect(answers.filter((a) => a.status === 200)).toHaveLength(1);
expect(answers.filter((a) => a.status === 409 && a.body.code === 'OFFER_USED')).toHaveLength(99);
expect(await rows(openingId)).toEqual({ holds: 1, reservations: 1, replacements: 0, accepted: 1, confirmed: 0, heldMessages: 1, confirmedMessages: 0 });
```

Three good habits are visible. It checks **every** answer, so a crash cannot hide as a loser. It checks the **rows**, not only the answers. It names the expected code, so a 409 for another reason fails.

## A test must be able to fail

A test that always passes proves nothing. For each defect in this project, the test was run against the old code first:

| Defect | Test | On the old code |
|---|---|---|
| Stored instants shifted by the server's time zone | *stores real instants, whatever time zone the server prefers* | Failed: 5 hours 30 minutes apart |
| Block and booking both possible | *a blocked time and a booking never both win* | The lock was missing; found by review |

## Finding the reason of a failure

1. Read the **first** failure, not the last. Later ones are often results of it.
2. Compare *Expected* and *Received*. Which one is right? Sometimes the test is wrong.
3. Run only this test: `npm run test:integration -- -t "part of the name"`.
4. For browser tests, look at the picture and the trace in `.local/test-results`.
5. Does it fail each time? If not, look for shared data, real time or a missing wait.

## The pipeline

CI means *continuous integration*: a server runs the checks for each change. The file is `.github/workflows/ci.yml`.

| Job | Steps |
|---|---|
| Lint, types, unit tests | Install with `npm ci`, run `npm run check` |
| Integration, race, e2e (side by side) | Start a throwaway PostgreSQL 17, install, `npm run setup`, run the suite. e2e also builds and installs Chromium |

`permissions: contents: read` gives the job no right to change the repository. The password in the file is for a database that lives for some minutes. `concurrency` stops an old run when a new commit arrives.

**State:** the file was read and its commands work locally. It has **never run on GitHub**, because the project has not been pushed. Say this if someone asks.

## Coverage by feature

| Feature | Unit | Integration | Race | Browser | Manual cases |
|---|---|---|---|---|---|
| Sign-in, roles, sessions | – | Yes | – | Yes | SES, ROL |
| Business setup | Yes | Yes | – | Yes | ONB, SET |
| Booking, moving, buffers | – | Yes | Yes | Yes | BKG |
| Waitlist | – | Yes | – | Yes | WAI |
| Matching and recovery | Yes | Yes | Yes | Yes | REC, OFR |
| Messages and retries | – | Yes | – | Practice inbox | INB |
| Reports | Yes | Yes | Yes | Yes | BUS |
| Live updates | – | Yes | – | Partly | LIV |
| Separation of businesses | – | Yes | – | Yes | ISO |

The table counts tests that exist for a feature. It is not a percentage of lines. No line coverage was measured.

## What the tests do not show

- No load test, no long-running test.
- Only Chromium. No Firefox, no Safari, no real phone.
- No screen reader.
- No real message provider.
- PostgreSQL 17 in CI is planned, not yet proven.

## Your own tests are separate

You fill in `SlotBack-Academy/QA/manual-test-template.csv` with guide 08. Automation cannot fill it for you. Your own copy is `SlotBack-Academy/Private/manual-test-results.csv`. The tools create it once and never write over it. Git ignores it.

## Practical lab

1. Run `npm run test:unit`.
2. Open `apps/api/test/unit/matching.spec.ts` and write one new test: a person whose wish ends exactly when the visit ends is eligible.
3. Run it. Then change `>` to `>=` in rule 8 of `apps/api/src/recovery/matching.ts`, and run again. Undo the change.
4. If your computer has time, run `npm run test:integration`.

**Expected observations.** Your test passes, fails with the changed rule, and passes again. You have shown that it can fail.

**Common mistakes.** Starting the browser tests while the practice app is building. Running all suites at once on a small computer and calling the slow result a defect. Changing the expected value until the test is green, without knowing why.

## Check yourself

1. Which suite would find a missing `await` in the accept code?
2. Why do integration tests switch the scheduler off?
3. "All tests pass" – what may you say, and what not?

**Answers.** (1) Integration and race tests, if the missing result changes an answer or a row. TypeScript finds it only when the value is used. The lint rule *no-floating-promises* would find it fastest; this project has not switched it on, which is a good first improvement. (2) A test decides itself when a deadline is settled, so the result does not depend on luck. (3) The tested promises hold under these conditions. Not: the software has no defects.
