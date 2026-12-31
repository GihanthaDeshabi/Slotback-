# Verified coverage

What kind of proof exists for each area. The full list with handlers, tables and tests is in [feature-map.md](feature-map.md).

**Runtime** = seen in the running app or in a test against it. **Source** = read in the code only. **Planned** = not built or not run.

| Area | Proof | How |
|---|---|---|
| Registration, sign-in, roles, sessions | Runtime | Integration, browser |
| Services, team, split shifts, settings | Runtime | Integration, browser |
| Booking, moving, buffers, blocked time | Runtime | Integration, race, browser |
| Waitlist, public form, pause, rejoin | Runtime | Integration, browser |
| Matching rules and queue order | Runtime | Unit, integration |
| Offers, holds, confirmation, conflict, quiet hours | Runtime | Integration, race, browser |
| Restart with overdue offers | Runtime | Integration (`restart.spec.ts`) |
| Message capture, retries, giving up | Runtime | Integration, with a channel that fails on purpose |
| Reports and contribution | Runtime | Unit, integration, browser |
| Live updates and rooms | Runtime | Integration with real sockets |
| Separation of the five businesses | Runtime | Integration, SQL lab 03 |
| Changing a password; other sessions end | Runtime | Integration |
| Health answer 503 | Runtime | Integration, with a simulated database failure |
| CI on GitHub | Runtime | First run passed, four jobs |
| Docker Compose | Planned | File exists, never run |
| Row-level security, sending, payment, password reset | Planned | Not built |

## Gaps

1. No line coverage was measured.
2. Only Chromium.
3. Refusals in guide 13 are listed from the source. The main ones are tested, not every combination.
4. All manual cases are open until you do them.
