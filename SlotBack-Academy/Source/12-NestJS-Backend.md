# NestJS backend

How the API starts, how a request travels through it, and how to follow one real request with breakpoints.

## In plain words

A request is like a visitor in an office building. The guard at the door checks the pass. The reception desk checks the form. The right clerk does the work. If something goes wrong, one person writes the polite refusal. In NestJS these are the *guard*, the *pipe*, the *service* and the *exception filter*.

## Start-up

`apps/api/src/main.ts#main` does four things: create the application, apply shared settings, build the Swagger page, and listen on `localhost` only.

```ts apps/api/src/app.setup.ts
app.useGlobalPipes(new ValidationPipe({
whitelist: true, forbidNonWhitelisted: true, transform: true,
```

`configureApp` is used by the server **and** by the integration tests. So the tests check the same security headers, validation and cookies that the real app has. A different setup in tests would prove little.

## Configuration

`apps/api/src/core/config.ts#AppConfig` reads all environment variables once. It lists every problem at start-up. Two switches, `RATE_LIMIT_OFF` and `SCHEDULER_OFF`, exist for tests. The app refuses to start if they are set outside `NODE_ENV=test`.

## Modules

| Module | Contents |
|---|---|
| `apps/api/src/recovery/operations.module.ts#OperationsModule` | Bookings, customers, waitlist, recovery, delivery, public pages |
| `apps/api/src/auth/auth.module.ts#AuthModule` | Sign-in, sessions, accounts |
| `apps/api/src/reports/reports.module.ts#ReportsModule` | Overview and reports |
| `apps/api/src/demo/demo.module.ts#DemoModule` | Practice clock, inbox, replay |
| `apps/api/src/realtime/realtime.module.ts#RealtimeModule` | Socket.IO |

## Dependency injection

A class says in its constructor what it needs. NestJS creates it and passes it in.

```ts apps/api/src/booking/appointments.service.ts
constructor(
private readonly db: Database,
private readonly clock: Clock,
private readonly diary: DiaryService,
private readonly recovery: RecoveryService,
```

**Why is this useful?** The service never writes `new Clock()`. In a practice workspace the clock can stand still. In a test the message channel can fail on purpose:

```ts apps/api/src/recovery/operations.module.ts
PublicQueries, DeliveryService, { provide: DeliveryChannel, useClass: SimulatedChannel },
```

To send real messages, you would write a second class with the method `send` and change this one line.

## Controllers and DTOs

A *controller* connects an address to a method. A *DTO* (data transfer object) describes the allowed body. Unknown fields are refused with 400.

```ts apps/api/src/booking/booking.dto.ts
export class CancelDto {
@IsBoolean() findReplacement: boolean;
```

Controllers contain no rules. They take the caller from the session and call a service.

## Guards

Two guards run before every method: the rate limiter and `apps/api/src/auth/auth.guard.ts#AuthGuard`. The order of its checks:

1. Changes must come from the web app's own origin.
2. `@Public()` routes stop here.
3. The cookie must belong to a live session. Otherwise 401.
4. Changes need the CSRF token. Otherwise 403.
5. `@OwnerOnly()` needs the owner. `@DemoOnly()` needs a practice workspace.

Everything is **closed unless opened**. A new route without a decorator needs a session. The opposite rule would make a forgotten decorator a security hole.

## Services and persistence

Rules are in services. They call Prisma directly. There is no extra repository layer, because Prisma already is one, and a second layer would only repeat its methods.

Pure rules are separate files without a database: `apps/api/src/recovery/matching.ts#evaluate` and `apps/api/src/reports/money.ts#summarise`. They can be tested in milliseconds.

## Exceptions

Every refusal has the same shape: `{ "code": "SLOT_TAKEN", "message": "…", "fields": { } }`. The code is stable for programs. The message is for people.

`apps/api/src/core/errors.ts#ErrorFilter` also translates database guards. If two bookings race and the constraint stops the second, the user reads *That time was just taken* and not a PostgreSQL error. Unknown errors become a neutral 500. The request is not logged, because its headers can contain an offer token.

## Scheduling

`apps/api/src/recovery/recovery.scheduler.ts#RecoveryScheduler` runs every second and once at the start (guide 16).

## Trace one real request

Request 1 of case SAL-1600: `POST /api/appointments/visit-original-1/cancel`.

| Stop | Set a breakpoint in | Look at | Value in this case |
|---|---|---|---|
| 1 | `AuthGuard.canActivate` | `request.method`, `caller.role` | `POST`, `OWNER` |
| 2 | `apps/api/src/booking/appointments.controller.ts` | `dto` | `{ findReplacement: true }` |
| 3 | `RecoveryService.cancelAppointment`, first line | `businessId` | From the session, not from the request |
| 4 | Same method, after `findUniqueOrThrow` | `appointment.status`, `now` | `BOOKED`, 1:00 pm practice time |
| 5 | `RecoveryService.offerNext`, in the loop | `row.customer.name`, `verdict` | `Amaya Jayasuriya`, `{ eligible: true }` |
| 6 | `RecoveryService.sendOffer` | `expiresAt` | 1:10 pm |
| 7 | `RecoveryService.announce` | – | Runs after the commit |

The core of the transaction:

```ts apps/api/src/recovery/recovery.service.ts
await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: now, cancelReason: options.reason, version: { increment: 1 } } });
await tx.reservation.deleteMany({ where: { appointmentId: id } });
```

If a later line throws, both changes disappear. The visit is booked again as if nothing had happened.

## Practical lab

1. Stop the practice app. In one window run `npm run dev`. It uses the normal database, whose demo salon has the same story.
2. In VS Code, open **JavaScript Debug Terminal** and run `npm run dev` there. Breakpoints in `apps/api/src` now work.
3. Set the breakpoints of stops 3 and 5. Cancel the 4:00 pm haircut.
4. In the *Variables* panel, open `appointment` and `verdict`.

**Expected observations.** Stop 5 is reached once, because Amaya is first and fits. After **Skip 10 min** it is reached for Nimal and Sithu. Amaya is not evaluated again: the code skips people who were already asked.

**Common mistakes.** Waiting too long at a breakpoint inside a transaction: after 15 seconds it is cancelled. This is intended, because a waiting transaction holds locks. Setting a breakpoint in `dist` and not in `src`.

## Check yourself

1. Why does the message leave the transaction before it is handed over?
2. What answer does a request get if it contains the extra field `businessId`?
3. Where would you add a rule "no cancellation less than one hour before"?

**Answers.** (1) An outside call can be slow or fail. The change is saved first, and the message is retried later. (2) 400, because unknown fields are refused. (3) In `RecoveryService.cancelAppointment`, after the row is locked and the business time is read. Not in the controller and not only in the page.
