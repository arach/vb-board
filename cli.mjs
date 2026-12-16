#!/usr/bin/env node
import { existsSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const args = process.argv.slice(2);
const wantMcp =
  args.includes("--mcp") ||
  args.includes("--stdio") ||
  (!process.stdin.isTTY && !args.includes("--demo") && !args.includes("--open") && !args.includes("--no-open"));

if (!existsSync(here("./dist/board-view.html"))) {
  execFileSync(process.execPath, [here("./build.mjs")], { stdio: wantMcp ? "ignore" : "inherit" });
}

if (wantMcp) {
  const { serveStdio } = await import("./server.mjs");
  serveStdio();
} else {
  const forward = args.filter((a) => a !== "--no-open" && a !== "--open");
  const devArgs = [here("./dev-host.mjs"), ...(args.includes("--no-open") ? [] : ["--open"]), ...forward];
  const child = spawn(process.execPath, devArgs, { stdio: "inherit" });
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
  child.on("exit", (code) => process.exit(code ?? 0));
}
