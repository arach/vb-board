/**
 * The MCP App (ui://vb/board): mountBoardView() inside an @modelcontextprotocol/ext-apps App.
 *
 * Host -> view: tool input/result for show_board_inline / view_board, theme, container size.
 * View -> server (app-only tools): vb_feed (switch/refresh), vb_thread, vb_post, vb_react, vb_watch.
 * Live: probe vb_watch every watch.intervalMs and refetch only when the token changes.
 */
import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { mountBoardView } from "./mount.js";

const FULL_REFRESH_EVERY = 6;
const app = new App({ name: "Vercel Board", version: "0.1.0" }, {});
let current = null; // last View
let request = {}; // args to re-fetch with: { board, channel, lens, spec, limit }
let watchToken = "";
let ticks = 0;
let timer = null;

const prefersLight = () => window.matchMedia?.("(prefers-color-scheme: light)").matches;
const view = mountBoardView(document.getElementById("root"), {
  theme: prefersLight() ? "light" : "dark",
  mode: "inline",
  title: "Vercel Board",
  onAction,
});

async function call(name, args) {
  const res = await app.callServerTool({ name, arguments: stripUndefined(args) });
  if (res?.isError) throw new Error(res.content?.[0]?.text || `${name} failed`);
  return res.structuredContent;
}
const stripUndefined = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== ""));

async function onAction(a) {
  const base = { board: request.board, lens: view.state.lens, spec: request.spec };
  switch (a.type) {
    case "lens":
      request.lens = a.lens;
      return;
    case "refresh":
      return load({ ...request, lens: view.state.lens });
    case "switch":
      // A switch leaves any agent-authored spec behind: the user is navigating.
      return load({ board: a.board ?? request.board, channel: a.channel, lens: a.lens || view.state.lens });
    case "thread":
      return call("vb_thread", { board: request.board, messageId: a.messageId });
    case "post":
      return accept(await call("vb_post", { ...base, channel: a.channel, text: a.text }));
    case "reply":
      return accept(await call("vb_post", { ...base, channel: current?.channel, messageId: a.messageId, text: a.text }));
    case "react":
      return accept(await call("vb_react", { ...base, channel: current?.channel, messageId: a.messageId, emoji: a.emoji, remove: a.remove }));
    case "open-link":
      if (app.getHostCapabilities()?.openLinks) await app.openLink({ url: a.url });
      return;
  }
}

async function load(args) {
  view.setStatus({ state: "syncing" });
  try {
    return accept(await call("vb_feed", args));
  } catch (e) {
    view.setStatus({ state: "error", text: "Offline" });
    throw e;
  }
}

function accept(v) {
  if (!v?.threads) return v;
  current = v;
  request = { ...v.request };
  view.setStatus({ state: "live", text: "" });
  schedule(v.watch);
  return v;
}

function schedule(watch) {
  clearInterval(timer);
  if (!watch?.tool) return;
  watchToken = "";
  ticks = 0;
  timer = setInterval(tick, Math.max(5000, watch.intervalMs || 20000));
}

async function tick() {
  if (document.hidden || !current) return;
  ticks++;
  try {
    const w = await call("vb_watch", { board: request.board, channel: current.channel, since: watchToken });
    const first = !watchToken;
    watchToken = w.token;
    if ((!first && w.changed) || ticks % FULL_REFRESH_EVERY === 0) view.update(await call("vb_feed", { ...request, lens: view.state.lens }).then(accept));
    else view.setStatus({ state: "live", text: "" });
  } catch {
    view.setStatus({ state: "error", text: "Reconnecting" });
  }
}

/* ── Host wiring: handlers before connect ───────────────────────────────── */

let surfaceSet = false;
function applyContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    view.setTheme(ctx.theme === "light" ? "light" : "dark");
  }
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  // Inline frames get containerDimensions.maxHeight; the side pane and global view fill their container.
  if ("containerDimensions" in ctx || !surfaceSet) {
    surfaceSet = true;
    const inline = Boolean(ctx.containerDimensions && "maxHeight" in ctx.containerDimensions);
    document.body.dataset.surface = inline ? "inline" : "pane";
    view.setMode(inline ? "inline" : "pane");
  }
}

app.ontoolinput = () => {
  view.setStatus({ state: "syncing", text: "Loading" });
};
app.ontoolresult = (result) => {
  if (result?.isError || !result?.structuredContent?.threads) {
    view.setError(result?.content?.[0]?.text || "The board did not return a view.");
    view.setStatus({ state: "error" });
    return;
  }
  view.update(accept(result.structuredContent));
};
app.ontoolcancelled = () => view.setStatus({ state: "idle" });
app.onhostcontextchanged = applyContext;

await app.connect();
applyContext(app.getHostContext());
