// ensure-mcp-server-built.cjs
//
// Build the MCP server if it's missing or out of date. Runs as a Claude Code hook on:
//   - WorktreeCreate: hook input JSON carries the new worktree path
//   - SessionStart:   hook input has no worktree path; fall back to cwd
//
// Why: mcp-server/dist and mcp-server/node_modules are gitignored, so a
// fresh git worktree has nothing to spawn when .mcp.json references the
// built server. Without dist, the pa_* tools never register and skills
// that depend on the Product Agent MCP server break silently.
//
// The build itself lives in mcp-server/scripts/ensure-built.mjs, shared with
// the app's `npm run dev` and `npm run build`. No-op when already up to date.

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

function readStdin() {
  return new Promise((resolve) => {
    let buf = "";
    if (process.stdin.isTTY) return resolve("");
    process.stdin.on("data", (d) => (buf += d));
    process.stdin.on("end", () => resolve(buf));
  });
}

function pickPath(payload) {
  const candidates = [
    payload?.tool_input?.path,
    payload?.tool_input?.worktree_path,
    payload?.tool_input?.cwd,
    payload?.tool_response?.path,
    payload?.tool_response?.worktree_path,
    payload?.worktree_path,
    payload?.path,
    payload?.cwd,
  ];
  return candidates.find((p) => typeof p === "string" && p.length > 0) || "";
}

(async () => {
  const raw = await readStdin();
  let payload = {};
  if (raw.trim()) {
    try {
      payload = JSON.parse(raw);
    } catch {
      // ignore parse errors; we'll fall back to cwd
    }
  }

  const target = pickPath(payload) || process.cwd();

  const script = path.join(target, "mcp-server", "scripts", "ensure-built.mjs");

  // Skip if this doesn't look like the product-agent repo
  if (!fs.existsSync(script)) return;

  try {
    execFileSync(process.execPath, [script], { stdio: "inherit" });
  } catch {
    // The script has already printed what went wrong
    process.exitCode = 1;
  }
})();
