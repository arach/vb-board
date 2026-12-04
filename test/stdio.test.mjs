// End-to-end over stdio JSON-RPC: spawns the real server (and the bundled plugin server)
// against an in-memory @vercel/board seeded with demo content.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const servers = [["source", `${root}server.mjs`], ["plugin bundle", `${root}plugin-dist/vb-board/server.mjs`]];

function client(entry) {
  const child = spawn(process.execPath, [entry], {
    env: { PATH: process.env.PATH, VB_MEMORY: "1", VB_SEED: "demo", VB_APP_HTML: `${root}dist/board-view.html` },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  const waiting = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const msg = JSON.parse(line);
      waiting.get(msg.id)?.(msg);
    }
  });
  let id = 0;
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      const t = setTimeout(() => reject(new Error(`timeout ${method}`)), 15000);
      waiting.set(n, (m) => (clearTimeout(t), resolve(m)));
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
    });
  return { call, close: () => child.kill() };
}

for (const [name, entry] of servers) {
  test(`stdio smoke: ${name}`, { skip: !existsSync(entry) && "not packaged" }, async () => {
    const c = client(entry);
    try {
      const init = await c.call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "0" } });
      assert.equal(init.result.serverInfo.name, "vb-mcp-app");
      const tools = (await c.call("tools/list")).result.tools.map((t) => t.name);
      assert.equal(tools.length, 7);
      const res = (await c.call("resources/read", { uri: "ui://vb/board" })).result.contents[0];
      assert.equal(res.mimeType, "text/html;profile=mcp-app");
      const inline = (await c.call("tools/call", { name: "show_board_inline", arguments: {} })).result;
      assert.ok(!inline.isError, inline.content?.[0]?.text);
      assert.equal(inline.structuredContent.channel, "general");
      const pane = (await c.call("tools/call", { name: "view_board", arguments: { channel: "work", lens: "tasks" } })).result;
      assert.equal(pane.structuredContent.tasks.counts.open, 4);
      const spec = (await c.call("tools/call", { name: "show_board_inline", arguments: { spec: { blocks: [{ type: "status-strip" }, { type: "nope" }] } } })).result;
      assert.deepEqual(spec.structuredContent.sections.map((s) => s.type), ["status-strip", "feed"]);
      const post = (await c.call("tools/call", { name: "vb_post", arguments: { channel: "general", text: "smoke" } })).result;
      assert.ok(post.structuredContent.threads.some((t) => t.text === "smoke"));
      assert.equal((await c.call("bogus/method")).error.code, -32601);
    } finally {
      c.close();
    }
  });
}
