#!/usr/bin/env node
// Local dev host on :43247 (override with VB_DEV_PORT). Open / for an index of views.
//   /                 the MCP App in a real AppBridge host: ?theme=dark|light &mode=pane &lens= &channel= &spec=<json> &w=640
//   /component        mountBoardView() on a plain page (no MCP): ?theme= &mode=embed|inline &lens= &channel=
// Board: in-memory demo by default; VB_DEV_LIVE=1 uses the environment (BOARD_URL, VERCEL_TEAM, vb serve).
//   --demo            the recorded dry run: a real local board over HTTP + step controls (scripts/demo-dry-run.mjs)
// HTTP bridge (what the browser and scripts call):
//   POST /rpc                   JSON-RPC to the MCP server (tools/call for every tool, vb_task_* included)
//   POST /tasks/<op>            { taskId, ... } -> vb_task_<op> (list, create, claim, renew, release, block,
//                               unblock, complete, fail, cancel, needs, reopen, claims); answers structuredContent
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { realpathSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createAppServer } from "./server.mjs";
import { createMemoryAdapter } from "./lib/adapter.mjs";
import { seedDemoBoard } from "./lib/demo.mjs";

const here = (p) => new URL(p, import.meta.url).pathname;
const esc = (s) => s.replace(/<\/script/gi, "<\\/script");
const TASK_HTTP_OPS = new Set(["list", "create", "claim", "renew", "release", "block", "unblock", "complete", "fail", "cancel", "needs", "reopen", "claims"]);

/**
 * Start the dev host. `getApp()` is read per request, so a caller can swap the MCP server under a
 * live page (the dry run's "restart" step does). `extra(req, res, url)` may answer a request first.
 */
/** First run lands on the board over a "you're up and running" band; INLINE_PATH is what /board shows in an ADE. */
export const START_PATH = "/component?theme=light";
export const INLINE_PATH = "/?theme=light&lens=overview&channel=work&w=640";

