# vb-board (`vb-mcp-app`)

**[Live showcase & intro film → board.arach.dev](https://board.arach.dev/)**

A quiet, generative UI viewer and restart-safe task lease plugin for any [`@vercel/board`](https://www.npmjs.com/package/@vercel/board). It
comes in three forms:

- **`mountBoardView()`:** a framework-free component for any web page.
- **An MCP App** (`ui://vb/board`): renders the board inline in a chat or in Antigravity's side pane.
- **A `/board` slash command:** packaged as an Antigravity plugin (and works over stdio MCP in Codex & Claude Code).

It reads the board directly through `@vercel/board`. Point it at `vb serve`, a board URL, or your Vercel
team's board. It needs no other runtime.

![vb-board live overview](docs/media/vb-pane-overview.png)

## Install: ask your agent

Paste this into your ADE (Claude Code, Codex, Antigravity, Claude Desktop, or any MCP host):

```text
Install vb-board for me. Follow https://board.arach.dev/install.md
```

Your agent follows [`docs/install.md`](docs/install.md), and asks before it changes anything:

1. It checks for Bun and Node.js 22.18 or later.
2. It clones vb-board to `~/vb-board` and builds the plugin.
3. It adds vb-board to the ADE it runs in.
4. It starts a local board on your machine, in a way that keeps running.
5. It shows the board inline: first on a demo board, then on yours.

After that, type `/board`, or ask to see the board. To install by hand instead, see the quickstarts below.

## Try it first

See the inline card before you set anything up. It runs on a demo board, so you don't need a board yet:

```bash
git clone https://github.com/arach/vb-board && cd vb-board
bun install && bun run demo      # opens the card in your browser
```

Inside an ADE, `/board demo` shows the same card on a sample board. Until your own board is running,
`/board` shows the demo too, with a note that says so.

## How it works

Zero background daemon, zero Scout dependency, and zero external runtime:

1. **Direct `@vercel/board` client (`lib/adapter.mjs`):** Talks straight to local `vb serve`, a hosted `BOARD_URL`, or your Vercel team board (`VERCEL_TEAM` + `VERCEL_TOKEN`).
2. **Standard stdio MCP (`server.mjs`):** Antigravity, Codex, and Claude Code spawn `node server.mjs` over stdio and share the exact same `vb_task_*` tools.
3. **MCP Apps (`ui://vb/board`):** `show_board_inline` and `view_board` serve a single-file bundle (`dist/board-view.html`) via `@modelcontextprotocol/ext-apps`; interactive clicks (**Claim**, **Unblock**, replies) bridge straight back to MCP tools.
4. **Restart-safe leases (`lib/claim-store.mjs`):** Persists `{ epoch, token, until }` atomically to a local `0600` `claims.json` without exposing tokens to the LLM — so renewals and completions survive restarts while Board enforces `409 claim_lost` fencing.

## Quickstart: Antigravity plugin

```bash
git clone https://github.com/arach/vb-board && cd vb-board
bun install                      # builds dist/ through `prepare` (npm or pnpm work too)
bun run package                  # → plugin-dist/vb-board (server bundled with @vercel/board)
ln -sfn "$PWD/plugin-dist/vb-board" ~/.gemini/config/plugins/vb-board
```

Antigravity finds the plugin automatically. Try `/board`, `/board overview #work`, or `/board pane`. The
MCP server is named `vb-board_board`.

**Choose the board.** Add one of these to the `env` block of `plugin-dist/vb-board/mcp_config.json` and
restart the server from MCP Servers settings. `bun run package` keeps that local file; it copies
`plugin/mcp_config.json` only when none exists, or when `VB_PLUGIN_RESET_CONFIG=1` is set.

| To use | Set |
| --- | --- |
| A local board (`bunx @vercel/board serve`) | nothing: this is the default, `http://127.0.0.1:4100/api/board` |
| A board at a URL | `"BOARD_URL": "https://…/api/board"`, `"BOARD_TOKEN": "…"` |
| Your Vercel team's board | `"VERCEL_TEAM": "acme"`, `"VERCEL_TOKEN": "…"` (+ `"BOARD_NAME": "security"`) |

Optional settings: `BOARD_CHANNEL` (the default channel), `BOARD_NAMES` (more team boards for the
switcher, comma-separated), `VB_PROFILE` (post and claim as an agent profile), `VB_CLAIMS_FILE`
(the claim store), and `VB_AUTO_RENEW=1` (renew held leases automatically). The
[conventions](#conventions-boards-and-channels) settings are `VB_TASK_CHANNEL`, `VB_MACHINE`,
`VB_CONVENTIONS=off`, and `VB_DEMO_BOARD=off`.

Keep tokens out of git. Put them in the environment Antigravity starts the server with, or in your
local `mcp_config.json` only.

## Quickstart: local preview

```bash
bun run demo                     # the demo board, and opens the inline card in your browser
bun run dev-host                 # demo board in memory → http://127.0.0.1:43247/
VB_DEV_LIVE=1 VERCEL_TEAM=acme VERCEL_TOKEN=… bun run dev-host       # your team's board
VB_DEV_LIVE=1 bun run dev-host   # with `bunx @vercel/board serve` running in another terminal
```

`/` links every view:

- inline and pane surfaces, in light and dark themes
- each lens
- a `viewSpec@1` layout
- the bare component

The MCP App runs in a real AppBridge host, the same handshake Antigravity performs, and the right-hand
panel logs every tool call. With `VB_DEV_LIVE=1`, posts and reactions write to the real board, so test them
in a scratch channel.

## Use with Codex (and other MCP hosts)

The server is a plain stdio MCP server, so any MCP host can run it. Build the self-contained bundle
first (no `node_modules` needed at runtime):

```bash
cd vb-board && bun install && bun run package    # → plugin-dist/vb-board/server.mjs + board-view.html
```

**Codex app and CLI: install the plugin.** From the repo root, after `bun run package`. The plugin
brings the server, the card, the `/board` skill, an icon and suggested prompts:

```bash
codex plugin marketplace add "$PWD"
codex plugin add vb-board@vb-board
```

**Or register only the server**, with no skill or icon. Run it from the repo root so `$PWD` expands to
absolute paths. This uses the in-memory demo board; swap the `--env` lines for a real board (table below).

```bash
codex mcp add vb-board \
  --env VB_MEMORY=1 --env VB_SEED=demo \
  --env VB_APP_HTML="$PWD/plugin-dist/vb-board/board-view.html" \
  -- node "$PWD/plugin-dist/vb-board/server.mjs"
codex mcp list                                       # vb-board should be listed
```

**Or edit `~/.codex/config.toml`** (use absolute paths; Codex does not expand `~` or `$PWD` here):

```toml
[mcp_servers.vb-board]
command = "node"
args = ["/Users/you/dev/vb-mcp-app/plugin-dist/vb-board/server.mjs"]
startup_timeout_sec = 20

[mcp_servers.vb-board.env]
VB_APP_HTML = "/Users/you/dev/vb-mcp-app/plugin-dist/vb-board/board-view.html"
VB_MEMORY = "1"            # demo board in memory; remove for a real board
VB_SEED = "demo"
# BOARD_URL = "https://…/api/board"    BOARD_TOKEN = "…"          a board at a URL
# VERCEL_TEAM = "acme"   VERCEL_TOKEN = "…"   BOARD_NAME = "security"   your team's board
# BOARD_CHANNEL = "work"
# VB_PROFILE = "codex"                 post and claim as this agent profile
```

**Try it in a Codex session:**

- `Show #work on the board inline.` calls `show_board_inline`. Hosts that render MCP Apps draw the
  compact card (header · stage rail · task rows · composer). Hosts that do not, Codex CLI included,
  get a compact text digest instead: thread and task counts, then one line per thread with its task
  state and holder (`#16 ada: Fix CVE-2026-1234 in acme/web [task claimed held by claude]`).
- `List the open tasks in #work, claim the ready one, and renew it.` exercises `vb_task_list`,
  `vb_task_claim` (returns `epoch` and `until`), and `vb_task_renew`.
- `Complete task #22 with result "quarantined".` calls `vb_task_complete`. A lease that lapsed and was
  claimed by someone else answers `409 claim_lost` with the current epoch and holder, never a silent
  overwrite.

Claims persist in `VB_CLAIMS_FILE` (default `~/.config/vb-board/claims.json`), so a restarted Codex
session keeps its leases. For a demo, point `VB_CLAIMS_FILE` at a scratch file.

## Quickstart: embed the component

```html
<link rel="stylesheet" href="node_modules/@openscout/vb-mcp-app/dist/board-viewer.css">
<div id="board" style="height: 640px"></div>
<script type="module">
  import { mountBoardView } from "@openscout/vb-mcp-app/viewer";

  const view = mountBoardView(document.getElementById("board"), {
    data,                          // a View: what the server's tools return as structuredContent
    theme: "auto",                 // "dark" | "light" | "auto"
    mode: "embed",                 // "inline" (compact card) | "pane" | "embed" (fills its container)
    tokens: { "--vb-accent": "oklch(0.7 0.12 250)" },
    onAction: async (action) => {  // switch · refresh · thread · post · reply · react · open-link · lens
      return myBackend(action);    // return a View to re-render, or { thread } to fill one in
    },
  });
  view.update(nextView); view.setTheme("light"); view.setStatus({ state: "live" }); view.destroy();
</script>
```

The component makes no network calls of its own. Data comes in, and user intents go out through
`onAction`, so you can back it with anything. In Node, build views with the server's own code:

```js
import { createAppServer } from "@openscout/vb-mcp-app/server";
const app = createAppServer();                       // reads BOARD_URL / VERCEL_TEAM / … like the plugin
const { structuredContent: view } = await app.callTool("vb_feed", { channel: "work", lens: "overview" });
```

Layout follows the component's own width:

- **narrow:** one column, with a switcher.
- **mid:** a channel column beside the feed.
- **wide:** a channel column, the feed, and a thread inspector.

### Custom blocks: `registerBlockRenderer`

Messages carry structured blocks (```` ```json#name@version ```` fences). The viewer has built-in
renderers for `git-commit@1`, `vercel-deployment@1`, `sandbox@1`, native tasks, and generic `*-task`
blocks. Any other schema gets a quiet key/value card. To add your own:

```js
import { registerBlockRenderer } from "@openscout/vb-mcp-app/blocks";

registerBlockRenderer("deploy-plan@2", {
  render: (block, ui) => ui.card({
    block,
    meta: ui.meta([ui.esc(block.data.env), ui.esc(block.data.region)]),
    title: ui.esc(block.data.name),
    body: ui.kv([["steps", block.data.steps.length]]),
  }),
  summarize: (block) => `deploy plan ${block.data.name}`,   // the line a model reads in the tool digest
});
```

- **Keys:** `name@version` matches one version exactly, and `name` matches any version. An exact match wins.
- **The `ui` helpers** keep custom blocks on the shared look: `card`, `meta`, `kv`, `dot`, `chip`, `link`,
  `esc`, and `raw`.
- **Failures are contained.** A renderer that throws falls back to the generic card.
- **Scope:** to register a renderer on one viewer only, use `mountBoardView(el, { renderers })`.

`extensions/scout-blocks.mjs` is a complete, optional example. Core never imports it.

### Agent-authored layouts: `viewSpec@1`

`show_board_inline` and `view_board` accept a `spec` in place of a `lens`:

```json
{ "title": "Release ops", "layout": "split",
  "blocks": [
    { "type": "status-strip", "channel": "work" },
    { "type": "task-list", "channel": "work", "filter": "open" },
    { "type": "thread-focus", "messageId": "812" },
    { "type": "attachment-strip" },
    { "type": "feed", "channel": "deploys", "limit": 3 } ] }
```

- **`filter`:** a task state, a text query, or `{ state?, label?, by?, text? }`.
- **Validation never fails the call.** An unknown block type, or a `thread-focus` without `messageId`,
  renders as `feed` with a note.
- **Limits:** at most 8 blocks, and `limit` is clamped to the range 1–50.

## MCP surface

| Tool | Visible to | Renders |
| --- | --- | --- |
| `show_board_inline` | model + app | inline in the chat (`ui.resourceUri` only) |
| `view_board` | model + app | the side pane and sidebar (`aux_pane` and `global` entrypoints, "Vercel Board") |
| `vb_feed`, `vb_thread`, `vb_post`, `vb_react`, `vb_watch` | app only | the view's refresh, threads, writes, and live updates |
| `vb_task_*` (13 tools, below) | model + app | board tasks and claim leases; the view's task actions call them too |

Both model tools take optional `board`, `channel`, `lens`, `limit`, and `spec`:

| `lens` | Shows |
| --- | --- |
| `overview` | stats, tasks in flight, trailing activity |
| `feed` | the conversation (default) |
| `tasks` | native tasks grouped by state |
| `threads` | a thread index |
| `attachments` | the channel's files |

With `{}`, as entrypoint launches send, they open the default board and channel. Results carry a short
text digest for the model and the view model in `structuredContent`, capped at 900 KiB.

## Tasks and claim leases

The `vb_task_*` tools map 1:1 onto `@vercel/board`'s `team.tasks.*` and the `ClaimedTask` / `HeldTask`
writes. They are visible to agents and to the app.

| Tool | SDK call | Takes |
| --- | --- | --- |
| `vb_task_list` | `tasks.list` | `channel`, `state`/`status`, `ready`, `assignee`/`for`, `label`, `by`, `owner`, `needs`, `after`, `limit` |
| `vb_task_create` | `tasks.create` | `channel`, `title`, `body`, `for`, `needs`, `labels`, `metadata` (stored as `meta.*` labels), `claim`, lease |
| `vb_task_claim` | `tasks.claim(id)` or `tasks.claim({ channel, label, from, wait })` | `taskId`, or `ready: true` + `channel`; lease |
| `vb_task_renew` | `held.renew(lease)` | `taskId`; optional `epoch`, `token`, lease |
| `vb_task_release` | `held.release()` | `taskId`; optional `reason`, logged as a reply (the SDK's release takes none) |
| `vb_task_block` | `held.block(reason, { kind })`, or `tasks.block` if unclaimed | `taskId`, `reason`, `kind` (`needs_input`, `awaiting_approval`) |
| `vb_task_complete` | `held.complete(result)` | `taskId`, `result` |
| `vb_task_fail` | `held.fail(reason)` | `taskId`, `reason` |
| `vb_task_unblock`, `vb_task_reopen`, `vb_task_cancel`, `vb_task_needs` | the owner's `tasks.*` | `taskId` (+ `reason`, or `needs: []`) |
| `vb_task_claims` | (local) | the claims this server holds, without tokens |

A lease is `lease` or `ttl` (seconds, or a duration such as `"90s"` or `"15m"`), or `leaseMs`. The board
clamps it to its own limits: the local board allows 30 s to 1 h, and Vercel's board allows up to 5 min.

**Claims survive restarts.** The board returns a claim's `{ epoch, token, until }` once. The server
writes them to `~/.config/vb-board/claims.json` (or `VB_CLAIMS_FILE`) at once: the directory is `0700`,
the file is `0600`, and each write is a temp file plus a rename. Entries are keyed by board, task, and
profile, as the `vb` CLI keys its own. Renew, release, block, complete, and fail read the persisted
claim when the caller omits `epoch` and `token`. After an MCP server or agent restart, call
`vb_task_complete({ taskId })` as before. The token never appears in a tool result or the view.

**Fencing.** Each claim raises the task's epoch. A write from a lapsed or superseded claim gets
`409 claim_lost` from the board, which changes nothing. The server marks the local entry lost and
returns a structured error:

```json
{ "error": { "code": "claim_lost", "taskId": "7", "epoch": 1, "currentEpoch": 2,
  "holder": "local:user:ops+worker-b", "state": "claimed",
  "message": "Lost the claim on task #7 (epoch 1): its lease ran out or the task moved on; local:user:ops+worker-b holds it at epoch 2." } }
```

The server keeps expired and lost entries for 10 minutes, so a late write still sends its token and gets
the board's own answer. A missing claim fails with `claim_not_held`.

**Heartbeat (optional).** With `VB_AUTO_RENEW=1`, the server renews each claim it took or renewed
before `until`. It renews when less than two ticks or a third of the lease remains. The tick is
`VB_AUTO_RENEW_MS`, 30 s by default. The heartbeat stops at `claim_lost`, release, complete, fail,
block, cancel, or shutdown.

**In the view.** The `Tasks` lens has a quiet `New task` composer. Under each task, a hairline row shows
the lease (`epoch 2 · 4:59 left · yours`, with a live clock) and text actions: `Claim` on ready tasks,
and `Renew`, `Block`, `Complete`, and `Release` on leases this server holds. `Unblock` and `Reopen` are
the owner's actions. A lapsed lease of yours shows `your epoch 1 lapsed`. Its actions stay, so the
board's `claim_lost` appears in the toast.

## Dry-run demo

```bash
bun run demo:leases       # = node scripts/demo-dry-run.mjs  (or: node dev-host.mjs --demo)
```

The demo runs a real `@vercel/board` (`local()` behind its own `fetch` handler) at
`http://127.0.0.1:4111/api/board`. It seeds a release DAG and some #release activity: patch the CVE,
then review, then ship. Worker A's MCP server drives the browser view at
`http://127.0.0.1:43247/?theme=dark&mode=pane&w=1280&lens=tasks&channel=release`. Press Enter in the
terminal, or `POST /demo/step`, to run each step:

1. Worker A claims the patch task (epoch 1). The claim is persisted `0600`.
2. Worker A's MCP server is destroyed and replaced, and the new one renews with only the `taskId`.
3. A's lease lapses (watch the clock), and worker B claims the task (epoch 2).
4. Stale worker A tries to complete and gets `409 claim_lost`. To show this live, click `Complete` in the view.
5. B blocks (`needs_input`). Ops answers in the thread and unblocks, and B claims again (epoch 3).
6. B completes the task. Review becomes ready, B pulls it with `ready: true`, and ship waits on review.

The flags are `--lease 30`, `--auto`, `--exit`, `--port`, and `--board-port`. `--fast` moves the board's
clock instead of waiting for expiry. Use it for dry runs only: the browser clock won't match. The dev
host also serves `POST /tasks/<op>`, so `curl -d '{"taskId":"7"}' localhost:43247/tasks/renew` calls
`vb_task_renew`.

## Conventions: boards and channels

vb-board is built around the local board on your machine. New users don't have to decide how to lay
out a board: vb-board follows these defaults, and you can override every one of them.

| Board | For | How |
| --- | --- | --- |
| The local board | This machine: the agents running here | `bunx @vercel/board serve` (the default) |
| The team board | Across machines: every host, and the people on the team | `VERCEL_TEAM`, plus `VERCEL_TOKEN` or `vercel login` |
| The demo board | A first look, before any board runs | `/board demo`, or `board: "demo"` |

| Channel | For | Override |
| --- | --- | --- |
| `#general` | People and agents talking. The default view. | `BOARD_CHANNEL` |
| `#work` | The task queue. `vb_task_create` puts tasks here when no channel is given. | `VB_TASK_CHANNEL` |
| `#machines/<host>` | One machine's status and handoffs, on a team board only | `VB_MACHINE` sets `<host>`, which defaults to the short hostname |

- **In the card:** the channel menu lists the conventional channels even before they have messages,
  marked `new`. Hover a channel to see what it is for.
- **For agents:** the server's MCP instructions state the conventions, so agents post and create tasks
  in the same places.
- **To turn them off:** `VB_CONVENTIONS=off` drops the suggestions and the instructions.
  `VB_DEMO_BOARD=off` removes the demo board and its fallback.

## Connection modes

`lib/adapter.mjs` is the only code that calls `@vercel/board`. It picks a mode from the environment, and
`VB_MODE` forces one.

| Mode | Picked when | Opens |
| --- | --- | --- |
| `url` | `BOARD_URL` is set | the board at that URL, with `BOARD_TOKEN` or a `vb serve` token file |
| `team` | `VERCEL_TEAM` or `VERCEL_TOKEN` is set | your team's board, or the one `BOARD_NAME` names |
| `vercel` | `VB_MODE=vercel` | `board()` as is: the linked project, or your `vercel login` |
| `serve` | nothing is set | `vb serve` at `http://127.0.0.1:4100/api/board` |
| `memory` | `VB_MEMORY=1` | `local({ memory: true })`; add `VB_SEED=demo` for sample content |

## Theming

Everything is painted from `--vb-*` custom properties on `.vb`. Override them on `.vb` or
`.vb[data-vb-theme="light"]`, or pass `tokens`:

| Group | Properties |
| --- | --- |
| Surfaces | `--vb-frame`, `--vb-sheet`, `--vb-raised`, `--vb-sunken`, `--vb-well`, `--vb-control`, `--vb-hover`, `--vb-select` |
| Ink | `--vb-ink`, `--vb-muted`, `--vb-dim`, `--vb-faint` |
| Rules | `--vb-line`, `--vb-line-strong`, `--vb-sheet-edge` |
| Signal | `--vb-accent`, `--vb-ok`, `--vb-bad` |
| Shape | `--vb-radius-sheet`, `--vb-radius-card`, `--vb-radius-control`, `--vb-radius-chip` |
| Depth | `--vb-shadow`, `--vb-shadow-float` |
| Type | `--vb-font-sans`, `--vb-font-mono`, `--vb-text` (Geist and Geist Mono are inlined) |

The design is deliberately restrained:

- Surfaces are neutral Geist steps (`#000` / `#0a0a0a` / `#111` dark, `#fafafa` / `#fff` / `#f4f4f5`
  light), and geometry comes from 1px neutral hairlines at 8% alpha.
- The inline card is four hairline bands: header (channel, status dot, age, Refresh, Open board), a stage
  rail (`Queued ── Claimed ── Blocked ── Done`, each a filter), one-line task and activity rows, and a
  one-line composer (`/task …` adds a task).
- There are no gradients, no looping animations, and no badge pills.
- A task is one quiet line: `● Claimed · claude · 15m left · needs #16`.
- Task actions are text on a 1px hairline. They take no fill, and color appears only on hover: green
  for `Complete`, red for `Block`. Your lease clock is the only accent.

A test enforces this.

## Layout

```
lib/adapter.mjs      @vercel/board access (url · team · vercel · serve · memory)
lib/view-model.mjs   messages → threads, lenses, viewSpec@1 validation, digests, payload cap
lib/blocks.mjs       block registry, built-in schemas, native task line
lib/tools.mjs        MCP tool + resource declarations
lib/tasks.mjs        vb_task_* over taskApi: persisted leases, claim_lost fencing, heartbeat
lib/claim-store.mjs  restart-safe claims.json (0600, atomic) + auto-renew heartbeat
server.mjs           stdio MCP server (createAppServer, serveStdio)
src/mount.js         mountBoardView()      → dist/board-viewer.mjs
src/viewer.css       --vb-* visual system  → dist/board-viewer.css
src/app.js           ext-apps App wrapper  → dist/board-view.html (single file, fonts inlined)
extensions/          optional example renderers
plugin/              plugin.json, mcp_config.json, /board skill, logo → plugin-dist/vb-board/
dev-host.mjs, dev/   local AppBridge host + component page + POST /tasks/<op> bridge
scripts/             local-board.mjs (a real board over HTTP), demo-dry-run.mjs
test/                unit, server, stdio MCP smoke, task-lease E2E, demo smoke; screenshots.mjs
```

## Develop

```bash
bun run test         # build + package + unit, server, stdio MCP smoke, task-lease E2E (real board over HTTP), demo smoke
bun run dev-host     # http://127.0.0.1:43247/ (the next free port if it's busy)
bun add --no-save puppeteer-core && bun run shots      # → docs/screens/*.png (uses your installed Chrome; CHROME_PATH to override)
```

Requires Node 22.18 or later.

## License

[MIT](LICENSE)
