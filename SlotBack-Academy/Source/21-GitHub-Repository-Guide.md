# GitHub repository guide

What a visitor sees, how the repository is organised, how to check it for secrets, and the steps before the first push. Nothing has been pushed.

## What a visitor does

A recruiter looks for less than a minute: title, picture, first paragraph. An engineer opens the README, one interesting file and the tests. So the README must answer five questions quickly: *What is it? What does it look like? What is difficult about it? How do I start it? What is missing?*

## Project structure

| Path | Contents |
|---|---|
| `apps/api/src/app.module.ts` | API: the list of all modules |
| `apps/api/prisma/schema.prisma` | Tables; migrations are beside it |
| `apps/web/src/components/shell.tsx` | Web app: frame of the staff pages |
| `e2e/journey.spec.ts` | Browser tests |
| `scripts/setup.mjs` | Setup, database, practice app, test runners |
| `docs/ARCHITECTURE.md` | Architecture, database and testing notes |
| `SlotBack-Academy/README.md` | These guides, labs and evidence |
| `.github/workflows/ci.yml` | Checks for each push |

## A walk through the README

| Section | Purpose | Check |
|---|---|---|
| Title and first paragraph | The problem in two sentences | Does a non-engineer understand it? |
| Screenshots | Proof that it runs | Fictional names only |
| What is interesting inside | The reason to read code | Does each link open the right file? |
| Run it | Three commands | Tested on a clean copy |
| Demo | One path that always works | Same as guide 03 |
| Architecture | One diagram | GitHub draws Mermaid itself |
| Tests | What was run, where, when | Same numbers as `SlotBack-Academy/QA/automation-results.md` |
| Known limitations | Trust | Nothing hidden |

![A good first picture: the problem and the solution in one view](../Screenshots/A-offer-amaya.png)

## Choosing pictures

- One wide picture first, then the customer page on a phone.
- Real pictures of the running app, no drawings of features that do not exist.
- No address bar with a private link, no names of real people, no desktop.
- Each picture has a text for people who cannot see it.

## Verify a clean copy

A project often works only on the computer of its author. Test it in another folder, so that forgotten files are noticed:

```powershell
git clone C:\path\to\slotback C:\path\to\slotback-check
Set-Location C:\path\to\slotback-check
npm ci
npm run setup
npm run check
npm run build
npm run practice
```

Use your own paths. `git clone` copies only **committed** files. This is the point: a file that you forgot to commit is missing. The copy makes its own `.env` and its own database on the next free port.

The result of the last check is in `SlotBack-Academy/QA/automation-results.md`. That check copied the files without a commit, because the changes were not committed yet. Repeat it with `git clone` after you commit.

## Secrets and private data

What must never be in Git:

| Data | Where it is | Protected by |
|---|---|---|
| Secrets and the database password | `.env` | `.gitignore` |
| Practice password | `.local`, `SlotBack-Academy/Private` | `.gitignore` |
| Database files, logs, backups | `.local` | `.gitignore` |
| Your manual test results | `SlotBack-Academy/Private` | `.gitignore` |
| Generated PDFs | `SlotBack-Academy/PDF` | `.gitignore`; publish them as a release if you like |

Check before each push:

```powershell
git status --short
git ls-files | Select-String "\.env$|Private|\.local|\.log$"
git grep -nE "postgres(ql)?://[^ ]+:[^ ]+@"
npm run docs:verify
```

The second command must print nothing. The third may show only placeholders and the throwaway CI password. `npm run docs:verify` also searches the guides for secrets and personal paths.

**If a secret was pushed:** change the secret first. Deleting the file is not enough, because the history keeps it, and others may have copied it.

Look at your commits too: `git log --format="%an %ae"` shows the name and email that everyone will see. GitHub offers a private *noreply* address in its email settings.

## Licence: your decision

`package.json` says MIT. There is no LICENSE file. Without a clear licence, others may read public code but have no permission to use it. Possible decisions:

| Choice | Result |
|---|---|
| Add an MIT file with your name | Others may use, change and sell it |
| Remove the field, write "All rights reserved" | Others may look only |
| Another licence | Read it first |

If you plan to sell the product, decide **before** you publish. A licence given for a version cannot be taken back for that version. Dependencies keep their own licences. This text is not legal advice.

## Release checklist

1. Commit in clear steps. For example: rules and migrations, tests, practice app, documentation.
2. Clean copy works.
3. The secret check prints nothing.
4. Licence decided.
5. Create an empty repository on GitHub, push, open **Actions**.
6. If CI is red, read the first failing step. The workflow has never run there, so expect to fix something.
7. Only when it is green, add a badge and write "CI passes".
8. Fill in description and topics from `SlotBack-Academy/Portfolio/github-description.md`.
9. Open the page in a private window and follow your own README.

## Independent exercise

Ask a friend to open only the README for one minute. Then ask: what does it do, for whom, and what is difficult about it? Change the first paragraph until the answers are right.
