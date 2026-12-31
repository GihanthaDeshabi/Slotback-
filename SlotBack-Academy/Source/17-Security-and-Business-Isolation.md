# Security and business isolation

How SlotBack knows who is calling, what they may do, and why one business cannot see another. Includes what is not done.

## In plain words

Three questions, always in this order. **Who are you?** This is *authentication*. **Are you allowed to do this?** This is *authorization*. **Is this thing yours?** This is *tenant isolation*. Many real leaks answer the first two and forget the third.

## Sign-in, step by step

1. The browser sends email and password to `POST /auth/login`.
2. The server computes a *hash* of the password and compares it with the stored hash. The password itself is stored nowhere.
3. A `Session` row is created, valid for 12 hours.
4. A signed token with the session ID goes into a cookie.
5. Each later request sends the cookie. The server checks the signature **and** the session row.

**Why check a row, if the token is signed?** A signature cannot be taken back. With the row, signing out or removing a colleague works at once, not after 12 hours. The price is one small query for each request.

### Password hashing

```ts apps/api/src/auth/passwords.ts
const PARAMS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
```

`scrypt` is slow on purpose and needs memory, so guessing millions of passwords is expensive. Each password gets a random *salt*, so two equal passwords have different hashes.

If the email is unknown, the server still computes a hash against a decoy. Otherwise a fast answer would tell an attacker that the email does not exist.

### The cookie

| Setting | Protects against |
|---|---|
| `HttpOnly` | A script in the page cannot read the session |
| `SameSite=Lax` | Other sites cannot send it with a hidden form post |
| `Secure` | Only over HTTPS. Switched on with `COOKIE_SECURE=true`; off on localhost |

## Cross-site request forgery

You are signed in. Another website makes your browser send a request to SlotBack. The browser adds the cookie by itself. To stop this, every change also needs the header `x-csrf-token`. The other site cannot read this value. It is calculated from the session, so it does not need to be stored.

There are three layers: `SameSite`, the check of the `Origin` header, and the token.

## Roles

```ts apps/api/src/auth/auth.guard.ts
if (has('ownerOnly') && caller.role !== 'OWNER') {
throw new AppError(HttpStatus.FORBIDDEN, 'OWNER_ONLY', 'Only the business owner can do this.');
```

Hiding a menu item is courtesy, not security. Staff who type the address of the report get 403. The overview for staff contains `null` for sales, so the number is not even in the answer.

## Isolation between businesses

There are three layers. Two exist, one does not.

| Layer | How | State |
|---|---|---|
| Application | `businessId` comes from the session and is part of each query | Built, tested |
| Database keys | 32 two-column foreign keys refuse links between businesses | Built, tested |
| Row-level security | PostgreSQL filters rows for each connection | **Not built** |

*Row-level security* would protect even if a query forgets `businessId`. Here, one forgotten filter would show foreign rows. Tests reduce this risk; they do not remove it. For real customers, adding it would be one of the first tasks.

**What was tested.** `apps/api/test/integration/workspaces.spec.ts` signs in to one business and tries IDs of others. The answer is 404, the same as for an unknown ID. In an earlier audit, 600 such attempts across five businesses were refused.

## Private customer links

Customers have no account. Their link is the key.

```ts apps/api/src/core/tokens.ts
offer(deliveryId: string, expiresAt: Date) { return this.sign(`offer|${deliveryId}|${expiresAt.getTime()}`); }
…
private sign(value: string) { return createHmac('sha256', this.config.linkSecret).update(value).digest('base64url'); }
```

| Property | How |
|---|---|
| Cannot be guessed | 256-bit HMAC with a server secret |
| A stolen database does not give links | Only the SHA-256 hash is stored. The secret is not in the database |
| Not in server logs | It is in the part after `#`, then in a header. Headers are not logged |
| Ends | At the deadline, or when used, declined or withdrawn |
| Little power | It shows and answers one offer. The receipt link can only show |

**Still possible:** a customer who forwards the message gives the link away. The page says "This link is yours", and a deadline of some minutes limits the time.

## Input and output

- Every body is checked by a DTO. Unknown fields are refused.
- SQL values are parameters, not text. In `` $queryRaw`…${id}` `` Prisma sends the value separately, so it cannot become a command.
- React escapes text. A customer named `<script>` is shown as letters.
- Helmet sets security headers. CORS lets only the web app's origin read answers.
- Sign-in, registration and the public form are limited to 10 a minute for each address. The other public endpoints allow 120, everything else 600.

## Logs and personal data

The error log has no request, no header and no token. The audit trail keeps business facts with names, because the business needs them. There is no automatic deletion of old customers yet. Names of practice customers are fictional.

## Known limits

| Missing | Consequence |
|---|---|
| Row-level security | See above |
| Password reset, email verification, second factor | An owner who forgets the password needs help from someone with database access |
| Rate limits in one process's memory | A second process would count separately |
| Retention and export of personal data | Must be decided with a professional before real use |
| Outside penetration test | Not done. These guides are no certificate |

## Practical lab

Use only your own practice app.

1. Sign in as the owner of Palm & Pine. Open a customer, copy the ID from the request in the **Network** panel.
2. Sign in as the owner of Bay Dental in a private window. In Swagger on port 4200, call `GET /api/customers/{id}` with that ID.
3. Sign in as a staff member. Open `/reports`.
4. Run `node SlotBack-Academy/Tools/lab.mjs 03`.

**Expected observations.** 404 `NOT_FOUND` in step 2, not 403. In step 3, no report. The database lab shows 32 ownership keys and 0 tables with row-level security.

**Common mistakes.** Testing with two tabs of the same browser: they share one cookie, so both are the same person. Calling 404 a failure of the test: it is the protection.

## Check yourself

1. An attacker steals a copy of the database. Can the attacker accept open offers?
2. Why is checking the role in React not enough?
3. A new developer writes `findUnique({ where: { id } })` for a customer. What can go wrong, and which layers would notice?

**Answers.** (1) Not with the hashes. The secret for the links is in the server's configuration. If both are stolen, yes, so the secret must be changed. (2) Anyone can send a request without the page. (3) Another business's customer could be shown. The foreign keys do not notice, because nothing is linked. A test for this endpoint or a review can. This is the case for row-level security.
