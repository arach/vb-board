#!/usr/bin/env node
// Headless Chrome captures of the MCP App (through the dev host's AppBridge) and the bare component.
// Needs puppeteer-core (not a dependency): `npm i --no-save puppeteer-core`, or VB_PUPPETEER=/path/to/node_modules/puppeteer-core
// Chrome: CHROME_PATH, default /Applications/Google Chrome.app. Writes docs/screens/*.png.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const pp = (await import(process.env.VB_PUPPETEER ? `${process.env.VB_PUPPETEER}/lib/puppeteer/puppeteer-core.js` : "puppeteer-core")).default;
const root = fileURLToPath(new URL("..", import.meta.url));
const PORT = 43248;
const host = spawn(process.execPath, [`${root}dev-host.mjs`], { env: { ...process.env, VB_DEV_PORT: String(PORT) }, stdio: ["ignore", "pipe", "inherit"] });
await new Promise((r) => host.stdout.once("data", r));
const base = `http://127.0.0.1:${PORT}`;
// Hold one lease as this server so the captures show "epoch N · M:SS left · yours" and the settling actions.
const post = async (op, body) => (await fetch(`${base}/tasks/${op}`, { method: "POST", body: JSON.stringify(body) })).json();
const ready = (await post("list", { channel: "work" })).tasks?.find((t) => t.state === "ready");
if (ready) await post("claim", { taskId: ready.id });
const spec = JSON.stringify({
  title: "Release ops",
  layout: "split",
  blocks: [{ type: "status-strip", channel: "work" }, { type: "task-list", channel: "work", filter: "open" }, { type: "thread-focus", messageId: "2" }, { type: "attachment-strip", channel: "general" }, { type: "feed", channel: "deploys", limit: 3 }],
});
const shots = [
  ["inline-dark-overview", "/?theme=dark&lens=overview&channel=work&w=640", 680, 900],
  ["inline-light-overview", "/?theme=light&lens=overview&channel=work&w=640", 680, 900],
  ["inline-dark-tasks", "/?theme=dark&lens=tasks&channel=work&w=640", 680, 900],
  ["inline-dark-peek", "/?theme=dark&lens=tasks&channel=work&w=640", 680, 900, "line:16"],
  ["inline-dark-560", "/?theme=dark&lens=overview&channel=work&w=560", 600, 900],
  ["component-dark-inline", "/component?theme=dark&mode=inline&w=640", 720, 480],
  ["component-light-inline", "/component?theme=light&mode=inline&w=640", 720, 480],
  ["nav-dark-inline-boards", "/component?theme=dark&mode=inline&w=640", 720, 480, "menu:boards"],
  ["nav-light-inline-channels", "/component?theme=light&mode=inline&w=640", 720, 480, "menu:channels"],
  ["nav-dark-pane-boards", "/component?theme=dark&mode=embed", 1100, 640, "menu:boards"],
  ["pane-dark-overview", "/?theme=dark&mode=pane&w=1280&lens=overview&channel=work", 1312, 820],
  ["inline-dark-feed", "/?theme=dark&w=640", 680, 900],
  ["inline-light-feed", "/?theme=light&w=640", 680, 900],
  ["inline-light-tasks", "/?theme=light&lens=tasks&channel=work&w=640", 680, 900],
  ["inline-dark-deploys", "/?theme=dark&channel=deploys&w=640", 680, 900],
  ["inline-light-spec", `/?theme=light&w=640&spec=${encodeURIComponent(JSON.stringify({ title: "Work at a glance", blocks: [{ type: "status-strip", channel: "work" }, { type: "task-list", channel: "work", filter: "open" }] }))}`, 680, 900],
  ["pane-dark-wide", "/?theme=dark&mode=pane&w=1280", 1312, 820, "2"],
  ["pane-light-wide", "/?theme=light&mode=pane&w=1280&channel=work", 1312, 820, "16"],
  ["pane-dark-spec", `/?theme=dark&mode=pane&w=1280&spec=${encodeURIComponent(spec)}`, 1312, 900],
  ["pane-light-narrow-threads", "/?theme=light&mode=pane&w=480&lens=threads&channel=work", 512, 760],
  ["component-light-embed", "/component?theme=light&mode=embed", 1100, 760],
  ["component-dark-files", "/component?theme=dark&mode=embed&lens=attachments", 900, 560],
];
const browser = await pp.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--force-color-profile=srgb"] });
const errors = [];
try {
  for (const [name, path, w, h, select] of shots) {
    const page = await browser.newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
    await page.goto(base + path + (path.includes("?") ? "&" : "?") + "shot=1");
    await page.waitForSelector("body[data-ready]", { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 600));
    const frame = page.frames().find((f) => f !== page.mainFrame()) || page.mainFrame();
    await frame.waitForSelector(".vb-thread, .vb-row, .vb-line, .vb-act-row, .vb-tile, .vb-section, .vb-ov-strip, .vb-empty", { timeout: 10000 }).catch(() => errors.push(`${name}: nothing rendered`));
    if (select?.startsWith("menu:")) {
      // Two boards, so the board switcher is live; then open the requested menu.
      await page.evaluate(() => {
        const v = window.vbView.state.view;
        window.vbView.update({ ...v, boards: [{ name: v.board.name, label: v.board.label || v.board.name, current: true }, { name: "scout-field-guide", label: "scout-field-guide" }] });
      });
      await page.click(`[data-menu="${select.slice(5)}"]`).catch((e) => errors.push(`${name}: menu ${e.message}`));
      await new Promise((r) => setTimeout(r, 200));
    } else if (select) {
      const sel = select.startsWith("line:") ? `.vb-line[data-thread="${select.slice(5)}"] .vb-line-title` : `.vb-msg[data-thread="${select}"] .vb-text, .vb-msg[data-thread="${select}"] .vb-name`;
      await frame.click(sel).catch((e) => errors.push(`${name}: select ${e.message}`));
      await new Promise((r) => setTimeout(r, 400));
    }
    if (!path.includes("mode=pane") && !path.startsWith("/component")) {
      const el = await page.$("iframe");
      await el.screenshot({ path: `${root}docs/screens/${name}.png` });
    } else await page.screenshot({ path: `${root}docs/screens/${name}.png` });
    console.log(`docs/screens/${name}.png`);
    await page.close();
  }
} finally {
  await browser.close();
  host.kill();
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
