# REST API and Swagger

All 60 endpoints with roles, input, answers, refusals and side effects. Learn to read them, call them, and debug them.

## In plain words

An API is a list of questions and orders that one program accepts from another. Each has an address and a verb. `GET /api/appointments/…` asks. `POST /api/appointments` orders something new. The answer has a number: 2xx means done, 4xx means *you* must change something, 5xx means the server failed.

## Rules that hold for every endpoint

| Rule | Detail |
|---|---|
| Address | `http://localhost:4000/api` for the app, `http://localhost:4200/api` for practice |
| Sign-in | A session cookie. `HttpOnly`, so scripts cannot read it |
| Changes | `POST`, `PATCH` and `DELETE` need the header `x-csrf-token`. Its value comes from `GET /auth/me` |
| `GET` | Never changes anything |
| Business | Never in the request. It comes from the session |
| Unknown fields | 400 |
| Another business's ID | 404, the same answer as for an ID that does not exist |
| Money | Whole minor units: `300000` is LKR 3,000 |
| Time | ISO 8601 with an offset: `2026-12-30T16:00:00+05:30` |
| Errors | `{ "code", "message", "fields" }` |

## Status codes

| Code | Meaning here | Examples of `code` |
|---|---|---|
| 200, 201 | Done; 201 for most new records | – |
| 400 | The input is not valid | `VALIDATION_ERROR` with `fields` |
| 401 | No live session | `UNAUTHENTICATED`, `BAD_CREDENTIALS` |
| 403 | Known caller, not allowed | `OWNER_ONLY`, `BAD_CSRF_TOKEN`, `BAD_ORIGIN`, `DEMO_ONLY` |
| 404 | Not there, or not yours | `NOT_FOUND` |
| 409 | The state does not allow it now | `SLOT_TAKEN`, `SLOT_HELD`, `STALE`, `NOT_STARTED`, `NO_HOLD`, `OFFER_USED` |
| 410 | It existed, but it is over | `OFFER_EXPIRED`, `OFFER_WITHDRAWN`, `HOLD_EXPIRED` |
| 429 | Too many attempts | `RATE_LIMITED` |
| 500 | A defect. Nothing was changed | `INTERNAL` |

**Why 409 and not 400?** With 400 the same request will always be wrong. With 409 the request was fine, but someone else was faster. The user can look again and choose another time.

## Three real calls of case SAL-1600

Cancel the visit:

```json
POST /api/appointments/visit-original-1/cancel
{ "findReplacement": true }

200
{ "openingId": "opening", "repeated": false, "notice": null }
```

The same call again returns `"repeated": true` and the **same** opening. No second search starts.

A refused outcome before the visit starts:

```json
POST /api/appointments/visit-original-1/outcome
{ "outcome": "ATTENDED", "paid": true }

409
{ "code": "NOT_STARTED", "message": "…" }
```

A customer accepts. There is no body. The private token travels in a header:

```json
POST /api/public/offer/accept
x-offer-token: <from the link>
idempotency-key: <one value per tap>

200
{ "receipt": "<token of the read-only result page>" }
```

<div class="wide">

## Endpoint catalogue

**Role:** *Any* = owner or staff, *Owner* = owner only, *Link* = private customer link, *Open* = nobody needs to be signed in. All signed-in calls can also answer 401, and all changes 403 for a wrong CSRF token. A row says "event" when other screens are told to refresh.

| Endpoint | Role | Input | Answer | Refusals | Side effects |
|---|---|---|---|---|---|
| `POST /auth/register` | Open, 10 a minute | `studioName`, `type?`, `city`, `name`, `email`, `password` ≥ 10, `timezone?`, `currency?` | 201, cookie | 400, 409 email in use, 429 | Business, user, membership, session |
| `POST /auth/login` | Open, 10 a minute | `email`, `password` | 200, cookie | 401 BAD_CREDENTIALS, 429 | Session |
| `POST /auth/logout` | Any | – | 200 | – | Session ended, its live sockets closed |
| `GET /auth/me` | Any | – | User, role, business, CSRF token | – | None |
| `PATCH /auth/me` | Any | `name?`, `currentPassword?`, `newPassword?` | 200 | 400 | A new password ends the other sessions |
| `GET /auth/members` | Owner | – | Accounts | 403 | None |
| `POST /auth/members` | Owner | `name`, `email`, `password`, `role` | 201 | 400, 403, 409 | User, membership |
| `DELETE /auth/members/{id}` | Owner | – | 200 | 403, 404, 409 CANNOT_REMOVE_SELF | Access removed, sessions ended |
| `GET /studio` | Any | – | Business settings | – | None |
| `PATCH /studio` | Owner | Name, type, city, offer, hold, notice, quiet hours | 200 | 400 also for currency or zone after bookings | Settings, event |
| `GET /staff` | Any | – | Providers with hours and services | – | None |
| `POST /staff`, `PATCH /staff/{id}` | Owner | `name`, `color`, `serviceIds`, `hours[]` | All providers | 400 hours, 404 | Provider, hours, event |
| `DELETE /staff/{id}` | Owner | – | All providers | 404, 409 IN_USE | Archived, not deleted; event |
| `GET /services` | Any | – | Services | – | None |
| `POST /services`, `PATCH /services/{id}` | Owner | `name`, `durationMin`, `bufferMin`, `priceMinor`, `color` | All services | 400, 404 | Service, event. Old bookings keep their price |
| `DELETE /services/{id}` | Owner | – | All services | 404, 409 IN_USE | Archived, event |
| `GET /customers` | Any | `q?`, `page`, `pageSize` ≤ 100 | A page of customers | 400 | None |
| `GET /customers/{id}` | Any | – | Customer with visits and waits | 404 | None |
| `POST /customers`, `PATCH /customers/{id}` | Any | `name`, `phone?`, `email?`, `notes?` | Customer | 400, 404 | Customer, event |
| `DELETE /customers/{id}` | Any | – | 200 | 404, 409 IN_USE | Archived, event |
| `GET /calendar` | Any | `from`, `to`, `staffId?` | Visits, blocks, holds | 400 | None |
| `GET /availability` | Any | `staffId`, `serviceId`, `date`, `ignoreAppointmentId?` | Free start times | 400, 404 | None |
| `POST /availability/blocks` | Any | `staffId`, `startsAt`, `minutes`, `label` | 201 | 400, 404, 409 | Busy time, event |
| `DELETE /availability/blocks/{id}` | Any | – | 200 | 404 | Busy time removed, event |

