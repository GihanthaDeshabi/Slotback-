# SlotBack Academy

Learn to run, test, explain and present SlotBack. 24 guides, five fictional businesses, read-only database labs and a manual test workbook.

The PDFs are made on your computer and are not in Git. If the links in the PDF column do not work, run `npm ci` and `npm run docs:pdf` in the project folder.

## Start here

```powershell
npm run build
npm run practice
```

Open http://localhost:3200/login. The password is in `SlotBack-Academy/Private/Practice-Access.md`. Then work through guide 03.

## The guides

| No. | Guide | PDF | Source |
|---|---|---|---|
| 01 | Windows local setup | [PDF](PDF/01-Windows-Local-Setup.pdf) | [Markdown](Source/01-Windows-Local-Setup.md) |
| 02 | Product and feature map | [PDF](PDF/02-Product-and-Feature-Map.pdf) | [Markdown](Source/02-Product-and-Feature-Map.md) |
| 03 | Salon walkthrough: Palm & Pine | [PDF](PDF/03-Salon-Walkthrough.pdf) | [Markdown](Source/03-Salon-Walkthrough.md) |
| 04 | Physiotherapy walkthrough: Coast Movement | [PDF](PDF/04-Physiotherapy-Walkthrough.pdf) | [Markdown](Source/04-Physiotherapy-Walkthrough.md) |
| 05 | Tutoring walkthrough: Bright Path | [PDF](PDF/05-Tutoring-Walkthrough.pdf) | [Markdown](Source/05-Tutoring-Walkthrough.md) |
| 06 | Vehicle service walkthrough: Harbour Auto | [PDF](PDF/06-Vehicle-Service-Walkthrough.pdf) | [Markdown](Source/06-Vehicle-Service-Walkthrough.md) |
| 07 | Dental walkthrough: Bay Dental | [PDF](PDF/07-Dental-Walkthrough.pdf) | [Markdown](Source/07-Dental-Walkthrough.md) |
| 08 | Manual testing workbook | [PDF](PDF/08-Manual-Testing-Workbook.pdf) | [Markdown](Source/08-Manual-Testing-Workbook.md) |
| 09 | System architecture | [PDF](PDF/09-System-Architecture.pdf) | [Markdown](Source/09-System-Architecture.md) |
| 10 | Frontend engineering | [PDF](PDF/10-Frontend-Engineering.pdf) | [Markdown](Source/10-Frontend-Engineering.md) |
| 11 | PostgreSQL and Prisma | [PDF](PDF/11-PostgreSQL-and-Prisma.pdf) | [Markdown](Source/11-PostgreSQL-and-Prisma.md) |
| 12 | NestJS backend | [PDF](PDF/12-NestJS-Backend.pdf) | [Markdown](Source/12-NestJS-Backend.md) |
| 13 | REST API and Swagger | [PDF](PDF/13-REST-API-and-Swagger.pdf) | [Markdown](Source/13-REST-API-and-Swagger.md) |
| 14 | Matching and business logic | [PDF](PDF/14-Matching-and-Business-Logic.pdf) | [Markdown](Source/14-Matching-and-Business-Logic.md) |
| 15 | Concurrency and data integrity | [PDF](PDF/15-Concurrency-and-Data-Integrity.pdf) | [Markdown](Source/15-Concurrency-and-Data-Integrity.md) |
| 16 | Real-time updates and notifications | [PDF](PDF/16-Real-Time-and-Notifications.pdf) | [Markdown](Source/16-Real-Time-and-Notifications.md) |
| 17 | Security and business isolation | [PDF](PDF/17-Security-and-Business-Isolation.pdf) | [Markdown](Source/17-Security-and-Business-Isolation.md) |
| 18 | Automated testing and CI | [PDF](PDF/18-Automated-Testing-and-CI.pdf) | [Markdown](Source/18-Automated-Testing-and-CI.md) |
| 19 | Debugging and operations | [PDF](PDF/19-Debugging-and-Operations.pdf) | [Markdown](Source/19-Debugging-and-Operations.md) |
| 20 | CV project entry | [PDF](PDF/20-CV-Project-Entry.pdf) | [Markdown](Source/20-CV-Project-Entry.md) |
| 21 | GitHub repository guide | [PDF](PDF/21-GitHub-Repository-Guide.pdf) | [Markdown](Source/21-GitHub-Repository-Guide.md) |
| 22 | LinkedIn project presentation | [PDF](PDF/22-LinkedIn-Project-Presentation.pdf) | [Markdown](Source/22-LinkedIn-Project-Presentation.md) |
| 23 | Interview and study guide | [PDF](PDF/23-Interview-and-Study-Guide.pdf) | [Markdown](Source/23-Interview-and-Study-Guide.md) |
| 24 | Commercial roadmap | [PDF](PDF/24-Commercial-Roadmap.pdf) | [Markdown](Source/24-Commercial-Roadmap.md) |

