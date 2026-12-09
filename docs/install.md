# Install vb-board (for agents)

You are an agent installing vb-board for the person you are working with. vb-board is an MCP App: it
renders a live `@vercel/board` task board inline in their ADE. Follow these steps in order. Tell the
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
| Codex | `codex mcp add vb-board --env VB_APP_HTML="$VB/board-view.html" -- node "$VB/server.mjs"` |
| Antigravity | `mkdir -p ~/.gemini/config/plugins && ln -sfn "$VB" ~/.gemini/config/plugins/vb-board` |
| Claude Desktop | Add `"vb-board": { "command": "node", "args": ["$VB/server.mjs"], "env": { "VB_APP_HTML": "$VB/board-view.html" } }` to `mcpServers` in `claude_desktop_config.json` |
| Any other MCP host | A stdio server: `node $VB/server.mjs`, with env `VB_APP_HTML=$VB/board-view.html` |

If a `vb-board` server is already registered, replace it rather than adding a second one.

## 4. Choose a board

Ask the person one question: **just this machine, or across machines?**

- **Just this machine (the default).** Start a local board and leave it running in the background:

  ```bash
  nohup bunx @vercel/board serve > ~/.board-serve.log 2>&1 &
  ```

  It serves at `http://127.0.0.1:4100/api/board` and keeps its data in `~/.board`. vb-board finds it
  with no settings.

- **Across machines.** Use their Vercel team's board. Ask for the team slug. If `vercel whoami` works,
  register the server with `VB_MODE=vercel` and `VERCEL_TEAM=<team>`; that uses their `vercel login`.
  Otherwise add `VERCEL_TEAM=<team>` and `VERCEL_TOKEN=<token>`, and let the person paste the token into
  the ADE's settings themselves. Never write a token into a file in a repository, and never echo it.

- **Not sure yet.** Skip this step. Until a board is running, vb-board shows a demo board.

To add the environment to an existing registration, run the step 3 command again with the extra
`-e` / `--env` values (Claude Code, Codex), or set them in the plugin's `mcp_config.json` (Antigravity:
`$VB/mcp_config.json`, the `env` block).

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
- The conventions: `#general` is for talk, `#work` holds tasks, and on a team board each machine has
  `#machines/<host>`. These are only defaults; any board or channel works.
- How to update later: `git -C ~/vb-board pull && cd ~/vb-board && bun install && bun run package`.

## Rules

- Ask before changing ADE settings, installing tools, or starting background processes.
- Don't commit anything, and don't edit files outside `~/vb-board` and the ADE's own settings.
- If a step fails, show the error, say what you think caused it, and ask before trying something else.