</div>

<div class="wide">

| Endpoint | Role | Input | Answer | Refusals | Side effects |
|---|---|---|---|---|---|
| `POST /appointments` | Any | `staffId`, `serviceId`, `customerId`, `startsAt`, `notes?`, `withdrawOffer?`; header `idempotency-key?` | 201 visit | 400, 404, 409 SLOT_TAKEN, SLOT_HELD, CUSTOMER_BUSY, OUTSIDE_HOURS | Visit, reservation, audit, event |
| `GET /appointments/{id}` | Any | – | Visit | 404 | None |
| `PATCH /appointments/{id}` | Any | `version` and the changes | Visit, version + 1 | 404, 409 STALE, NOT_EDITABLE, SLOT_TAKEN | Visit, reservation, audit, event |
| `POST /appointments/{id}/cancel` | Any | `findReplacement`, `reason?` | `openingId`, `repeated`, `notice` | 404, 409 | Visit CANCELLED, reservation removed, opening, offer, message, audit, event |
| `POST /appointments/{id}/outcome` | Any | `outcome` ATTENDED or NO_SHOW, `paid?` | Visit | 404, 409 NOT_STARTED, OUTCOME_RECORDED | COMPLETED or NO_SHOW, `paidMinor`, audit, event |
| `GET /waitlist` | Any | `status?`, `serviceId?`, `staffId?`, page | A page of entries | 400 | None |
| `POST /waitlist` | Any | `customerId`, wishes, `durationMin?`, `consent: true` | 201 entry | 400, 409 ALREADY_WAITING | Entry, event |
| `PATCH /waitlist/{id}` | Any | Wishes | Entry | 400, 404, 409 | Entry, event |
| `POST /waitlist/{id}/status` | Any | `action` PAUSE, RESUME, LEAVE, REJOIN; `consent` for REJOIN | Entry | 400, 404, 409 | An open offer is withdrawn on PAUSE or LEAVE |
| `GET /recoveries` | Any | `view`, `page`, `pageSize` | A page of openings | 400 | None |
| `GET /recoveries/{id}` | Any | – | Opening, decisions, record | 404 | None |
| `POST /recoveries/{id}/confirm` | Any | – | `appointmentId` | 404, 409 NO_HOLD, SLOT_TAKEN, 410 HOLD_EXPIRED | Hold becomes a visit; message, audit, event |
| `POST /recoveries/{id}/conflict` | Any | `reason?` | Opening | 404, 409 NOT_LIVE | Offer or hold ended, busy time added, message |
| `POST /recoveries/{id}/search` | Any | – | Opening | 404, 409 NOT_EXHAUSTED | Looks at new entries; nobody is asked twice |
| `POST /recoveries/{id}/close` | Any | – | Opening | 404, 409 | Offer or hold ended; opening CLOSED |
| `GET /overview` | Any | `date?` | Day, live recovery, metrics; sales empty for staff | 400 | None |
| `GET /reports` | Owner | Date range and assumptions | Report | 400, 403 | None |
| `GET /public/studios/{slug}` | Open | – | Name, city, services, providers | 404 | None |
| `POST /public/studios/{slug}/waitlist` | Open, 10 a minute | `name`, contact, wishes, `consent: true` | 201 | 400, 404, 409, 429 | Customer and entry, event |
| `GET /public/offer` | Link | Header `x-offer-token` | Business, service, time, state | 404 | None: opening a link never accepts |
| `POST /public/offer/accept` | Link | Token and `idempotency-key` | `receipt` | 404, 409 OFFER_USED, 410 | Hold, reservation, message, event |
| `POST /public/offer/decline` | Link | Token | 200 | 404, 409, 410 | Offer DECLINED, next person asked |
| `POST /public/offer/opt-out` | Link | Token | 200 | 404, 409, 410 | Leaves every waitlist here; next person asked |
| `GET /public/receipt` | Link | Header `x-receipt-token` | State of the held time | 404 | None |
| `GET /demo/clock` | Any, practice | – | Time and mode | 403 DEMO_ONLY | None |
| `POST /demo/clock` | Any, practice | `action`, `minutes?` 1–1440 | New time | 400, 403 | Clock moves, passed deadlines are settled |
| `GET /demo/inbox` | Any, practice | – | Captured messages, no links | 403 | None |
| `POST /demo/inbox/{id}/link` | Any, practice | – | The private link of one message | 403, 404, 409 NO_LINK | None |
| `POST /demo/clash` | Any, practice | `recoveryId` | 200 | 403, 404, 409 | A busy time over a held one, for training |
| `POST /demo/reset` | Owner, practice | `confirm: "RESET"` | 200 | 400, 403 | This workspace is replayed |
| `GET /health` | Open | – | API and database state | 503 | None |
| `GET /health/options` | Open | – | Business types, currencies | – | None |
| `GET /health/practice` | Open, practice mode | – | Names and emails of fictional practice accounts, no passwords | Empty list if practice mode is off | None |

