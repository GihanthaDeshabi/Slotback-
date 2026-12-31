# Selected evidence

What each public claim rests on. All runs were local. Nothing here comes from a real business.

| Claim | Evidence | Repeat it |
|---|---|---|
| One committed hold under 100 concurrent local attempts | [race-results.json](../../docs/evidence/race-results.json) | `npm run test:race` |
| 162 automated tests | [automation results](../QA/automation-results.md) | Four commands listed there |
| Five fictional businesses, each worked from cancellation to payment in the browser | `e2e/businesses.spec.ts`, screenshots A to E | `npm run test:e2e` |
| Businesses cannot be mixed | `apps/api/test/integration/workspaces.spec.ts` | `npm run test:integration` |
| Every step of one recovery | [trace of SAL-1600](../QA/trace-SAL-1600.md) | `node SlotBack-Academy/Tools/capture.mjs` |
| CI passes | Actions tab of the repository, jobs *check*, *integration*, *race*, *e2e* | Push a commit |
| A backup can be restored | Guide 19 | `node SlotBack-Academy/Tools/backup-lab.mjs` |

**Pictures to use:** [offer](../Screenshots/A-offer-amaya.png), [decisions](../Screenshots/A-decisions.png), [customer page](../Screenshots/A-phone-offer.png), [paid](../Screenshots/A-paid-10500.png).

**Not evidence:** the manual test register is empty until you fill it in.
