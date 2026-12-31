# Windows local setup

Start SlotBack on your own Windows computer, open the five practice businesses, and stop everything safely. Every address in this guide is on your computer. Nothing is sent to the internet while the app runs.

## What you will start

SlotBack has three parts. The **web app** (Next.js) draws the pages. The **API** (NestJS) holds the rules. The **database** (PostgreSQL) keeps the data. A *port* is a number that lets several programs share one computer; each part listens on its own port.

| Part | Normal app: `npm run dev` | Practice app: `npm run practice` |
|---|---|---|
| Web | http://localhost:3000 | http://localhost:3200 |
| API | http://localhost:4000/api | http://localhost:4200/api |
| Swagger (API page) | http://localhost:4000/api/docs | http://localhost:4200/api/docs |
| Database name | `slotback` | `slotback_practice` |
| Sign-in cookie | `sb_session` | `sb_practice` |

The two apps can run at the same time. They use different databases, so practice never changes the data of the normal app. Use the practice app for all exercises in this academy.

## Check the prerequisites

Open **PowerShell** in the project folder and run:

```powershell
node --version
npm --version
Get-ChildItem 'C:\Program Files\PostgreSQL' -ErrorAction SilentlyContinue
```

- Node.js must be version 22.12 or newer, or 24 or newer. This release was tested with 24.16.0 and npm 11.13.0.
- You need **one** source of PostgreSQL: the installed PostgreSQL programs (version 14 or newer), or Docker Desktop, or a server of your own.

## First setup

Run these four commands in order. The first one needs the internet, because it downloads packages.

```powershell
npm ci
npm run setup
npm run build
npm run practice
```

| Command | What it does | Safe to repeat? |
|---|---|---|
| `npm ci` | Installs the exact package versions from `package-lock.json` | Yes |
| `npm run setup` | Creates `.env` with random secrets, starts the database, applies migrations, adds the demo salon if it is missing | Yes. It keeps your values and data |
| `npm run build` | Makes the production build of both apps | Yes |
| `npm run practice` | Creates `slotback_practice` if needed, adds missing practice businesses, starts the built app | Yes. It keeps your practice changes |

> **Upgrading an older copy?** Stop the running app with Ctrl+C first. Then run `npm ci`, `npm run setup` and `npm run build`. The new code needs three new migrations, and one of them corrects stored times (guide 11). Until setup has run, the new code and the old tables do not match.

When it is ready, the terminal prints `SlotBack is running` and the addresses. Open http://localhost:3200/login.

![The practice sign-in page lists the five fictional businesses](../Screenshots/login.png)

## Find your practice password

`npm run practice` makes one random password on your computer and writes a sign-in sheet to `SlotBack-Academy/Private/Practice-Access.md`. Git ignores that folder. On the sign-in page, choose **Owner** or **Staff** next to a business. This fills in the email address. Then type the password from the sheet.

Guides, screenshots and the README never contain this password.

## How the database is chosen

`npm run setup` looks for PostgreSQL in this order and never touches another server.

1. **Docker**, if Docker Desktop is running. `compose.yaml` starts PostgreSQL in a container.
2. **Installed programs.** SlotBack makes a small private server with its files in `.local/pgdata`. Your existing PostgreSQL service keeps running, untouched.
3. **Your own server.** Set `DB_MODE=external` and both database addresses in `.env`.

Option 2 was used on the development computer. Option 1 is written but was **not run**, because that computer has no Docker.

## Environment variables

A program reads *environment variables* when it starts. SlotBack keeps them in `.env`, which Git ignores. `.env.example` shows every name without a secret.

| Name | Meaning |
|---|---|
| `DB_MODE` | `auto`, `docker`, `local` or `external` |
| `DB_PORT` | Database port. Empty means: use the first free one |
| `DATABASE_URL`, `TEST_DATABASE_URL` | Database addresses, written by setup. They contain a password, so do not share them |
| `WEB_PORT`, `API_PORT` | Ports of the normal app |
| `JWT_SECRET`, `OFFER_LINK_SECRET` | Two different random secrets of at least 32 characters |
| `DEMO_MODE` | Allows practice tools in practice workspaces |
| `COOKIE_SECURE` | `true` only when the app is served over HTTPS |

The API checks all of them at startup in `apps/api/src/core/config.ts#AppConfig` and lists every problem at once. Without this check, a missing secret would appear later as a confusing sign-in error.

## Port conflicts

A port can be used by only one program. `localhost` ports 5432 and 5440 are often taken by other PostgreSQL installations.

- **Database.** Setup tries 5432, 5442, 5443, 5444, 5445, 5446 and 5447 and takes the first free one. It does not use 5440. If 5432 is busy with your own server, SlotBack simply uses 5442. You do not need to stop anything.
- **Web or API.** The start command says `Port 3000 is in use`. Find out which program it is:

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalPort, OwningProcess
Get-Process -Id 1234   # use the OwningProcess number from the line above
```

Close that program yourself if it is yours, or choose another port. For the practice app, only for this window:

```powershell
$env:PRACTICE_WEB_PORT = '3300'
$env:PRACTICE_API_PORT = '4300'
npm run practice
```

Never end a process that you do not recognise.

## Check that it is healthy

```powershell
Invoke-RestMethod http://localhost:4200/api/health
npm run db:status
```

The first answer must show `status` ok and `database` ok. This check runs a small query, so it also proves the database connection.

## Stop, restart and replay

| You want to | Do this |
|---|---|
| Stop the app | Press Ctrl+C in its window |
| Start it again | `npm run practice`. Your changes are still there |
| Stop SlotBack's database too | `npm run db:stop` after stopping the apps |
| Start one business from the beginning | Sign in as its owner, open **⋯** next to the practice clock, choose **Replay this workspace…**, then **Reset this workspace** |

Replay deletes and rebuilds only that one practice business. The other four and all businesses you registered yourself stay as they are.

## If something goes wrong

| Symptom | Likely cause | Fix |
|---|---|---|
| `The API is not built` | No build yet | `npm run build` |
| `No database could be started` | No PostgreSQL programs and no Docker | Install PostgreSQL 14 or newer, run setup again |
| `Port … is in use` | Another program, or a second SlotBack window | See *Port conflicts* |
| Sign-in says `Too many attempts` | More than 10 tries in a minute | Wait one minute |
| Database start fails | See the end of `.local/postgres.log` | Guide 19 |

## Practise

1. Start the practice app and sign in as the owner of Palm & Pine.
2. Open the health address and Swagger.
3. Stop the app, start it again and check that you can still sign in.
4. Tick case **HLT-01** in your own copy of the test register.
