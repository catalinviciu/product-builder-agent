// Build the MCP server if it's missing or out of date. No-op otherwise.
//
// Called by `npm run dev` and `npm run build` in Product-Agent-app/, and by
// the Claude Code hook in .claude/hooks/ensure-mcp-server-built.cjs.
//
//   --optional   Warn instead of failing, so the app still starts when the
//                MCP server can't be built (used by `npm run dev`).
//
// Freshness is judged by file contents, not timestamps, so git pulls and
// branch switches are picked up. Must run on Windows, macOS and Linux, before
// any dependencies are installed: Node built-ins only.

import { createHash } from "node:crypto";
import { execFileSync, execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = path.join(root, "dist/mcp-server/src/server.js");
const tsc = path.join(root, "node_modules/typescript/bin/tsc");
const depsStamp = path.join(root, "node_modules/.deps-hash");
const buildStamp = path.join(root, "dist/.build-hash");

function hashFiles(files) {
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(path.relative(root, file).replaceAll("\\", "/") + "\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function readStamp(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function ensureBuilt() {
  const depsHash = hashFiles([
    path.join(root, "package.json"),
    path.join(root, "package-lock.json"),
  ]);
  const sources = readdirSync(path.join(root, "src"), { recursive: true })
    .filter((name) => name.endsWith(".ts"))
    .sort()
    .map((name) => path.join(root, "src", name));
  const buildHash = hashFiles([
    path.join(root, "package-lock.json"),
    path.join(root, "tsconfig.json"),
    // The MCP server compiles the app's schemas in; keep in step with
    // "include" in tsconfig.json.
    path.join(root, "../Product-Agent-app/app/lib/schemas.ts"),
    ...sources,
  ]);

  const depsFresh = existsSync(tsc) && readStamp(depsStamp) === depsHash;
  if (depsFresh && existsSync(server) && readStamp(buildStamp) === buildHash) {
    return;
  }

  console.log("Building the MCP server...");
  if (!depsFresh) {
    // A shell string, not execFile: Node refuses to run npm.cmd on Windows
    // without a shell.
    execSync("npm ci --include=dev", { cwd: root, stdio: "inherit" });
    writeFileSync(depsStamp, depsHash);
  }
  // noEmitOnError: a failed build leaves the last working one in place.
  execFileSync(process.execPath, [tsc, "--noEmitOnError"], {
    cwd: root,
    stdio: "inherit",
  });
  writeFileSync(buildStamp, buildHash);
  console.log(
    "MCP server built. If your AI agent is already open, restart it to load the new version.",
  );
}

try {
  ensureBuilt();
} catch (error) {
  console.error(`\nMCP server build failed: ${error.message}`);
  if (process.argv.includes("--optional")) {
    console.error(
      "The app will still start, but AI agents may not be able to connect to it, or may use an older MCP server.\n",
    );
  } else {
    process.exitCode = 1;
  }
}
