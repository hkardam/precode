# PreCode

Plan before code. Someone opens a task, the assignee writes a solution, and a reviewer approves it before people or coding agents build it.

## Run it

You need [Bun](https://bun.sh) 1.3 or newer and Docker.

```sh
bun run setup   # install packages, start Postgres, create tables, add sample data
bun run dev     # web app on http://localhost:5173, API on http://localhost:4100
```

Sample accounts all use the password `precode`:

| Email | Role | Can |
|---|---|---|
| `aarav@precode.test` | Developer | Write and submit solutions |
| `neha@precode.test` | Lead | Review, approve and add projects |
| `jia@precode.test` | Admin | The same as a lead, plus leave review notes on any task |
| `sam@precode.test` | Guest | Read and comment |

## Layout

```
apps/
  server/      API, business rules and database (Bun, Hono, Drizzle, Postgres)
  web/         Web app (React, Vite)
packages/
  contracts/   Request and response types, validation, and the typed API client
  ui/          Design tokens and shared React components
infra/         Local Postgres
docs/prototype/  The original static prototype, kept as the design reference
```

Rules that keep it tidy:

- Only `apps/server` touches the database. Everything else calls the API through `@precode/contracts`.
- Each server module keeps its rules in `service.ts`. Routes only translate HTTP, and bots will do the same for chat.
- Who may do what is decided in `apps/server/src/modules/tasks/policy.ts`. The API sends the result as `can`, so clients never repeat the rules.
- Packages the desktop app will share must use `node:` APIs, not `Bun.*`, because Electron runs Node.

## Commands

| Command | What it does |
|---|---|
| `bun run test` | All tests. The server tests need Postgres running (`bun run db:up`) |
| `bun run typecheck` | Type check every package |
| `bun run build` | Production build of the web app |
| `bun run db:generate` | Create a migration after changing `apps/server/src/db/schema.ts` |
| `bun run db:migrate` | Apply migrations |
| `bun run db:reset` | **Deletes all local data**, then adds the sample data again |
| `bun run db:down` | Stop Postgres and keep its data |

Local development needs no configuration. To change a port or the database, copy `apps/server/.env.example` to `apps/server/.env`.

## Not built yet

1. `apps/cli` and `packages/workspace`: sign in, list tasks, and check a diff in GitLab CI
2. Slack, Google Chat, Google Meet and GitLab integrations, inside `apps/server`
3. `apps/desktop`, in Electron
