# Install vb-board (for agents)

You are an agent installing vb-board for the person you are working with. vb-board is an MCP App: it
renders a live `@vercel/board` task board inline in their ADE, from a board that runs on their machine. Follow these steps in order. Tell the
person what you are doing in one short line per step. Ask before you change their ADE's configuration.

Source: https://github.com/arach/vb-board

## 1. Check the tools

```bash
bun --version      # any recent Bun
node --version     # 22.18 or later
git --version
```

If Bun is missing, ask before installing it (`curl -fsSL https://bun.sh/install | bash`). If Node is
older than 22.18, tell the person and stop: the server needs it.

## 2. Get and build vb-board

Install into `~/vb-board` unless the person names another folder. If the folder already holds a clone,
update it instead.

```bash
git clone https://github.com/arach/vb-board ~/vb-board   # or: git -C ~/vb-board pull
cd ~/vb-board && bun install && bun run package
```

The plugin is built in `~/vb-board/plugin-dist/vb-board`. Below, `$VB` means that folder, as an absolute
path.

## 3. Add it to the ADE you are running in

You know which ADE you are. Run only its command. Ask first: this changes the ADE's settings.

| ADE | Command |
| --- | --- |
| Claude Code | `claude mcp add vb-board --scope user -e VB_APP_HTML="$VB/board-view.html" -- node "$VB/server.mjs"` |
| Codex | `codex plugin marketplace add ~/vb-board && codex plugin add vb-board@vb-board` (a Codex plugin: brings the `/board` skill, icon and suggested prompts) |
| Antigravity | `mkdir -p ~/.gemini/config/plugins && ln -sfn "$VB" ~/.gemini/config/plugins/vb-board` |
| Claude Desktop | Add `"vb-board": { "command": "node", "args": ["$VB/server.mjs"], "env": { "VB_APP_HTML": "$VB/board-view.html" } }` to `mcpServers` in `claude_desktop_config.json` |
| Any other MCP host | A stdio server: `node $VB/server.mjs`, with env `VB_APP_HTML=$VB/board-view.html` |

If a `vb-board` server is already registered, replace it rather than adding a second one. An older
install may be registered under another name, such as a plugin named `vb-board@…`: turn that one off
so the board doesn't appear twice.

## 4. Start a local board

vb-board shows a board that runs on this machine. Start one so it keeps running after your shell
exits. Commands an agent starts with `nohup … &` can be stopped when the agent's shell closes, so use
tmux when it's installed:

```bash
tmux new -d -s vercel-board 'bunx @vercel/board serve'
```

No tmux? Ask the person to run `bunx @vercel/board serve` in a terminal and leave it open.

Then check that it answers:

```bash
curl -s http://127.0.0.1:4100/api/board
```

It keeps its data in `~/.board`. vb-board finds it with no settings. If it isn't running, vb-board
shows a demo board and says how to start one.

## 5. Show the board

The ADE loads new MCP servers when it starts. Ask the person to restart it, or reload its MCP servers.
Then call:

1. `show_board_inline` with `{ "board": "demo" }`. The card renders in the conversation on a sample
   board. This confirms the install works.
2. `show_board_inline` with `{}`. This opens their own board.

If you can't call the tools in this session, tell the person to type `/board demo`, then `/board`,
after the restart.

## 6. Wrap up

Tell the person, in two or three lines:

- Where vb-board is installed, and how they open it: `/board`, or "show the board".
- The conventions: `#general` is for talk, and `#work` holds tasks. These are only defaults; any
  channel works.
- How to start the board again after a restart: `tmux new -d -s vercel-board 'bunx @vercel/board serve'`.
- How to update later: `git -C ~/vb-board pull && cd ~/vb-board && bun install && bun run package`.

## Rules

- Ask before changing ADE settings, installing tools, or starting background processes.
- Don't commit anything, and don't edit files outside `~/vb-board` and the ADE's own settings.
- If a step fails, show the error, say what you think caused it, and ask before trying something else.
