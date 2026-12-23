# Cadence

Plan before code. Someone opens a task, the assignee writes a solution, and a reviewer approves it before people or coding agents build it.

## Run it

You need [Bun](https://bun.sh) 1.3 or newer and Docker.

```sh
bun run setup   # install packages, start Postgres, create tables, add sample data
bun run dev     # web app on http://localhost:5173, API on http://localhost:4100
```

Sample accounts all use the password `cadence`:

| Email | Role | Can |
|---|---|---|
| `aarav@cadence.test` | Developer | Write and submit solutions |
| `neha@cadence.test` | Lead | Review, approve and add projects |
| `jia@cadence.test` | Admin | The same as a lead, plus leave review notes on any task |
| `sam@cadence.test` | Guest | Read and comment |

## Layout

```
apps/
  server/      API, business rules and database (Bun, Hono, Drizzle, Postgres)
  web/         Web app (React, Vite)
  cli/         The `cadence` command, for developers and GitLab CI (runs on Node 20 or newer)
packages/
  contracts/   Request and response types, validation, and the typed API client
  ui/          Design tokens and shared React components
  workspace/   Local git and the saved sign-in, for the command line and later the desktop app
infra/         Local Postgres, the command line's Docker image, the GitLab job and the Slack app
docs/prototype/  The original static prototype, kept as the design reference. It still uses the old name, PreCode
```

Rules that keep it tidy:

- Only `apps/server` touches the database. Everything else calls the API through `@cadence/contracts`.
- Each server module keeps its rules in `service.ts`. Routes only translate HTTP, and bots will do the same for chat.
- Who may do what is decided in `apps/server/src/modules/tasks/policy.ts`. The API sends the result as `can`, so clients never repeat the rules.
- Changes that people should hear about are queued in the same transaction (`modules/notices`), then sent to chat. A chat app only has to supply a `Messenger`.
- `apps/cli` and `packages/workspace` must use `node:` APIs, not `Bun.*`: they run on Node, and so will the desktop app.

## The `cadence` command

```sh
bun run build:cli
cd apps/cli && bun link   # puts `cadence` on your PATH

cadence login --server http://localhost:4100
cadence tasks             # your tasks and reviews
cadence check             # run inside any git repo
```

`check` finds the task key in the branch name, such as `cad-147-delivery-otp-check`, and asks the server whether that task's solution is approved:

| Result | When | Exit code |
|---|---|---|
| Passed | The solution is approved | 0 |
| Failed | The solution is not approved, or the task does not exist | 1 |
| Warning | No task is linked, or the task is for another repo | 2 |
| Could not run | Not signed in, server unreachable, and so on | 3 |

It does not compare the code with the solution yet, and sends no code to the server. The rules are in `apps/server/src/modules/checks/service.ts`.

### In GitLab CI

1. Host the server where your runners can reach it, over https.
2. Build the image and push it to a registry: `docker build -f infra/cli.Dockerfile -t <registry>/cadence-cli .`
3. As a lead or admin, run `cadence tokens create <name>`. The token can only run checks.
4. Add the job in `infra/gitlab/cadence-check.yml` to the repo. The variables it needs are listed at the top.

## Slack

The server connects out to Slack, so this also works from your own computer, with no public address.

1. At [api.slack.com/apps](https://api.slack.com/apps), choose **Create New App**, then **From a manifest**, and paste `infra/slack/manifest.yml`.
2. Install the app to your workspace. Under **OAuth & Permissions**, copy the bot token (`xoxb-…`).
3. Under **Basic Information**, create an app-level token with the `connections:write` scope (`xapp-…`).
4. Put both in `apps/server/.env` as `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`, and restart. The server prints `Connected to Slack`.
5. People are matched by email. Add anyone who is missing: `bun run user:add you@company.com "Your Name" lead`

In Slack, `/cadence` lists the commands. To post a project's approvals in a channel, type `/invite @Cadence` there, then `/cadence link <project>`.

People get a direct message when they are assigned a task, asked for a review, mentioned, or when their solution is approved or needs changes. A reviewer can approve from the message, unless the solution is too long to show there in full.

## Commands

| Command | What it does |
|---|---|
| `bun run test` | All tests. The server tests need Postgres running (`bun run db:up`) |
| `bun run typecheck` | Type check every package |
| `bun run build` | Production build of the web app |
| `bun run build:cli` | Build the `cadence` command into `apps/cli/dist` |
| `bun run db:generate` | Create a migration after changing `apps/server/src/db/schema.ts` |
| `bun run db:migrate` | Apply migrations |
| `bun run user:add <email> "<name>" <role>` | Add a person, and print their password once |
| `bun run db:reset` | **Deletes all local data**, then adds the sample data again |
| `bun run db:down` | Stop Postgres and keep its data |

Local development needs no configuration. To change a port or the database, copy `apps/server/.env.example` to `apps/server/.env`.

## Not built yet

1. Comparing the code in a merge request with the approved solution, as part of `cadence check`
2. Google Chat, Google Meet and GitLab integrations, inside `apps/server`, and a morning digest for Slack
3. `apps/desktop`, in Electron