</div>

The list of addresses was read from the running API. The columns for roles, refusals and side effects come from reading the source. Integration tests and the manual workbook exercise the main ones, not every combination.

## Swagger, step by step

Swagger UI is a page made from the code. It lists every endpoint and can call it.

![Swagger UI of the practice API](../Screenshots/swagger.png)

1. Start the practice app and sign in at `http://localhost:3200`.
2. Open `http://localhost:4200/api/docs` in the same browser. The browser sends the same cookie.
3. Open `GET /api/auth/me`, choose **Try it out**, then **Execute**. Copy `csrfToken` from the answer. It has no quotation marks when you paste it.
4. Choose **Authorize** at the top. Paste the value for the CSRF header. Close the window.
5. Open `GET /api/overview` and execute it. Copy the `id` of the 4:00 pm visit.
6. Open `POST /api/appointments/{id}/cancel`. Paste the ID. Body: `{ "findReplacement": true }`. Execute.
7. Execute it a second time and compare `repeated`.

**Troubleshooting**

| You see | Cause | Do this |
|---|---|---|
| 401 on every call | Not signed in, or signed in at another port | Sign in on 3200 for the API on 4200 |
| 403 `BAD_CSRF_TOKEN` | The value is missing or belongs to an older session | Repeat steps 3 and 4 |
| 400 `VALIDATION_ERROR` | A wrong field | Read `fields` in the answer |
| 403 `BAD_ORIGIN` | Practice mode is off. Then only the web app may change data | Use the practice app |
| 404 for a real ID | The ID belongs to another business | Check who is signed in with `GET /auth/me` |
| 429 | More than 10 sign-ins in a minute | Wait one minute |
| "Failed to fetch" | The API is not running | Open `/api/health` |

## Safe PowerShell examples

These are two lines you can type. Reading needs no secret:

```powershell
Invoke-RestMethod http://localhost:4200/api/health
try { Invoke-RestMethod http://localhost:4200/api/overview } catch { $_.Exception.Response.StatusCode }
```

The second prints `Unauthorized`. For signed-in calls, use the script. It asks for the practice password and does not show it, keeps the cookie in memory, and never prints a link:

```powershell
powershell -ExecutionPolicy Bypass -File SlotBack-Academy\Labs\api-lab.ps1
```

## Practical lab

1. Run the script above against a running practice app.
2. Before each step, write down the status you expect.
3. Open the script and find where the CSRF token is stored.

**Expected observations.** In this order: 401 `UNAUTHENTICATED`, 200 for the sign-in, 403 `BAD_CSRF_TOKEN`, 200 for the replay, 750000 minor units, 409 `NOT_STARTED`, 200 with `repeated` False then True, an offer for Amaya, then after ten minutes Nimal with DURATION and an offer for Sithu, 409 `NO_HOLD`, and 401 after signing out.

**Common mistakes.** Using `127.0.0.1` in one place and `localhost` in the other: the browser treats them as two sites and sends no cookie. Sending `3000.00` as a price. Reading a 409 as a crash: it is a decision.

## Check yourself

1. Why is a foreign ID answered with 404 and not with 403?
2. Which header makes a repeated `POST /appointments` safe?
3. Opening an offer link is a `GET`. Why must it not accept the offer?

**Answers.** (1) 403 would confirm that the record exists. (2) `idempotency-key`. (3) Mail programs and chat apps open links to make previews. A preview must not book a time.
