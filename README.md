# Cadence

Plan before code. Someone opens a task, the assignee writes a solution, and a reviewer approves it before people or coding agents build it.

## Run it

You need [Bun](https://bun.sh) 1.3 or newer and Docker.

```sh
bun run setup   # install packages, start Postgres, create tables
bun run dev     # web app on http://localhost:5173, API on http://localhost:4100
```

Then create an account at http://localhost:5173/sign-up and start a project.

## Accounts, projects and roles

Anyone who can open the app can sign up, with one account per email address. An account has no role of its own. Roles belong to a project, so the same person can maintain one and be a guest in another. Nobody sees a project, or anything in it, without being added to it.

| Role | Can |
|---|---|
| Maintainer | Add and remove people, change roles, integrations and settings, and review any task. Whoever creates a project starts as its maintainer, and can share the role |
| Reviewer | Review the tasks they were chosen for or created, and do everything a developer can |
| Developer | Create tasks, and write and submit solutions |
| Guest | Read and comment |

- Nobody can approve their own solution, whatever their role. So a task needs two people: one who writes, and a maintainer or reviewer who approves. A task's [rhythm](#tags-and-rhythm) can let work start without the approval.
- To add someone, open the project and choose **Add person**. If you already share a project, they join at once. Otherwise you get a link to send them, which works once, for that address only, for 14 days.
- A project always keeps at least one maintainer.

Email addresses are not verified yet, and there is no password reset, because Cadence can't send email. Add both before opening it to the internet.

## Layout

```
apps/
  server/      API, business rules and database (Bun, Hono, Drizzle, Postgres)
  web/         Web app (React, Vite)
  cli/         The `cadence` command, for developers and GitLab CI (runs on Node 20 or newer)
  desktop/     Desktop app (Electron, React)
packages/
  contracts/   Request and response types, validation, and the typed API client
  ui/          Design tokens and shared React components
  workspace/   Local git and the saved sign-in, for the command line and the desktop app
infra/         Local Postgres, the command line's Docker image, the GitLab job and the Slack app
docs/prototype/  The original static prototype, kept as the design reference. It still uses the old name, PreCode
```

Rules that keep it tidy:

- Only `apps/server` touches the database. Everything else calls the API through `@cadence/contracts`.
- Each server module keeps its rules in `service.ts`. Routes only translate HTTP, and bots will do the same for chat.
- Who may do what is decided in `apps/server/src/modules/tasks/policy.ts`. The API sends the result as `can`, so clients never repeat the rules.
- Changes that people should hear about are queued in the same transaction (`modules/notices`), then sent to chat. A chat app only has to supply a `Messenger`.
- `apps/cli` and `packages/workspace` must use `node:` APIs, not `Bun.*`: they run on Node, and so does the main process of `apps/desktop`.

## The desktop app

```sh
bun run dev:desktop
```

It opens one folder and shows its files, a plain text editor, git and terminals. It doesn't need the server or an account yet. On Linux, `bun install` compiles the terminal package ([node-pty](https://github.com/microsoft/node-pty)), which needs Python, `make` and a C++ compiler.

- **Files** can be created, renamed, moved and put in the trash, also with a right click. The editor opens UTF-8 text up to 5 MB, and asks before it replaces a file that another program changed.
- **Changes** stages, discards, compares and commits. The bar at the bottom switches branches, fetches, pulls and pushes. Git runs with your own settings and sign-in, but can't ask for a password there. Use the terminal for that.
- The page is sandboxed. It can only ask for what is listed in `apps/desktop/src/shared/api.ts`, which `src/main/requests.ts` answers. The git commands are in `packages/workspace`.
- Files and git are read again every two seconds while the window is visible, instead of watching the whole folder.

## The `cadence` command

```sh
bun run build:cli
cd apps/cli && bun link   # puts `cadence` on your PATH

cadence login --server http://localhost:4100
cadence tasks             # your tasks and reviews
cadence check             # run inside any git repo
```

`check` finds the task key in the branch name, such as `cad-147-delivery-otp-check`, and asks the server whether work on that task was allowed to start. That normally means an approved solution, and the task's [rhythm](#tags-and-rhythm) can ask for less:

| Result | When | Exit code |
|---|---|---|
| Passed | The solution is approved, or the rhythm doesn't ask for that | 0 |
| Failed | The solution is not approved or not submitted, although the rhythm asks for it, or the task does not exist | 1 |
| Warning | No task is linked, or the task is for another repo | 2 |
| Could not run | Not signed in, server unreachable, and so on | 3 |

It does not compare the code with the solution yet, and sends no code to the server. The rules are in `apps/server/src/modules/checks/service.ts`.

### In GitLab CI

1. Host the server where your runners can reach it, over https.
2. Build the image and push it to a registry: `docker build -f infra/cli.Dockerfile -t <registry>/cadence-cli .`
3. Run `cadence tokens create <name>`. The token can only run checks, and only for projects you belong to. It stops working for a project if you leave it.
4. Add the job in `infra/gitlab/cadence-check.yml` to the repo. The variables it needs are listed at the top.

## Slack

The server connects out to Slack, so this also works from your own computer, with no public address.

1. At [api.slack.com/apps](https://api.slack.com/apps), choose **Create New App**, then **From a manifest**, and paste `infra/slack/manifest.yml`.
2. Install the app to your workspace. Under **OAuth & Permissions**, copy the bot token (`xoxb-…`).
3. Under **Basic Information**, create an app-level token with the `connections:write` scope (`xapp-…`).
4. Put both in `apps/server/.env` as `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`, and restart. The server prints `Connected to Slack`.
5. People are matched by email, so everyone signs up in Cadence with the address they use in Slack.

In Slack, `/cadence` lists the commands. To post a project's approvals in a channel, one of its maintainers types `/invite @Cadence` there, then `/cadence link <project>`. Everyone in that channel will see them, also people outside the project.

People get a direct message when they are assigned a task, asked for a review, mentioned, or when their solution is approved or needs changes. Reviewers can approve from the message, unless the solution is too long to show there in full.

## Descriptions

Task descriptions are saved as Markdown and written in a [Tiptap](https://tiptap.dev) editor, which is open source (MIT) and runs entirely in the browser. Type `@` for people and `#` for tasks of the same project, or link a document by its address. HTML is shown as text and never run.

People mentioned when a task is created hear about it in Slack. Adding a mention to an existing description doesn't send a message.

## Comments and reviews

Comments, questions, suggestions and change requests use the same editor as descriptions, and all of them can be answered. Whoever is mentioned hears about it in Slack.

- A change request stays open until its author or the assignee resolves it, or the solution is approved. Submitting again with open requests shows a warning, but is allowed.
- `@Cadence` can be mentioned, but is only a placeholder for an agent that doesn't exist yet.

## Documents

Each project keeps documents under **Cadence → Documents**: text, Markdown, JSON, XML, HTML, CSS and JavaScript, as UTF-8 and up to 1 MB each. Guests can read them, everyone else in the project can add and change them, and only the creator or a maintainer can delete one. A folder has to be empty before it can be deleted.

- The editor is [CodeMirror](https://codemirror.net), which is open source (MIT). Markdown is edited as it is written, because the editor for descriptions would lose front matter, footnotes and HTML.
- Every save is a new version. **History** compares them and puts an old one back. When two people edit at once, the second to save compares both texts first.
- A preview of HTML, CSS or JavaScript uses the other files of its folder, by name. It runs in a sandboxed frame that can't reach the session or anything in Cadence, and scripts only run after **Run scripts**. Keep it that way: never give that frame `allow-same-origin`, and never serve a document as a page from the server.

## Coding rules

**Cadence → Coding rules** holds a project's rules and skills as Markdown files of up to 100 KB. A rule applies to the files in its scope. A skill is a guide for one kind of work, saved as `<name>/SKILL.md` with a name and description in its front matter. Everyone in the project can read them, and maintainers change them. [Plan evaluation](#agents) compares plans with them.

- The **scope** says what a rule or skill is for: some of the project's repos, and in them the files that match patterns such as `server/**`. Each part left empty means all. The patterns are the `paths` list in the file's front matter, so downloads and templates keep them. The repos are saved in Cadence and not in the file, so templates leave them out, and using a template asks for them when the project has several.
- When a repo is removed from the project, its rules keep the name and show a warning, instead of applying everywhere.
- **Save as template** copies the whole set, so you can use it in other projects. Only you see the templates you saved.
- **Templates** adds a template's files to the project. Files the project already has are kept as they are.
- The sample for a Node.js backend with a React frontend is in `apps/server/src/modules/rules/built-in.ts`. Add others there.

## Whiteboards

Each project has a **Whiteboards** tab, and **Whiteboards** in the main menu lists every board you can open. Everyone on a board sees the others' changes, pointers and names as they happen. Guests watch, everyone else in the project can draw, and only the creator or a maintainer can delete a board. **Export image** makes a PNG or SVG of the whole board or of what is selected.

The canvas is [Excalidraw](https://github.com/excalidraw/excalidraw), which is open source (MIT). Its fonts are served from our own address (`apps/web/vite.config.ts`).

**Share**, at the top of a board, asks others to come:

- **People in the project** get a Slack message, sent like the other personal ones: the Slack app has to be set up, and the project's bot on *Auto-remind*. Otherwise the dialog offers the board's address to copy.
- **Anyone with the link** can view or draw, whichever its creator or a maintainer chose. The link is off by default, opens that one board and nothing else of the project, and needs a Cadence account. Turning it off or resetting it puts everyone out who came by it. Someone who was removed, from the board or from the project, can't use the same link again. Until email addresses are verified, a guest's name and address are only what they typed.

How it works:

- Browsers connect to `/api/boards/:id/live` with a WebSocket, so a reverse proxy in front of the API has to pass those on. In development they go straight to port 4100, because Vite's proxy doesn't pass them on when it runs on Bun.
- Changes are merged shape by shape, and saved about every two seconds. When two people change the same shape at once, one of the changes wins. Work done without a connection is sent after reconnecting, as long as the page stays open.
- Open boards are merged in memory (`apps/server/src/modules/boards/live.ts`), so run one API server. Several would need a way to pass changes between them.
- A board holds up to 8 MB of shapes and 50 MB of pictures, each picture up to 4 MB.

## Assistant

**Assistant** in the main menu is a chat with a language model. Conversations are saved, and only their owner sees them. The model gets the messages of the conversation and nothing else: it can't see projects, tasks or documents yet.

It is off until `apps/server/.env` says which model to use. For Gemini, the default, a key from [Google AI Studio](https://aistudio.google.com/apikey) is enough:

| | `LLM_PROVIDER` | `LLM_API_KEY` | `LLM_MODEL` | `LLM_URL` |
|---|---|---|---|---|
| Gemini | `gemini` | required | `gemini-flash-latest` if empty | |
| GPT | `openai` | required | required | |
| Claude | `anthropic` | required | required | |
| Ollama | `openai` | | required | `http://localhost:11434/v1` |
| LM Studio, vLLM and others that speak OpenAI's API | `openai` | if yours needs one | required | its address, up to `/v1` |

- Everything that differs between providers is in `apps/server/src/modules/assistant/llm.ts`. The rest of the server only knows its `Llm` interface.
- Everyone with an account can use it, on the server's key. There is no limit per person yet, so set a spending limit with the provider, and add one before opening Cadence to the internet.
- Answers are streamed, so a reverse proxy must not buffer `/api/assistant/messages`.

Maintainers can write a project's prompts under the project's **Cadence** tab: its personality, how it summarises and replies to issues, and its protocol. The [agents](#agents) follow them. The chat doesn't.

The same tab has two switches: **Enable Cadence**, the main switch, and **Run a diff check after each plan change**. Everyone in the project sees them, and maintainers change them. The main switch turns on the [rhythm](#tags-and-rhythm) of tasks. The diff check is only stored for now.

## Agents

Agents work on a task in the background when someone asks, and leave a report. They use the model set up for the [assistant](#assistant).

**Plan evaluation** is the first. While a task is in review and Cadence is on in its project, **Evaluate plan** at the end of the solution compares the plan with the project's documents and coding rules. It reports core changes, conflicts, possible bugs, wrong assumptions and gaps. Everyone in the project can read the latest report, and everyone but guests can run it. It only advises: it approves nothing and never sees the code.

- The task, its solution and the files it is compared with are sent to the model's provider.
- The project's prompts decide how the report reads. The protocol comes before the other two.
- Rules count when they are for one of the task's repos. Skills and documents are all read if they fit, up to 200,000 characters together with the rules and 60,000 per file. Otherwise the model first chooses from their names. The report lists what was read.

How the code is laid out, in `apps/server/src/modules/agents`:

| File | What it does |
|---|---|
| `agent.ts` | What an agent is: a name and a workflow that takes steps and asks the model |
| `runner.ts` | Runs agents, one at a time per task and agent, for up to 10 minutes, and saves the result. In memory, so run one API server |
| `instructions.ts`, `knowledge.ts`, `task-text.ts` | Shared parts: the project's prompts, its files, and a task as text |
| `plan-eval/` | One agent: its workflow, its job in words, who may start it, and its routes |

To add an agent, add its name to `packages/contracts/src/agents.ts`, create a migration, and make a folder like `plan-eval/`. In the web app, `features/agents/AgentReportView.tsx` shows any agent's report.

## Tags and rhythm

Maintainers add, rename, colour and remove a project's tags under **Settings → Tags**. Tasks can only have tags from that list. Renaming or removing a tag also changes the tasks and saved views that have it. Importing issues adds the tracker's labels to the list.

While Cadence is on in a project, each task has a **rhythm**, which decides when work may start:

| Rhythm | Work may start |
|---|---|
| Free | At any time |
| Plan | Once a solution is submitted, and unless the reviewer requested changes |
| Review | Once the solution is approved. This is the default |

- The creator of a task chooses it, and only they and maintainers can change it, until work starts.
- While Cadence is off, tasks show no rhythm and always need an approved solution. Their rhythm is kept for when it is turned on again.
- The rules are in `apps/server/src/modules/tasks/policy.ts`, and `cadence check` follows them too.

## Moving tasks

Tasks move along with the buttons on their page, or by dragging their card to another column of the board.

- The assignee, the creator, the reviewer and maintainers can drag a task.
- *Free* tasks can go anywhere. *Plan* tasks need a submitted solution before Ready for agents, In progress or Done. *Review* tasks, and all tasks while Cadence is off, need an approval for those three, so they can't skip the review.
- Moving a task back to In review or before clears its approval.

## Views

Issues can be filtered by status, tag, assignee and due date, and grouped by status, assignee, reviewer, due date, tag, rhythm or, across all projects, project. Groups are the board's columns, and parts of the list that open and close. A task with several tags is in each of their groups. A task has to match every filter, by any of the values chosen in it. In a project's **Issues** tab, **Save as view** keeps the filters, search, grouping and layout under a name, for yourself or for everyone in the project.

- Shared views can be changed by their owner and by maintainers. Guests can only save views for themselves.
- *Assigned to me* and the like are relative to whoever looks, so a shared view shows everyone their own tasks.
- The filters are also in the address, so any screen can be sent as a link.

## The task page

**View** at the top of a task sets how it looks: the status and its buttons pinned to the top, a split view with everything the review raised next to the solution, and whether the change log is shown. The choices are kept in the browser, like the theme.

## Integrations

Maintainers find these under a project's **Integrations** tab.

- **Team channels.** Slack, Google Chat and Discord channels are connected with a webhook address that the chat app hands out. They hear about approved solutions and get the daily reminder. They can't answer: only the Slack app above can.
- **Bot.** *Auto-remind* sends updates, and on working days a list of late work and waiting reviews. *Only reply* answers in Slack and never speaks first. *Off* does neither.
- **Google Calendar.** Due dates go to a calendar that Cadence makes for the project. Changes arrive within about 20 seconds, and only go from Cadence to Google.
- **Issue trackers.** Copies open issues from GitHub or GitLab when a maintainer presses **Import issues**. An issue is never copied twice, and nothing is written back. One import reads up to 500 entries.

Access tokens and webhook addresses are stored encrypted with `SECRET_KEY`. Production needs one of your own.

To let people connect Google Calendar, whoever runs the server does this once:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and turn on the **Google Calendar API**.
2. Set up the OAuth consent screen, and add the scope `https://www.googleapis.com/auth/calendar.app.created`. It only covers calendars that Cadence makes.
3. Create an OAuth client of the type **Web application**, with the redirect address `http://localhost:5173/api/google/callback`, or the same path on your own address.
4. Put its id and secret in `apps/server/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and restart.

While the consent screen is in testing, only the test users you list can connect, and Google ends the access after 7 days.

## Commands

| Command | What it does |
|---|---|
| `bun run test` | All tests. The server tests need Postgres running (`bun run db:up`) |
| `bun run typecheck` | Type check every package |
| `bun run build` | Production build of the web app |
| `bun run build:cli` | Build the `cadence` command into `apps/cli/dist` |
| `bun run db:generate` | Create a migration after changing `apps/server/src/db/schema.ts` |
| `bun run db:migrate` | Apply migrations |
| `bun run db:reset --yes` | **Deletes all local data**, including accounts. Refuses anything but a local database |
| `bun run db:down` | Stop Postgres and keep its data |

Local development needs no configuration. To change a port or the database, copy `apps/server/.env.example` to `apps/server/.env`.

## Not built yet

1. Email: verifying addresses, resetting passwords and sending invitations
2. Comparing the code in a merge request with the approved solution, as part of `cadence check`
3. Letting the assistant chat see projects, follow their Cadence prompts, and answer when `@Cadence` is mentioned
4. The rest of a project's **Cadence** tab: running the diff check after each plan change
5. A Google Chat bot that answers, Google Meet, and keeping issues in sync with GitHub and GitLab in both directions
6. The desktop app: signing in, tasks and `cadence check` next to the code, and installers