## Study order

- **You have one evening:** 01, 02, 03, then the 30-second introduction in 23.
- **You want to understand the code:** 09, 11, 12, 14, 15, then 16, 17, 10, 13, 18, 19. All of them use case SAL-1600.
- **You want to publish:** 20, 21, 22, then 23.
- **You think about selling it:** 02, 24.

## Seven-day plan

| Day | Read | Do | You are finished when |
|---|---|---|---|
| 1 | 01, 02, 03 | Start the app. Work SAL-1600 two times: paid, then no-show | You can tell the story without notes |
| 2 | 04 to 07 | One full recovery in each business | You know why each person was skipped |
| 3 | 08 | Twenty manual cases, among them ISO-01, REC-05 and BKG-04. Fill in the register | Your own notes are in the file |
| 4 | 09, 10, 12 | Network panel, SQL lab 01, one breakpoint | You can follow one click to the row |
| 5 | 11, 13, 14 | SQL labs 02 to 04, the API lab, one unit test of your own | Your test failed first, then passed |
| 6 | 15, 16, 17 | Two windows confirm at once. See a row lock wait | You can draw the race |
| 7 | 18, 19, 20, 23 | Backup lab. Record the demo. Answer ten questions aloud | A friend understands it |

Guides 21, 22 and 24 follow when you are ready to publish.

## Folders

| Folder | Contents | In Git |
|---|---|---|
| `Source` | One Markdown file for each guide | Yes |
| `PDF` | The 24 guides | No |
| `Diagrams`, `Screenshots` | Pictures of the guides; every person is fictional | Yes |
| `Labs` | Read-only SQL and an API script | Yes |
| [QA](QA/feature-map.md) | [Feature map](QA/feature-map.md), [empty manual template](QA/manual-test-template.csv), [automation results](QA/automation-results.md), [coverage](QA/coverage.md), [known issues](QA/known-issues.md), [endpoints](QA/endpoints.md), [trace](QA/trace-SAL-1600.md), [PDF manifest](QA/pdf-manifest.md) | Yes |
| [Portfolio](Portfolio/cv-bullets.md) | [CV bullets](Portfolio/cv-bullets.md), [GitHub description](Portfolio/github-description.md), [LinkedIn post](Portfolio/linkedin-post.md), [demo script](Portfolio/demo-script.md), [evidence](Portfolio/evidence.md) | Yes |
| `Private` | Practice password, your own test results | No |
| `Tools` | Scripts that make and check all of this | Yes |

## Current blockers

| Blocker | Who can remove it |
|---|---|
| CI has never run on GitHub | You, with the first push |
| Licence is not decided | You, see guide 21 |
| Manual register is empty | You, with guide 08 |
| Docker Compose is untested | Someone with Docker |

Nothing blocks the local work.

## Make the guides again

`npm run docs:pdf` builds all PDFs, `npm run docs:pdf -- 09 15` only two, and `npm run docs:verify` checks them. Your filled register in `Private` is never overwritten.
