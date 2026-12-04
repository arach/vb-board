#!/usr/bin/env node
/**
 * vb-mcp-app: a stdio MCP App server for any @vercel/board.
 *
 * Tools: show_board_inline (inline card), view_board (side pane + sidebar entrypoints),
 * and the app-only vb_feed, vb_thread, vb_post, vb_react, vb_watch. One resource,
 * ui://vb/board (text/html;profile=mcp-app), re-read from disk on every open.
 *
 * Talks to the board only through lib/adapter.mjs (direct @vercel/board). See README.md
 * for the connection modes (BOARD_URL, VERCEL_TEAM/VERCEL_TOKEN, vb serve, memory).
 *
 * Env: VB_APP_HTML (view path), BOARD_CHANNEL (default channel), VB_WATCH_MS (poll interval),
 *      VB_MEMORY=1 + VB_SEED=demo (in-memory demo board).
 */
import { readFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { createBoardAdapter, createMemoryAdapter } from "./lib/adapter.mjs";
import { APP_RESOURCE, buildTools } from "./lib/tools.mjs";
import {
  APP_MIME,
  APP_URI,
  clampLimit,
  collectAttachments,
  filterThreads,
  fingerprintThreads,
  fitPayload,
  normalizeLens,
  normalizeSpec,
  statusOf,
  summarizeView,
  taskCounts,
} from "./lib/view-model.mjs";

export const SERVER_INFO = { name: "vb-mcp-app", version: "0.1.0" };
const SUPPORTED_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const TOOLS = buildTools();
const MODEL_TOOLS = new Set(["show_board_inline", "view_board"]);

/**
 * @param {object} [opts]
 * @param {import('./lib/adapter.mjs').BoardAdapter} [opts.adapter]  defaults to createBoardAdapter({ env })
 * @param {NodeJS.ProcessEnv} [opts.env]
 * @param {string} [opts.htmlPath]
 */
export function createAppServer({ adapter, env = process.env, htmlPath } = {}) {
  const vb = adapter || createBoardAdapter({ env });
  const defaultChannel = env.BOARD_CHANNEL || "";
  const watchMs = Math.max(5000, Number(env.VB_WATCH_MS) || (vb.mode === "memory" || vb.mode === "serve" ? 8000 : 20000));
  const htmlCandidates = [htmlPath, env.VB_APP_HTML, "./board-view.html", "./dist/board-view.html"]
    .filter(Boolean)
    .map((p) => (p.startsWith("./") ? fileURLToPath(new URL(p, import.meta.url)) : p));

  /** Default channel: the argument, BOARD_CHANNEL, general, then the most recently active. */
  function pickChannel(channels, args) {
    const explicit = String(args.channel || "").trim().replace(/^#/, "");
    if (explicit) return explicit;
    const paths = channels.map((c) => c.path);
    if (defaultChannel && paths.includes(defaultChannel)) return defaultChannel;
    if (paths.includes("general") && (channels.find((c) => c.path === "general")?.messages ?? 1) > 0) return "general";
    const active = [...channels].sort((a, b) => (Number(b.lastIndex) || 0) - (Number(a.lastIndex) || 0))[0];
    return active?.path || defaultChannel || "general";
  }

  async function buildView(args = {}) {
    const boards = await vb.boards();
    const boardKey = await vb.resolveBoard(args.board);
    const boardInfo = boards.find((b) => b.name === boardKey) || { name: boardKey, label: boardKey };
    const channels = await vb.channels(boardKey).catch(() => []);
    const lens = normalizeLens(args.lens);
    const channel = pickChannel(channels, args);
    const limit = clampLimit(args.limit, 40);
    const { spec, notes } = normalizeSpec(args.spec);
    if (args.lens && args.lens !== lens) notes.push(`unknown lens ${JSON.stringify(args.lens)}, showing feed`);

    const threads = await vb.feed(boardKey, { channel, limit });
    // Tasks: the board's task index for this channel when it keeps one, else the feed's task threads.
    const listed = await vb.tasks(boardKey, { channel, state: "all", limit: 100 }).catch(() => null);
    const taskList = mergeTasks(listed, threads);
    const me = await vb.me(boardKey).catch(() => null);

    const view = {
      v: 1,
      source: { mode: vb.mode, url: vb.url, label: vb.label },
      me,
      boards: boards.map((b) => ({ ...b, current: b.name === boardKey })),
      board: { name: boardInfo.name, label: boardInfo.label },
      channels: ensureChannel(channels, channel),
      channel,
      lens,
      spec,
      sections: null,
      threads,
      tasks: { counts: taskCounts(taskList), list: taskList },
      attachments: collectAttachments(threads),
      request: { board: args.board || undefined, channel, lens, ...(spec ? { spec } : {}), limit },
      fingerprint: fingerprintThreads(threads),
      watch: { tool: "vb_watch", intervalMs: watchMs },
      fetchedAt: new Date().toISOString(),
      notes,
    };
    if (spec) view.sections = await resolveSections(boardKey, spec, { channel, threads, taskList, notes });
    return fitPayload(view);
  }

  /** viewSpec@1 blocks -> data sections. A block's own channel is read once and shared. */
  async function resolveSections(boardKey, spec, ctx) {
    const cache = new Map([[ctx.channel, Promise.resolve(ctx.threads)]]);
    const threadsIn = (ch) => {
      if (!cache.has(ch)) cache.set(ch, vb.feed(boardKey, { channel: ch, limit: 40 }).catch(() => []));
      return cache.get(ch);
    };
    const tasksIn = async (ch) => (ch === ctx.channel ? ctx.taskList : mergeTasks(await vb.tasks(boardKey, { channel: ch, state: "all", limit: 100 }).catch(() => null), await threadsIn(ch)));
    return Promise.all(
      spec.blocks.map(async (b) => {
        const ch = b.channel || ctx.channel;
        const base = { ...b, channel: ch };
        if (b.type === "status-strip") {
          const ts = await threadsIn(ch);
          const status = statusOf(ts, ch);
          status.tasks = taskCounts(await tasksIn(ch));
          return { ...base, status };
        }
        if (b.type === "task-list") {
          const filter = b.filter || { state: "all" };
          return { ...base, threads: filterThreads(await tasksIn(ch), filter).slice(-(b.limit || 20)) };
        }
        if (b.type === "thread-focus") {
          const thread = await vb.thread(boardKey, b.messageId).catch(() => null);
          if (!thread) ctx.notes.push(`thread-focus: message ${b.messageId} not found`);
          return { ...base, channel: thread?.channel || ch, thread };
        }
        if (b.type === "attachment-strip") {
          return { ...base, attachments: collectAttachments(filterThreads(await threadsIn(ch), b.filter)).slice(0, b.limit || 24) };
        }
        return { ...base, threads: filterThreads(await threadsIn(ch), b.filter).slice(-(b.limit || 10)) };
      }),
    );
  }

  const ok = (view) => ({ content: [{ type: "text", text: summarizeView(view) }], structuredContent: view });
  const fail = (e) => ({ content: [{ type: "text", text: `Vercel Board error: ${e?.message || e}${e?.hint ? ` (${e.hint})` : ""}` }], isError: true });
  const viewArgs = (args, channel) => ({ board: args.board, channel: args.channel || channel, lens: args.lens, spec: args.spec, limit: args.limit });

  async function runTool(name, args) {
    if (name === "show_board_inline" || name === "view_board" || name === "vb_feed") return ok(await buildView(args));
    const boardKey = await vb.resolveBoard(args.board);
    if (name === "vb_thread") {
      if (!args.messageId) throw new Error("messageId is required");
      const thread = await vb.thread(boardKey, args.messageId);
      if (!thread) throw new Error(`Message ${args.messageId} not found`);
      return { content: [{ type: "text", text: `thread #${thread.id}: ${thread.replies.length} replies` }], structuredContent: { thread } };
    }
    if (name === "vb_watch") {
      const channel = String(args.channel || defaultChannel || "general");
      const token = await vb.watch(boardKey, { channel });
      const watch = { token, changed: String(args.since || "") !== token, intervalMs: watchMs };
      return { content: [{ type: "text", text: JSON.stringify(watch) }], structuredContent: watch };
    }
    if (name === "vb_post") {
      const text = String(args.text || "").trim();
      if (!text) throw new Error("text is required");
      if (args.messageId) {
        await vb.reply(boardKey, { messageId: args.messageId, text });
        return ok(await buildView(viewArgs(args)));
      }
      if (!args.channel) throw new Error("channel is required to start a thread");
      await vb.post(boardKey, { channel: args.channel, text });
      return ok(await buildView(viewArgs(args)));
    }
    if (name === "vb_react") {
      if (!args.messageId || !args.emoji) throw new Error("messageId and emoji are required");
      await vb.react(boardKey, { messageId: args.messageId, emoji: args.emoji, remove: args.remove });
      return ok(await buildView(viewArgs(args)));
    }
    throw new Error(`Unknown tool: ${name}`);
  }

  async function callTool(name, args = {}) {
    try {
      if (!TOOLS.some((t) => t.name === name)) throw new Error(`Unknown tool: ${name}`);
      return await runTool(name, args || {});
    } catch (e) {
      return fail(e);
    }
  }

  async function readHtml() {
    for (const p of htmlCandidates) {
      const text = await readFile(p, "utf8").catch(() => null);
      if (text) return text;
    }
    return null;
  }

  async function handle(rpc) {
    const { id, method, params = {} } = rpc || {};
    const reply = (result) => ({ jsonrpc: "2.0", id, result });
    const error = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
    if (id === undefined || id === null) return null; // notifications
    switch (method) {
      case "initialize":
        return reply({
          protocolVersion: SUPPORTED_PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED_PROTOCOLS[0],
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions:
            "show_board_inline drops a compact live Vercel Board card into the chat; view_board opens it in the side pane. " +
            "Both take optional board, channel, lens (overview | feed | tasks | threads | attachments; overview = stats, in-flight tasks, trailing activity), and spec (viewSpec@1: { title?, layout?: 'stack'|'split', blocks: [{ type: 'status-strip'|'task-list'|'thread-focus'|'attachment-strip'|'feed', channel?, filter?, messageId?, limit? }] }).",
        });
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools: TOOLS });
      case "tools/call":
        return reply(await callTool(params.name, params.arguments || {}));
      case "resources/list":
        return reply({ resources: [APP_RESOURCE] });
      case "resources/templates/list":
        return reply({ resourceTemplates: [] });
      case "resources/read": {
        if (params.uri !== APP_URI) return error(-32002, `Resource not found: ${params.uri}`);
        const text = await readHtml();
        if (!text) return error(-32603, `View HTML missing (${htmlCandidates.join(", ")}). Run: npm run build`);
        return reply({ contents: [{ uri: APP_URI, mimeType: APP_MIME, text, _meta: APP_RESOURCE._meta }] });
      }
      default:
        return error(-32601, `Method not found: ${method}`);
    }
  }

  return { handle, callTool, buildView, adapter: vb, tools: TOOLS, modelTools: MODEL_TOOLS };
}

