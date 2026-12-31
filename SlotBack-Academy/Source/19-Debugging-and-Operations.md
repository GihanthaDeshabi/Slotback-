# Debugging and operations

Find a problem from the click to the database, keep the local system healthy, and prove that a backup can be restored.

## In plain words

Debugging is not guessing. You cut the problem in half, again and again: *Is it in front of this line or behind it?* The browser, the API and the database each leave traces. Work from the outside to the inside, and change only one thing at a time.

## The troubleshooting tree

![Decision tree for a failed request](../Diagrams/debug-tree.svg)

A 4xx answer is usually **not** a defect. It is a decision of the program with a reason. Read `code` and `message` first.

## Where to look

| Source | Question it answers | Where |
|---|---|---|
| Network panel | Was a request sent? What came back? | F12, **Network** |
| Console | Did a script fail? | F12, **Console** |
| Health | Do API and database live? | `GET /api/health` |
| API terminal | Which unexpected error? | Lines with `Error`, `Scheduler`, `Delivery` |
| Full record | Who did what to this opening? | Recovery page, table `AuditEvent` |
| Who was considered | Why was this person skipped? | Recovery page, table `CandidateDecision` |
| PostgreSQL log | Did the server start? | `.local/postgres.log` |

## Follow one failed booking

A colleague says: "I cannot book 4:00 pm with Anu. The calendar is empty!" It is case SAL-1600, one minute after Sithu accepted.

| Step | What you do | What you see |
|---|---|---|
| 1. Repeat it | New appointment, *Signature haircut*, Anu Silva, today | 4:00 pm is not in the list |
| 2. Network | Look at `GET /availability` | 200, and 16:00 is missing. So the API decided it, not the page |
| 3. If someone sent it anyway | `POST /appointments` | 409 `SLOT_HELD` with a message |
| 4. API terminal | Read the last lines | No error line. A refusal is not an error |
| 5. Screen | Recovery page | *Waiting for you*: the time is held for Sithu |
| 6. Database | SQL lab 01 | A `Reservation` of kind HOLD at 4:00 pm |
| 7. Conclusion | – | No defect. Confirm the hold or wait until it ends |

The code that made this decision is `apps/api/src/booking/diary.service.ts#DiaryService.clash`. If you searched in the calendar component first, you would search for a long time.

## Symptom, diagnosis, fix, verification

### Frontend

| Symptom | Diagnosis | Fix | Verify |
|---|---|---|---|
| Page stays on grey shapes | Network: are requests red? | Start the API | `/api/health` is 200 |
| "No connection right now" | Offline switch in DevTools, or the API is down | Switch off *Offline*, start the API | The action works on the second try |
| The wrong business appears | Two tabs share one cookie | Use a private window or a second profile | Name in the menu |
| Clock controls are missing | The business is not a practice workspace | Sign in to a practice workspace | The practice clock is visible |

### API

| Symptom | Diagnosis | Fix | Verify |
|---|---|---|---|
| "Invalid configuration" at the start | The message lists each setting | `npm run setup` fills missing values | The API prints *API ready* |
| "Port … is in use" | `Get-NetTCPConnection -LocalPort 4000 -State Listen` | Use another port in `.env`, or stop **your own** old window | Start works |
| 403 `BAD_CSRF_TOKEN` | An old session in this tab | Reload the page | The change works |
| 429 | More than 10 sign-ins in a minute | Wait a minute | Sign-in works |
| 500 | Read the stack in the terminal; the first line from `apps/api/src` matters | Write a failing test, then fix | The test passes |

### Database

| Symptom | Diagnosis | Fix | Verify |
|---|---|---|---|
| Health is 503 | `npm run db:status` | `npm run db:start` | 200 without an API restart |
| "PostgreSQL did not start" | Last lines of `.local/postgres.log` | Often a used port: free `DB_PORT` in `.env` and in both addresses | `npm run db:status` |
| "column … does not exist" | New code, old tables | `npm run setup` applies migrations | The page loads |
| Times differ by some hours | Compare the raw row with the page, both in UTC | Guide 11, section on time | SQL lab 04 |

### Live updates

| Symptom | Diagnosis | Fix | Verify |
|---|---|---|---|
| "Reconnecting" does not go away | Network, **WS**: is the connection refused? | Sign in again; the session may be over | Messages tab shows `ready` |
| Screens are some seconds late | The page asks every 8 seconds without a connection | As above | A change appears at once |

### Background jobs

| Symptom | Diagnosis | Fix | Verify |
|---|---|---|---|
| An offer does not end | Practice clock paused? | Choose **Skip 10 min** | The next person is asked |
| Offers wait | Opening is WAITING with `resumeAt` | Quiet hours. Nothing to fix | It starts at that time |
| A message stays PENDING | `attempts` and `lastError` in `Delivery` | Depends on `lastError` | CAPTURED |
| "Scheduler" errors every second | The database is down | `npm run db:start` | The lines stop |

## Ports and safe stopping

| Port | Program | Start |
|---|---|---|
| 3000, 4000 | App and API | `npm run dev` |
| 3200, 4200 | Practice app and API | `npm run practice` |
| 3100–3101, 4100–4101 | Browser tests | `npm run test:e2e` |
| First free of 5432, 5442, 5443 … | PostgreSQL of this project | `npm run db:start` |

Stop the app with Ctrl+C in its own window, then `npm run db:stop`. Do **not** stop `postgresql-x64-…` in the Windows services, and do not end all `node` processes. They may belong to other projects.

## Backup and restore

A backup that was never restored is only a hope. The lab makes a backup of the **fictional** practice database, restores it into a second database and compares a checksum of each table:

```powershell
node SlotBack-Academy/Tools/backup-lab.mjs
```

| Step | Program | Touches |
|---|---|---|
| Dump | `pg_dump -Fc` | Reads `slotback_practice` |
| Restore | `pg_restore --single-transaction` | Writes only `slotback_restore_check` |
| Compare | Row count and checksum for each table | Reads both |

`--single-transaction` means that a half restore cannot remain. The file is in `.local/backups`, which Git ignores. This was run on 31 December 2026: 21 tables, all identical.

**For a real system you also need:** backups on another machine, encryption, a plan for how long they are kept, continuous archiving if losing one day is too much, and a restore exercise with a date in the calendar. None of this exists here.

## Operating signs that are missing

There are no metrics, dashboards or alerts. The first four that I would add: the rate of 5xx answers, the delay between a deadline and its settlement, FAILED deliveries, and the time of the accept request.

## Practical lab

1. Start the practice app. Open `http://localhost:4200/api/health`.
2. In a second terminal, run `npm run db:stop`. Reload the health page, then the overview.
3. Run `npm run db:start` and reload after some seconds.
4. Stop using the app for a moment and run the backup lab.

**Expected observations.** 200, then 503. The API process keeps running and its terminal shows errors. After the start it answers 200 again without a restart. The backup lab ends with *Restore proven*.

**Common mistakes.** Changing two things at once and not knowing which one helped. Using the app while the backup lab compares: a row may change in between, and the tables differ. Sending `.env` to someone who helps: it contains secrets. Send `.env.example`.

## Check yourself

1. A request answers 409. Is this a defect?
2. Why does the lab restore into another database?
3. The API terminal shows `Scheduler` errors every second. Where do you look first?

**Answers.** (1) Usually not. It says that the state does not allow the action now. (2) A failed restore must never damage the only good data, and only two databases can be compared. (3) The health page and `npm run db:status`: most often the database is not reachable.
