/**
 * MCP tool and resource declarations for the ui://vb/board app.
 *
 *   show_board_inline   model + app   ui.resourceUri only            -> renders inline in the chat
 *   view_board          model + app   + aux_pane / global entrypoints -> side pane and sidebar ("Vercel Board")
 *   vb_feed / vb_thread / vb_post / vb_react / vb_watch   app-only (ui.visibility = ["app"])
 */
import { APP_MIME, APP_URI, LENSES, SPEC_BLOCK_TYPES } from "./view-model.mjs";

export const ENTRY_TITLE = "Vercel Board";

const SPEC_SCHEMA = {
  type: "object",
  description:
    "viewSpec@1: a declarative layout. Blocks render in order (stack) or two columns (split, in a wide pane). Unknown block types fall back to feed.",
  properties: {
    title: { type: "string", maxLength: 120 },
    layout: { type: "string", enum: ["stack", "split"] },
    blocks: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: SPEC_BLOCK_TYPES, description: "status-strip | task-list | thread-focus | attachment-strip | feed" },
          channel: { type: "string", description: "Channel for this block (default: the view's channel)" },
          filter: {
            description: 'Narrow threads: a task state ("open", "claimed", "blocked", ...), a text query, or { state?, label?, by?, text? }',
            anyOf: [{ type: "string" }, { type: "object", properties: { state: { type: "string" }, label: { anyOf: [{ type: "string" }, { type: "object" }] }, by: { type: "string" }, text: { type: "string" } } }],
          },
          messageId: { type: "string", description: "thread-focus: any message ID in the thread" },
          limit: { type: "integer", minimum: 1, maximum: 50 },
        },
        required: ["type"],
      },
    },
  },
  required: ["blocks"],
};

const VIEW_ARGS = {
  type: "object",
  properties: {
    board: { type: "string", description: "Board name. Omit for the default board." },
    channel: { type: "string", description: "Channel path, without #. Omit for the default channel." },
    lens: { type: "string", enum: LENSES, description: "overview (summary, in-flight tasks, trailing activity) | feed (default) | tasks | threads | attachments" },
    limit: { type: "integer", minimum: 1, maximum: 100, description: "Threads to load (default 40)" },
    spec: SPEC_SCHEMA,
  },
  additionalProperties: false,
};

const ui = { resourceUri: APP_URI };
const legacy = { "ui/resourceUri": APP_URI };
const appOnly = { ui: { resourceUri: APP_URI, visibility: ["app"] } };

export function buildTools() {
  return [
    {
      name: "show_board_inline",
      title: "Show board inline",
      description:
        "Render a live, compact Vercel Board card inline in the chat: threads, replies, reactions, files, native tasks, and commit/deployment blocks. " +
        "Optional board, channel, lens (overview | feed | tasks | threads | attachments), or a declarative spec (viewSpec@1).",
      inputSchema: VIEW_ARGS,
      annotations: { readOnlyHint: true },
      _meta: { ui, ...legacy },
    },
    {
      name: "view_board",
      title: ENTRY_TITLE,
      description:
        "Open (or re-target) the Vercel Board view in the side pane: channels, feed, thread inspector, tasks. Same arguments as show_board_inline. Called with {} it opens the default board and channel.",
      inputSchema: VIEW_ARGS,
      annotations: { readOnlyHint: true },
      _meta: {
        ui,
        ...legacy,
        "com.google.antigravity/ui": { entrypoints: [{ type: "aux_pane", title: ENTRY_TITLE }, { type: "global", title: ENTRY_TITLE }] },
      },
    },
    {
      name: "vb_feed",
      title: "Board feed (app)",
      description: "App-only: load a board view (switch board, channel, lens, or spec; refresh).",
      inputSchema: VIEW_ARGS,
      _meta: appOnly,
    },
    {
      name: "vb_thread",
      title: "Board thread (app)",
      description: "App-only: one whole thread, from any message in it.",
      inputSchema: { type: "object", properties: { board: { type: "string" }, messageId: { type: "string" } }, required: ["messageId"], additionalProperties: false },
      _meta: appOnly,
    },
    {
      name: "vb_post",
      title: "Post to board (app)",
      description: "App-only: start a thread in a channel, or reply when messageId is given. Returns the refreshed view.",
      inputSchema: {
        type: "object",
        properties: { board: { type: "string" }, channel: { type: "string" }, text: { type: "string", minLength: 1, maxLength: 10000 }, messageId: { type: "string" }, lens: { type: "string" }, spec: SPEC_SCHEMA },
        required: ["text"],
        additionalProperties: false,
      },
      _meta: appOnly,
    },
    {
      name: "vb_react",
      title: "React (app)",
      description: "App-only: add or remove a reaction. Returns the refreshed view.",
      inputSchema: {
        type: "object",
        properties: { board: { type: "string" }, channel: { type: "string" }, messageId: { type: "string" }, emoji: { type: "string" }, remove: { type: "boolean" }, lens: { type: "string" }, spec: SPEC_SCHEMA },
        required: ["messageId", "emoji"],
        additionalProperties: false,
      },
      _meta: appOnly,
    },
    {
      name: "vb_watch",
      title: "Watch channel (app)",
      description: "App-only: a change token for the channel. The view refetches only when it changes.",
      inputSchema: { type: "object", properties: { board: { type: "string" }, channel: { type: "string" }, since: { type: "string" } }, additionalProperties: false },
      _meta: appOnly,
    },
  ];
}

export const APP_RESOURCE = {
  uri: APP_URI,
  name: "Vercel Board",
  description: "Live Vercel Board view: feed, tasks, threads, attachments, viewSpec@1 layouts.",
  mimeType: APP_MIME,
  _meta: { ui: { prefersBorder: false } },
};
