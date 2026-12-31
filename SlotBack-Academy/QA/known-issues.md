# Known issues

State of 31 December 2026.

## Open

| No. | Issue | Effect | Suggestion |
|---|---|---|---|
| 1 | No row-level security | A query without the business filter would show foreign rows. None is known | Add before real customer data |
| 2 | `processDue` reads all open offers and holds each second | Fine for a few businesses, wasteful for thousands | Ask only for due rows |
| 3 | Rate limits and live rooms are in the memory of one process | Two API processes would count separately and miss events | Shared store when a second process is needed |
| 4 | Node prints *Calling client.query() when the client is already executing a query* in some runs | A warning from the `pg` driver. No wrong result was seen. The cause was not investigated | Check again before an update to `pg` 9 |
| 5 | The lint rule *no-floating-promises* is off | A forgotten `await` may pass the linter | Switch it on |
| 6 | A provider is the only resource | Two technicians can be booked for one bay | Model resources, see guide 24 |
| 7 | No password reset | A lost password needs help from someone with database access | See guide 24 |
| 8 | No LICENSE file, but `package.json` says MIT | Unclear for visitors | Your decision, see guide 21 |

## Not proven

- CI on GitHub and Docker Compose have never run.
- No test on another computer, on a phone, with a screen reader, or in Firefox and Safari.

## Fixed in this work

| Defect | Proof |
|---|---|
| Instants stored with the offset of the server's time zone | Integration test and migration on old data |
| A blocked time and a booking could both win | Race test |
| Three kinds of links between businesses were accepted by the database | Integration test |
| A name such as "Opal" was refused after "Opal 2" | Integration test |
| Simulated messages were marked SENT | Now CAPTURED; browser and integration tests |
| Live connections stayed open after signing out | Integration test |
| Swagger UI could not send changes | Integration test |
