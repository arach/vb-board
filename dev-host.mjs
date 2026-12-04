#!/usr/bin/env node
// Local dev host on :43247 (override with VB_DEV_PORT). Open / for an index of views.
//   /                 the MCP App in a real AppBridge host: ?theme=dark|light &mode=pane &lens= &channel= &spec=<json> &w=640
//   /component        mountBoardView() on a plain page (no MCP): ?theme= &mode=embed|inline &lens= &channel=
// Board: in-memory demo by default; VB_DEV_LIVE=1 uses the environment (BOARD_URL, VERCEL_TEAM, vb serve).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { createAppServer } from "./server.mjs";
import { createMemoryAdapter } from "./lib/adapter.mjs";
import { seedDemoBoard } from "./lib/demo.mjs";

const PORT = Number(process.env.VB_DEV_PORT || 43247);
const adapter = process.env.VB_DEV_LIVE === "1" ? undefined : await createMemoryAdapter({ seed: seedDemoBoard });
const app = createAppServer({ adapter });
const here = (p) => new URL(p, import.meta.url).pathname;
const hostJs = (await build({ entryPoints: [here("./dev/host.js")], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const esc = (s) => s.replace(/<\/script/gi, "<\\/script");

const hostPage = `<!DOCTYPE html><meta charset="utf-8"><title>vb MCP App dev host</title>
<style>body{margin:0;font:12px system-ui;display:grid;grid-template-columns:minmax(320px,var(--w,640px)) 1fr;height:100vh}
#wrap{padding:16px;overflow:auto}iframe{display:block;width:100%;border:0;background:transparent}
pre{margin:0;padding:12px;overflow:auto;white-space:pre-wrap;color:#888;font:11px ui-monospace,monospace}
body[data-shot] {grid-template-columns:1fr} body[data-shot] pre{display:none}</style>
<div id="wrap"><iframe id="app" sandbox="allow-scripts allow-popups"></iframe></div><pre id="log"></pre>
<script>const q=new URLSearchParams(location.search);document.documentElement.style.setProperty("--w",(q.get("w")||640)+"px");if(q.get("shot"))document.body.dataset.shot="1"</script>
<script type="module">${esc(hostJs)}</script>`;

const link = (href, label, note) => `<li><a href="${href}">${label}</a><span>${note}</span></li>`;
const indexPage = () => `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>vb-mcp-app dev host</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f4f5;color:#18181b;font:14px/1.55 ui-sans-serif,system-ui,sans-serif}
@media (prefers-color-scheme:dark){body{background:#111113;color:#ececef}a{color:#ececef}span{color:#8a8a93}}
main{width:min(560px,90vw)}h1{font-size:17px;font-weight:600;letter-spacing:-.01em;margin:0 0 4px}p{margin:0 0 22px;color:#71717a}
ul{list-style:none;margin:0;padding:0}li{display:flex;justify-content:space-between;gap:16px;padding:9px 0}a{color:#18181b;text-decoration:none;font-weight:500}a:hover{text-decoration:underline}span{color:#71717a;font-size:13px}
code{font:12px ui-monospace,monospace}</style>
<main><h1>vb-mcp-app</h1><p>${app.adapter.mode === "memory" ? "Demo board in memory." : `Live board: <code>${app.adapter.label}</code> (${app.adapter.mode}).`} The MCP App runs in a real AppBridge host; the component runs bare.</p><ul>
${link("/?theme=light&lens=overview", "Inline · overview", "show_board_inline, light")}
${link("/?theme=dark", "Inline · feed", "show_board_inline, dark")}
${link("/?theme=light&lens=tasks&channel=work", "Inline · tasks", "#work")}
${link("/?theme=dark&mode=pane&w=1280", "Side pane", "view_board, wide with inspector")}
${link(`/?theme=dark&mode=pane&w=1280&spec=${encodeURIComponent(JSON.stringify({ title: "Release ops", layout: "split", blocks: [{ type: "status-strip", channel: "work" }, { type: "task-list", channel: "work", filter: "open" }, { type: "attachment-strip" }, { type: "feed", channel: "deploys", limit: 3 }] }))}`, "viewSpec@1", "split layout")}
${link("/component?theme=light", "mountBoardView", "the bare component")}
</ul></main>`;

const componentPage = (q) => `<!DOCTYPE html><meta charset="utf-8"><title>mountBoardView demo</title>
<link rel="stylesheet" href="/dist/board-viewer.css">
<style>html,body{margin:0;height:100%;background:${q.get("theme") === "light" ? "#ececee" : "#0c0c0e"}}#board{height:100vh;padding:20px;box-sizing:border-box}</style>
<div id="board"></div>
<script type="module">
import { mountBoardView, registerBlockRenderer } from "/dist/board-viewer.mjs";
import { scoutRenderers } from "/dist/scout-blocks.mjs";
const q = new URLSearchParams(location.search);
const rpc = async (name, args) => (await (await fetch("/rpc", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result.structuredContent;
const args = Object.fromEntries(["channel", "lens"].filter((k) => q.get(k)).map((k) => [k, q.get(k)]));
if (!args.lens) args.lens = "overview";
const view = mountBoardView(document.getElementById("board"), {
  theme: q.get("theme") || "auto", mode: q.get("mode") || "embed", title: "Vercel Board",
  renderers: q.get("raw") === "1" ? {} : scoutRenderers,
  onAction: async (a) => {
    if (a.type === "refresh" || a.type === "switch") return rpc("vb_feed", { channel: a.channel, lens: a.lens });
    if (a.type === "thread") return rpc("vb_thread", { messageId: a.messageId });
    if (a.type === "post") return rpc("vb_post", { channel: a.channel, text: a.text });
    if (a.type === "reply") return rpc("vb_post", { channel: a.channel, messageId: a.messageId, text: a.text });
    if (a.type === "react") return rpc("vb_react", a);
  },
});
view.update(await rpc("vb_feed", args));
view.setStatus({ state: "live" });
document.body.dataset.ready = "1";
</script>`;

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "POST" && url.pathname === "/rpc") {
    let body = "";
    for await (const c of req) body += c;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(await app.handle(JSON.parse(body))));
    return;
  }
  if (url.pathname.startsWith("/dist/")) {
    const f = await readFile(here(`.${url.pathname}`)).catch(() => null);
    res.writeHead(f ? 200 : 404, { "content-type": url.pathname.endsWith(".css") ? "text/css" : "text/javascript" });
    res.end(f || "");
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(url.pathname === "/component" ? componentPage(url.searchParams) : url.pathname === "/" && !url.search ? indexPage() : hostPage);
}).listen(PORT, "127.0.0.1", () => console.log(`vb dev host: http://127.0.0.1:${PORT}/  ·  component: http://127.0.0.1:${PORT}/component  [${app.adapter.mode}]`));