function mergeTasks(listed, threads) {
  const fromFeed = threads.filter((t) => t.task);
  if (!listed) return fromFeed;
  // Prefer the feed's copy (it has replies loaded) for threads in both.
  const byId = new Map(fromFeed.map((t) => [t.id, t]));
  const out = listed.map((t) => byId.get(t.id) || t);
  for (const t of fromFeed) if (!out.some((x) => x.id === t.id)) out.push(t);
  return out.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

function ensureChannel(channels, channel) {
  return channels.some((c) => c.path === channel) ? channels : [...channels, { path: channel }];
}

/* ── stdio transport (newline-delimited JSON-RPC) ────────────────────────── */

export async function serveStdio({ env = process.env } = {}) {
  let adapter;
  if (env.VB_MEMORY === "1" || env.VB_MODE === "memory") {
    const seed = env.VB_SEED === "demo" ? (await import("./lib/demo.mjs")).seedDemoBoard : undefined;
    adapter = await createMemoryAdapter({ seed, env });
  }
  const app = createAppServer({ adapter, env });
  const rl = createInterface({ input: process.stdin });
  const write = (msg) => msg && process.stdout.write(JSON.stringify(msg) + "\n");
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let rpc;
    try {
      rpc = JSON.parse(line);
    } catch {
      write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      return;
    }
    for (const r of Array.isArray(rpc) ? rpc : [rpc]) {
      write(await app.handle(r).catch((e) => ({ jsonrpc: "2.0", id: r?.id ?? null, error: { code: -32603, message: e?.message || "Internal error" } })));
    }
  });
  rl.on("close", () => process.exit(0));
  process.stderr.write(`vb-mcp-app on stdio -> ${app.adapter.label} [${app.adapter.mode}${app.adapter.url ? ` ${app.adapter.url}` : ""}]\n`);
  return app;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) serveStdio();
