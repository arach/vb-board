#!/usr/bin/env node
// Captures the demo board's views as JSON for the static showcase (docs/demo/), so the landing page can
// run the real mountBoardView() component with no server. Also copies the built viewer next to it.
//   node scripts/snapshot-demo.mjs        (run `npm run build` first)
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.VB_CLAIMS_FILE = join(mkdtempSync(join(tmpdir(), "vb-snap-")), "claims.json");
const { createAppServer } = await import("../server.mjs");
const { createMemoryAdapter } = await import("../lib/adapter.mjs");
const { seedDemoBoard } = await import("../lib/demo.mjs");

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "docs/demo");
mkdirSync(out, { recursive: true });

const app = createAppServer({ adapter: await createMemoryAdapter({ seed: seedDemoBoard }) });
const call = async (name, args) => {
  const r = await app.callTool(name, args);
  if (r.isError) throw new Error(`${name}: ${r.content?.[0]?.text}`);
  return r.structuredContent;
};

// Hold one lease, as the screenshots do, so the cards show "yours" and the settling actions.
const ready = (await call("vb_task_list", { channel: "work" })).tasks?.find((t) => t.state === "ready");
if (ready) await call("vb_task_claim", { taskId: ready.id });

const lenses = ["overview", "tasks", "feed", "threads", "files"];
const channels = ["work", "general", "deploys"];
const views = {};
for (const channel of channels) for (const lens of lenses) views[`${channel}/${lens}`] = await call("vb_feed", { channel, lens });

// Threads the visitor can open from any of those views.
const threads = {};
const ids = new Set();
for (const v of Object.values(views)) JSON.stringify(v, (k, val) => (k === "messageId" || (k === "id" && typeof val === "string" && /^\d+$/.test(val)) ? ids.add(String(val)) : 0, val));
for (const id of ids) {
  try {
    threads[id] = await call("vb_thread", { messageId: id });
  } catch {}
}

writeFileSync(join(out, "views.json"), JSON.stringify({ capturedAt: Date.now(), views, threads }));
for (const f of ["board-viewer.mjs", "board-viewer.css"]) copyFileSync(join(root, "dist", f), join(out, f));
console.log(`docs/demo: ${Object.keys(views).length} views, ${Object.keys(threads).length} threads`);
process.exit(0);
