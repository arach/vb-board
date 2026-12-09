import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppServer } from "../server.mjs";
import { conventions, machineName, withConventionalChannels } from "../lib/conventions.mjs";

// A board URL nothing listens on, so the real board is unreachable.
const env = { BOARD_URL: "http://127.0.0.1:9/api/board", BOARD_TOKEN: "x", VB_CLAIMS_FILE: join(mkdtempSync(join(tmpdir(), "vb-demo-")), "claims.json") };
const call = (app, name, args = {}) => app.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }).then((r) => r.result);

test("no reachable board: the inline card falls back to the demo board and says why", async () => {
  const app = createAppServer({ env });
  const r = await call(app, "show_board_inline", { lens: "overview" });
  assert.ok(!r.isError, r.content?.[0]?.text);
  const v = r.structuredContent;
  assert.equal(v.board.name, "demo");
  assert.equal(v.source.label, "Demo board");
  assert.equal(v.request.board, "demo"); // the view's own follow-up calls stay on the demo
  assert.equal(v.channel, "work"); // the demo opens on its task queue
  assert.match(v.notes[0], /demo board/);
  assert.ok(v.threads.length > 0);
});

test("board: demo opens the demo explicitly; a named real board that is down still errors", async () => {
  const app = createAppServer({ env });
  assert.equal((await call(app, "show_board_inline", { board: "demo" })).structuredContent.board.name, "demo");
  const down = await call(app, "show_board_inline", { board: "default" });
  assert.equal(down.isError, true);
});

test("VB_DEMO_BOARD=off: no demo board and no fallback", async () => {
  const app = createAppServer({ env: { ...env, VB_DEMO_BOARD: "off" } });
  assert.equal((await call(app, "show_board_inline", {})).isError, true);
});

test("vb_task_create with no channel goes to #work on the demo board", async () => {
  const app = createAppServer({ env });
  const r = await call(app, "vb_task_create", { board: "demo", title: "Try the conventions" });
  assert.ok(!r.isError, r.content?.[0]?.text);
  const listed = await call(app, "vb_task_list", { board: "demo", channel: "work", state: "all" });
  assert.match(JSON.stringify(listed.structuredContent), /Try the conventions/);
});

test("conventions: local vs team boards, overrides, and suggested channels", () => {
  assert.deepEqual(conventions("serve", {}).channels.map((c) => c.path), ["general", "work"]);
  const team = conventions("team", { VB_MACHINE: "Studio M4.local" });
  assert.equal(team.scope, "across machines");
  assert.equal(team.machineChannel, "machines/studio-m4");
  assert.equal(conventions("serve", { VB_TASK_CHANNEL: "queue" }).taskChannel, "queue");
  assert.deepEqual(conventions("team", { VB_CONVENTIONS: "off" }).channels, []);
  assert.equal(machineName({ VB_MACHINE: "air.local" }), "air");
  const chans = withConventionalChannels([{ path: "general", threads: 3 }, { path: "deploys" }], "team", { VB_MACHINE: "air" });
  assert.deepEqual(chans.map((c) => [c.path, Boolean(c.suggested)]), [["general", false], ["deploys", false], ["work", true], ["machines/air", true]]);
  assert.equal(chans[0].purpose, "people and agents talking");
});

test("initialize instructions carry the conventions and the demo board", async () => {
  const app = createAppServer({ env });
  const r = await app.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  assert.match(r.result.instructions, /#work \(the task queue\)/);
  assert.match(r.result.instructions, /board: "demo"/);
});
