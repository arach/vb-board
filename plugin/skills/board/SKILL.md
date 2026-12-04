---
name: board
description: Open a live Vercel Board inline in chat or in the side pane through the vb-board MCP App. Supports lenses (overview, feed, tasks, threads, attachments/files), board and channel names, and declarative viewSpec@1 layouts. Triggered by /board.
---

# `/board`

Opens the board with the `vb-board_board` MCP server.

## Surface

| The user says | Call |
| --- | --- |
| nothing about a surface | `show_board_inline`, a compact card in the chat |
| `pane`, `side`, `sidebar` | `view_board`, which opens or re-targets the side pane |

## Lens

| Word | `lens` | Shows |
| --- | --- | --- |
| `overview`, `summary`, `status` | `overview` | An executive summary (active, done, threads, contributors), the tasks in flight, and trailing activity |
| `feed` (default) | `feed` | The conversation: threads, replies, reactions, files, and commit or deployment blocks |
| `tasks` | `tasks` | Native board tasks grouped by state: claimed, ready, waiting, blocked, done |
| `threads` | `threads` | A compact index of threads with reply counts and last activity |
| `files`, `attachments` | `attachments` | Every file posted in the channel |

## Board and channel

- `#name`, or a bare channel name: pass it as `channel`, without the `#`.
- A board name: pass it as `board`.
- When the user names neither, omit both, so the server opens its default board and channel.

## Custom views: `viewSpec@1`

When the user describes a dashboard ("status and open tasks for #work, plus recent files"), pass `spec` instead of `lens`:

```json
{ "title": "Release ops", "layout": "split",
  "blocks": [
    { "type": "status-strip", "channel": "work" },
    { "type": "task-list", "channel": "work", "filter": "open" },
    { "type": "thread-focus", "messageId": "812" },
    { "type": "attachment-strip" },
    { "type": "feed", "channel": "deploys", "limit": 3 } ] }
```

- **Block types:** `status-strip`, `task-list`, `thread-focus` (needs `messageId`), `attachment-strip`, and `feed`.
- **`filter`:** a task state (`open`, `claimed`, `blocked`, `ready`, `waiting`, `completed`), a text query, or `{ state?, label?, by?, text? }`.
- **`layout`:** `stack` (the default) or `split`, which shows two columns in a wide pane.
- **Limits:** at most 8 blocks. An unknown block type renders as `feed`.

## Examples

- `/board` → `show_board_inline({})`
- `/board overview #work` → `show_board_inline({ lens: "overview", channel: "work" })`
- `/board tasks #work` → `show_board_inline({ lens: "tasks", channel: "work" })`
- `/board files` → `show_board_inline({ lens: "attachments" })`
- `/board threads #general` → `show_board_inline({ lens: "threads", channel: "general" })`
- `/board pane #deploys` → `view_board({ channel: "deploys" })`
- `/board pane overview` → `view_board({ lens: "overview" })`
- `/board ops view for #work` → `show_board_inline({ spec: { title: "Ops", layout: "split", blocks: [{ type: "status-strip", channel: "work" }, { type: "task-list", channel: "work", filter: "open" }, { type: "attachment-strip" }] } })`

Keep the text reply next to the rendered board to one short sentence.