export async function startDevHost({ port = Number(process.env.VB_DEV_PORT || 43247), getApp, extra, links = [], note } = {}) {
const hostJs = (await build({ entryPoints: [here("./dev/host.js")], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;

const hostPage = `<!DOCTYPE html><meta charset="utf-8"><title>vb MCP App dev host</title>
<style>body{margin:0;font:12px system-ui;display:grid;grid-template-columns:minmax(320px,var(--w,640px)) 1fr;height:100vh}
#wrap{padding:24px 20px;overflow:auto}iframe{display:block;width:100%;border:0;background:transparent}
pre{margin:0;padding:12px;overflow:auto;white-space:pre-wrap;color:#888;font:11px ui-monospace,monospace}
body[data-shot] {grid-template-columns:1fr} body[data-shot] pre{display:none}</style>
<div id="wrap"><iframe id="app" sandbox="allow-scripts allow-popups"></iframe></div><pre id="log"></pre>
<script>const q=new URLSearchParams(location.search);document.documentElement.style.setProperty("--w",(q.get("w")||640)+"px");if(q.get("shot"))document.body.dataset.shot="1"</script>
<script type="module">${esc(hostJs)}</script>`;

const link = (href, label, note) => `<li><a href="${href}">${label}</a><span>${note}</span></li>`;
const indexPage = () => `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>vb-mcp-app dev host</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fafafa;color:#0a0a0a;font:14px/1.55 Geist,Inter,ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{width:min(600px,90vw)}h1{font-size:17px;font-weight:600;letter-spacing:-.015em;margin:0 0 4px}p{margin:0 0 20px;color:#737373}
ul{list-style:none;margin:0;padding:0;border:1px solid rgba(0,0,0,.08);border-radius:10px;background:#fff}li{display:flex;justify-content:space-between;gap:16px;padding:10px 14px}li+li{border-top:1px solid rgba(0,0,0,.08)}
a{color:#0a0a0a;text-decoration:none;font-weight:500}a:hover{text-decoration:underline;text-underline-offset:3px}span{color:#737373;font-size:12.5px;font-family:ui-monospace,monospace}
@media (prefers-color-scheme:dark){body{background:#000;color:#ededed}a{color:#ededed}span,p{color:#8a8a8a}ul{background:#0a0a0a;border-color:rgba(255,255,255,.08)}li+li{border-color:rgba(255,255,255,.08)}}
code{font:12px ui-monospace,monospace}
.start{display:block;margin:0 0 22px;padding:18px 20px;border:1px solid rgba(0,0,0,.1);border-radius:12px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px -12px rgba(0,0,0,.12)}
.start:hover{text-decoration:none;border-color:rgba(0,0,0,.22)}.start b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em}.start em{display:block;font-style:normal;color:#737373;font-size:13px;margin-top:2px}
.start i{float:right;font-style:normal;color:#737373}h2{font-size:11px;font-weight:500;text-transform:uppercase;letter-spacing:.06em;color:#8a8a8a;margin:0 0 8px}
@media (prefers-color-scheme:dark){.start{background:#0a0a0a;border-color:rgba(255,255,255,.1)}.start em,.start i{color:#8a8a8a}}</style>
<main><h1>vb-mcp-app</h1><p>${note || (getApp().adapter.mode === "memory" ? "Demo board in memory." : `Live board: <code>${getApp().adapter.label}</code> (${getApp().adapter.mode}).`)} The MCP App runs in a real AppBridge host; the component runs bare.</p>
<a class="start" href="${START_PATH}"><i>→</i><b>Start here: you’re up and running</b><em>The board, and everything you need to know to use it in your editor.</em></a>
<h2>Every view</h2><ul>
${links.join("\n")}
${link(`${INLINE_PATH}${getApp().adapter.mode === "memory" ? "" : "&board=demo"}`, "Inline card", "what /board shows in your ADE")}
${link("/?theme=dark&lens=overview&channel=work&w=640", "Inline · dark", "show_board_inline, overview, 640px")}
${link("/?theme=light&lens=overview&channel=work&w=640", "Inline · light", "show_board_inline, overview, 640px")}
${link("/?theme=dark&lens=tasks&channel=work&w=600", "Inline · tasks", "leases + quiet actions, dark")}
${link("/?theme=light&w=560", "Inline · feed", "560px, light")}
${link("/component?mode=inline&theme=dark", "Inline card · component", "mountBoardView mode=inline, centered")}
${link("/component?mode=inline&theme=light", "Inline card · component light", "mountBoardView mode=inline, centered")}
${link("/?theme=dark&mode=pane&w=1280", "Side pane", "view_board, wide with inspector")}
${link(`/?theme=dark&mode=pane&w=1280&spec=${encodeURIComponent(JSON.stringify({ title: "Release ops", layout: "split", blocks: [{ type: "status-strip", channel: "work" }, { type: "task-list", channel: "work", filter: "open" }, { type: "attachment-strip" }, { type: "feed", channel: "deploys", limit: 3 }] }))}`, "viewSpec@1", "split layout")}
${link("/component?theme=light", "mountBoardView", "the bare component")}
</ul></main>`;

// The welcome band under /component (no mode, or ?welcome=1): what a first-run user needs, in one screen.
// The commands are the real ones from docs/install.md. ?welcome=0 hides it.
const icon = {
  copy: `<svg class="i-copy" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5"/></svg>`,
  check: `<svg class="i-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>`,
  sun: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.2M8 13.3v1.2M1.5 8h1.2M13.3 8h1.2M3.4 3.4l.85.85M11.75 11.75l.85.85M3.4 12.6l.85-.85M11.75 4.25l.85-.85"/></svg>`,
  moon: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 9.6A5.5 5.5 0 1 1 6.4 2.5a4.5 4.5 0 0 0 7.1 7.1z"/></svg>`,
  out: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5h6.5V10M12.5 3.5l-9 9"/></svg>`,
};
const cmd = (text, note) => `<div class="cmd"><code><span class="p" aria-hidden="true">${text.startsWith("/") ? "" : "$"}</span>${text}</code>${note ? `<span class="note">${note}</span>` : ""}<button type="button" class="copy" data-copy="${text.replace(/"/g, "&quot;")}" aria-label="Copy ${text.replace(/"/g, "&quot;")}">${icon.copy}${icon.check}</button></div>`;
const REPO = "https://github.com/arach/vb-board";
const welcomeBand = () => {
const a = getApp().adapter;
const where = a.mode === "memory" ? "demo board, in memory" : `live board, ${a.label}`;
return `<section class="welcome" aria-labelledby="w-title">
<header class="w-head">
  <div><p class="w-eyebrow"><i></i>Running on <span id="w-host">127.0.0.1</span> · ${where.replace(/</g, "&lt;")}</p>
  <h1 id="w-title">You’re up and running.</h1>
  <p class="w-sub">Here’s everything you need to know to use vb-board in your editor.</p></div>
  <div class="seg" role="radiogroup" aria-label="Theme"><button type="button" role="radio" data-theme="light">${icon.sun}Light</button><button type="button" role="radio" data-theme="dark">${icon.moon}Dark</button></div>
</header>
<div class="w-grid">
  <article><span class="n">01</span><h2>Open it in your ADE</h2><p>Type these in Claude Code, Codex, or Antigravity.</p>
  ${cmd("/board demo", "this sample board")}${cmd("/board", "your own board")}</article>
  <article><span class="n">02</span><h2>Start your local board</h2><p>Leave it running. vb-board finds it on its own.</p>
  ${cmd("bunx @vercel/board serve")}
  <p class="meta">Serves <b>127.0.0.1:4100</b> · data in <b>~/.board</b> · <b>#general</b> for talk, <b>#work</b> for tasks</p></article>
  <article><span class="n">03</span><h2>Keep it current</h2><p>Pull and rebuild, then restart your ADE.</p>
  ${cmd("git pull && bun install && bun run package")}
  <a class="more" href="${REPO}/blob/main/docs/install.md" target="_blank" rel="noopener">Full install guide${icon.out}</a></article>
</div>
<footer class="w-foot"><p><b>vb-board</b> is an independent, open-source viewer for <code>@vercel/board</code>. It is not a Vercel product, and is not made, endorsed, or supported by Vercel.</p>
<a href="${REPO}" target="_blank" rel="noopener">MIT · GitHub${icon.out}</a></footer>
</section>`;
};

const welcomeCss = `
:root{--bg:#fafafa;--band:#ffffff;--card:#ffffff;--well:#f4f4f5;--ink:#0a0a0a;--muted:#525252;--dim:#737373;--faint:#a3a3a3;--line:rgba(0,0,0,.08);--line-strong:rgba(0,0,0,.16);--ok:#18794e;--shadow:0 1px 2px rgba(0,0,0,.04);color-scheme:light}
:root[data-theme="dark"]{--bg:#000000;--band:#0a0a0a;--card:#0a0a0a;--well:#111111;--ink:#ededed;--muted:#a1a1a1;--dim:#8f8f8f;--faint:#5c5c5c;--line:rgba(255,255,255,.08);--line-strong:rgba(255,255,255,.16);--ok:#4aa86a;--shadow:none;color-scheme:dark}
body[data-welcome]{display:grid;grid-template-rows:minmax(0,1fr) auto;height:100vh;background:var(--bg);color:var(--ink);font:13px/1.5 "Geist","Inter",ui-sans-serif,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
body[data-welcome] #board{height:auto;min-height:0;padding:20px 20px 16px}
.welcome{box-sizing:border-box;min-height:34vh;max-height:48vh;overflow:auto;background:var(--band);border-top:1px solid var(--line);padding:20px 28px 0;display:flex;flex-direction:column}
.welcome *{box-sizing:border-box}
.welcome button{font:inherit;color:inherit;cursor:pointer}
.welcome :focus-visible{outline:2px solid var(--line-strong);outline-offset:2px}
.w-head{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;max-width:1200px;width:100%;margin:0 auto}
.w-eyebrow{display:flex;align-items:center;gap:7px;margin:0 0 8px;color:var(--dim);font:12px/1 "Geist Mono",ui-monospace,"SF Mono",Menlo,monospace;font-variant-numeric:tabular-nums}
.w-eyebrow i{width:6px;height:6px;border-radius:50%;background:var(--ok)}
.w-head h1{margin:0;font-size:20px;line-height:1.25;font-weight:600;letter-spacing:-.02em}
.w-sub{margin:4px 0 0;color:var(--dim);font-size:14px}
.seg{display:inline-flex;flex:none;padding:2px;gap:2px;border:1px solid var(--line);border-radius:8px;background:var(--well)}
.seg button{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--dim);font-size:12.5px;font-weight:500}
.seg button:hover{color:var(--ink)}
.seg button[aria-checked="true"]{background:var(--card);color:var(--ink);box-shadow:0 0 0 1px var(--line),var(--shadow)}
.seg svg,.more svg,.w-foot svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.w-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;max-width:1200px;width:100%;margin:16px auto 0}
.w-grid article{position:relative;display:flex;flex-direction:column;gap:8px;padding:14px 16px 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);box-shadow:var(--shadow);min-width:0}
.w-grid .n{position:absolute;top:16px;right:16px;color:var(--faint);font:11px/1 "Geist Mono",ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums}
.w-grid h2{margin:0;font-size:14px;font-weight:600;letter-spacing:-.01em}
.w-grid p{margin:0 0 2px;color:var(--dim);line-height:1.5}
.cmd{display:flex;align-items:center;gap:10px;height:34px;padding:0 4px 0 11px;border:1px solid var(--line);border-radius:7px;background:var(--well);min-width:0}
.cmd code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12.5px/1 "Geist Mono",ui-monospace,"SF Mono",Menlo,monospace;color:var(--ink)}
.cmd .p{color:var(--faint);margin-right:8px}.cmd .p:empty{display:none}
.cmd .note{flex:none;color:var(--faint);font-size:12px;white-space:nowrap}
.copy{display:grid;place-items:center;flex:none;width:26px;height:26px;border:0;border-radius:5px;background:transparent;color:var(--dim)}
.copy:hover{background:var(--card);color:var(--ink);box-shadow:0 0 0 1px var(--line)}
.copy svg{grid-area:1/1;width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;transition:opacity .15s,transform .15s}
.copy .i-check{opacity:0;transform:scale(.8);color:var(--ok)}
.copy[data-copied] .i-copy{opacity:0;transform:scale(.8)}.copy[data-copied] .i-check{opacity:1;transform:none}
.w-grid .meta{margin:2px 0 0;color:var(--faint);font-size:12px;line-height:1.55}
.w-grid .meta b{color:var(--muted);font:500 11.5px "Geist Mono",ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}
.more{display:inline-flex;align-items:center;gap:4px;margin-top:auto;padding-top:4px;color:var(--muted);font-size:12.5px;font-weight:500;text-decoration:none;width:max-content}
.more:hover,.w-foot a:hover{color:var(--ink)}
.w-foot{display:flex;align-items:center;justify-content:space-between;gap:24px;max-width:1200px;width:100%;margin:auto auto 0;padding:14px 0 16px}
.w-foot p{margin:0;color:var(--dim);font-size:12px}
.w-foot b{color:var(--muted);font-weight:500}
.w-foot code{font:11.5px "Geist Mono",ui-monospace,Menlo,monospace;color:var(--muted)}
.w-foot a{display:inline-flex;align-items:center;gap:4px;flex:none;color:var(--dim);font-size:12px;text-decoration:none}
@media (max-width:900px){.w-grid{grid-template-columns:minmax(0,1fr)}.welcome{max-height:55vh}.w-head{flex-direction:column;gap:14px}.w-foot{flex-direction:column;align-items:flex-start;gap:8px}}
@media (prefers-reduced-motion:reduce){.copy svg{transition:none}}`;

const welcomeJs = `
const root = document.documentElement, host = document.getElementById("w-host");
if (host) host.textContent = location.host;
const seg = [...document.querySelectorAll(".seg button")];
const paint = (t) => { root.dataset.theme = t; seg.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.theme === t))); };
paint(root.dataset.theme);
seg.forEach((b) => b.addEventListener("click", () => {
  const t = b.dataset.theme;
  paint(t);
  window.vbView?.setTheme(t);
  const q = new URLSearchParams(location.search); q.set("theme", t);
  history.replaceState(null, "", location.pathname + "?" + q);
}));
const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = Object.assign(document.createElement("textarea"), { value: text });
  ta.style.cssText = "position:fixed;opacity:0"; document.body.append(ta); ta.select();
  const ok = document.execCommand("copy"); ta.remove(); return ok;
};
document.querySelectorAll(".copy").forEach((b) => b.addEventListener("click", async () => {
  if (!(await copyText(b.dataset.copy))) return;
  b.dataset.copied = ""; b.setAttribute("aria-label", "Copied");
  clearTimeout(b._t); b._t = setTimeout(() => { delete b.dataset.copied; b.setAttribute("aria-label", "Copy " + b.dataset.copy); }, 1400);
}));`;

const componentPage = (q) => {
const welcome = q.get("welcome") === "1" || (!q.get("mode") && q.get("welcome") !== "0");
return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${welcome ? "vb-board · you’re up and running" : "mountBoardView demo"}</title>
<link rel="stylesheet" href="/dist/board-viewer.css">
<script>{const t=new URLSearchParams(location.search).get("theme");document.documentElement.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}</script>
<style>html,body{margin:0;height:100%;background:${q.get("mode") === "inline" ? (q.get("theme") === "light" ? "#f4f4f5" : "#161618") : q.get("theme") === "light" ? "#fafafa" : "#000000"}}
#board{height:100vh;padding:20px;box-sizing:border-box}
body[data-mode="inline"]{display:grid;place-items:center}body[data-mode="inline"] #board{height:auto;width:min(${Number(q.get("w")) || 640}px,calc(100vw - 40px));padding:0}${welcome ? welcomeCss : ""}</style>
<body${welcome ? " data-welcome" : ""}>
<div id="board"></div>
${welcome ? welcomeBand() : ""}
<script>document.body.dataset.mode=new URLSearchParams(location.search).get("mode")||"embed"</script>
${welcome ? `<script type="module">${welcomeJs}</script>` : ""}
<script type="module">
import { mountBoardView, registerBlockRenderer } from "/dist/board-viewer.mjs";
import { scoutRenderers } from "/dist/scout-blocks.mjs";
const q = new URLSearchParams(location.search);
const rpc = async (name, args) => (await (await fetch("/rpc", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result.structuredContent;
const args = Object.fromEntries(["channel", "lens"].filter((k) => q.get(k)).map((k) => [k, q.get(k)]));
if (!args.lens) args.lens = "overview";
if (!args.channel && q.get("mode") === "inline") args.channel = "work";
const view = mountBoardView(document.getElementById("board"), {
  theme: document.body.hasAttribute("data-welcome") ? document.documentElement.dataset.theme : q.get("theme") || "auto", mode: q.get("mode") || "embed", title: "Vercel Board",
  renderers: q.get("raw") === "1" ? {} : scoutRenderers,
  onAction: async (a) => {
    if (a.type === "refresh" || a.type === "switch") return rpc("vb_feed", { channel: a.channel, lens: a.lens });
    if (a.type === "thread") return rpc("vb_thread", { messageId: a.messageId });
    if (a.type === "post") return rpc("vb_post", { channel: a.channel, text: a.text });
    if (a.type === "reply") return rpc("vb_post", { channel: a.channel, messageId: a.messageId, text: a.text });
    if (a.type === "react") return rpc("vb_react", a);
    if (a.type === "task" || a.type === "task-create") {
      const name = a.type === "task" ? "vb_task_" + a.op : "vb_task_create";
      const args = a.type === "task" ? { taskId: a.taskId, reason: a.reason, kind: a.kind, result: a.result } : { channel: a.channel, title: a.title, needs: a.needs };
      const res = (await (await fetch("/rpc", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result;
      if (res.isError) {
        view.update(await rpc("vb_feed", { channel: view.state.view?.channel, lens: view.state.lens }));
        throw new Error(res.structuredContent?.error?.message || res.content[0].text);
      }
      return rpc("vb_feed", { channel: view.state.view?.channel, lens: view.state.lens });
    }
  },
});
view.update(await rpc("vb_feed", args));
view.setStatus({ state: "live" });
window.vbView = view; // dev page only: lets screenshots stage states (several boards, open menus)
document.body.dataset.ready = "1";
</script>`;
};

const readBody = async (req) => {
  let body = "";
  for await (const c of req) body += c;
  return body;
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (extra && (await extra(req, res, url))) return;
  if (req.method === "POST" && url.pathname === "/rpc") {
    const body = await readBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(await getApp().handle(JSON.parse(body))));
    return;
  }
  const taskOp = req.method === "POST" && url.pathname.match(/^\/tasks\/([a-z]+)$/)?.[1];
  if (taskOp && TASK_HTTP_OPS.has(taskOp)) {
    const body = await readBody(req);
    const r = await getApp().callTool(`vb_task_${taskOp}`, body ? JSON.parse(body) : {});
    res.writeHead(r.isError ? (r.structuredContent?.error?.status || 400) : 200, { "content-type": "application/json" });
    res.end(JSON.stringify(r.isError ? { ok: false, error: r.structuredContent?.error || { message: r.content[0].text } } : r.structuredContent));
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
});
// A busy port isn't an error: take the next free one (up to 20 tries), and say so.
for (let p = port, tries = 0; ; p++, tries++) {
  const err = await new Promise((r) => {
    server.once("error", r);
    server.listen(p, "127.0.0.1", () => (server.off("error", r), r(null)));
  });
  if (!err) break;
  if (err.code !== "EADDRINUSE" || port === 0 || tries >= 20) throw err;
}
const bound = server.address().port;
if (port && bound !== port) console.log(`  Port ${port} is busy, so vb-board is using ${bound}.`);
return { server, port: bound, url: `http://127.0.0.1:${bound}`, close: () => (server.closeAllConnections?.(), new Promise((r) => server.close(r))) };
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  if (process.argv.includes("--demo")) {
    await import("./scripts/demo-dry-run.mjs");
  } else {
    // The demo board's claims live in a throwaway file, never in the real ~/.config/vb-board store.
    if (process.env.VB_DEV_LIVE !== "1" && !process.env.VB_CLAIMS_FILE) process.env.VB_CLAIMS_FILE = join(mkdtempSync(join(tmpdir(), "vb-dev-")), "claims.json");
    const adapter = process.env.VB_DEV_LIVE === "1" ? undefined : await createMemoryAdapter({ seed: seedDemoBoard });
    const app = createAppServer({ adapter });
    const host = await startDevHost({ getApp: () => app });
    const start = `${host.url}${START_PATH}`;
    const inline = `${host.url}${INLINE_PATH}${app.adapter.mode === "memory" ? "" : "&board=demo"}`;
    console.log(`\n  vb-board is running.\n\n  Start here:   ${start}\n  Inline card:  ${inline}\n  Every view:   ${host.url}/\n\n  [${app.adapter.mode}]  Ctrl-C to stop.\n`);
    if (process.argv.includes("--open")) {
      const { spawn } = await import("node:child_process");
      const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
      spawn(cmd, [start], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref();
    }
  }
}
