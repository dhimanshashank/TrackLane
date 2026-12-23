# TrackLane

[![CI](https://github.com/dhimanshashank/TrackLane/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/dhimanshashank/TrackLane/actions/workflows/ci.yml)

**Know what you shipped, why it changed, and what comes next.**

TrackLane is a work record for developers. Finished work comes back: a bug, a UI fix, a changed requirement. Most trackers reopen the ticket and the history blurs together. TrackLane starts a new **round** instead, with its own stages, branch and log, and the earlier rounds stay readable.

![The TrackLane landing page, with a sample record of four rounds](.github/images/landing.png)

> **Status:** the first release, v0.1, is planned for January 2027. Until then you can [run it on your own machine](#run-it-locally).

## How it works

- A **work item** has a number you can say out loud, such as `TL-14`.
- Each time the work comes back, you start a **round**: initial integration, UI fixes, improvement, bug fix or requirement update. One round is open at a time.
- A closed round takes no new stages or entries. You can still correct the text of your own entry there, and the history keeps the old text.
- A round has **stages**. Those you did not finish can be copied into the next round, marked with the round they came from.
- You write short **log entries**: progress, decision, blocker or context.
- **Git references** (branches, commits, merge requests) belong to the round. TrackLane stores references only, never source code or diffs.
- **Copy for Claude Code** puts the round on your clipboard as plain text, so an AI tool starts with the reasons and not only the code.

![A work item with two rounds, its summary, latest decision, log and stages](.github/images/item.png)

## Stack

| Part    | Built with                                                                  |
| ------- | --------------------------------------------------------------------------- |
| API     | Node.js, TypeScript, Fastify 5, Zod 4                                       |
| Data    | PostgreSQL 17 with Kysely (typed SQL, no ORM), Redis 7 for rate limits      |
| Web     | React 19, React Router, TanStack Query, Vite, plain CSS                     |
| Tests   | Vitest, a real Postgres for the API routes, Testing Library for the web app |
| Tooling | pnpm workspaces, Docker Compose, GitHub Actions                             |

## How it keeps your record safe

**The database enforces the rules that matter.** A partial unique index allows one open round per item, so two requests that race cannot both win:

```sql
create unique index iterations_one_open_per_item
  on iterations (work_item_id)
  where closed_at is null;
```

**Workspaces are kept apart by the keys.** Work items, rounds, stages, entries and Git references carry their workspace id, and composite foreign keys check it together with the parent. A stage cannot point at a round in another workspace, even if the application code has a bug. A workspace you do not belong to answers 404, not 403, so it does not confirm that it exists.

**Writes to one item happen in order.** Every write inside an item first locks the item row, so parallel requests cannot take the same position or close a round halfway through another change.

**Changes leave a history.** A change and its event, with the values before and after, are written in the same transaction. The application only adds to the `events` table. That is a rule in the code; there is no database trigger behind it yet.

**Sessions can be ended.** The browser holds a random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, and the database holds only its SHA-256 hash. Signing out ends the session on the server, which a self-contained JWT cannot do without extra state. Passwords are hashed with Argon2id.

**Rate limits prefer access over strictness.** Sign-in, sign-up, password change and the demo are limited per IP address, with counters in Redis. If Redis is down, the limits switch off and people can still sign in. That is a deliberate trade-off.

**Tests use the real thing.** Route tests send requests through the app to a real Postgres, in a separate `_test` database that they create themselves. They include parallel requests for the race conditions above.

## Run it locally

You need [Node.js](https://nodejs.org) 24, [pnpm](https://pnpm.io) and [Docker](https://www.docker.com).

1. Get the code and install the packages.

   ```sh
   git clone https://github.com/dhimanshashank/TrackLane.git
   cd TrackLane
   pnpm install
   ```

2. Make your settings file. The example values work for local development.

   ```sh
   cp .env.example .env
   ```

3. Start Postgres and Redis, create the tables and add sample data.

   ```sh
   docker compose up -d --wait
   pnpm db:migrate
   pnpm db:seed
   ```

4. Start the API and the web app, each in its own terminal.

   ```sh
   pnpm --filter @tracklane/api dev
   ```

   ```sh
   pnpm --filter @tracklane/web dev
   ```

Open <http://localhost:5173>. Sign in as `demo@tracklane.example` with the `DEMO_PASSWORD` from your `.env`, or create an account.

To try the **Open the live demo** button, add `DEMO_SANDBOX=true` to `.env` and restart the API. Each visitor then gets a private copy of the sample data, which is removed after a day.

The databases use ports 5433 and 6380 on your machine, so they do not clash with a Postgres or Redis that you already run.

## Commands

| Command           | What it does                                                         |
| ----------------- | -------------------------------------------------------------------- |
| `pnpm check`      | Everything CI runs: formatting, types and all tests                  |
| `pnpm test`       | All tests. Postgres and Redis must be running                        |
| `pnpm format`     | Formats the code with Prettier                                       |
| `pnpm db:migrate` | Applies new migrations                                               |
| `pnpm db:seed`    | Makes the sample data again. It replaces only the demo account's own |

## Project layout

```text
apps/
  api/        Fastify API. One folder per feature: routes, service, repository, schemas
  web/        React app, with the landing page at / and the app at /w
packages/
  db/         Migrations, generated types and the database client
  shared/     Reserved for code that both apps use. Nothing imports it yet
```

In the API, a request goes from the route (checks the input with Zod) to the service (rules and transactions) to the repository (SQL).

## Roadmap

| Version | What                              |
| ------- | --------------------------------- |
| v0.1    | Items, rounds, stages and the log |
| v0.2    | Audit timeline and search         |
| v0.3    | ClickUp and GitLab                |
| v0.4    | Live updates                      |
| v0.5    | Agents over MCP                   |
| v1.0    | Teams                             |

---

Made by [Shashank Dhiman](https://github.com/dhimanshashank).
