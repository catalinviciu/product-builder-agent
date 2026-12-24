/**
 * `npm test`: types, lint and every tests/*.test.ts file, all at the same time.
 * Exits with 1 when any of them fails.
 */
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
/** The script behind a package's command, so it runs the same on Windows without a shell. */
const command = (name, bin = name) => {
  const manifest = require.resolve(`${name}/package.json`);
  const { bin: bins } = require(manifest);
  return path.join(path.dirname(manifest), typeof bins === "string" ? bins : bins[bin]);
};

const tests = readdirSync("tests").filter((f) => f.endsWith(".test.ts")).map((f) => path.join("tests", f));
if (tests.length === 0) {
  console.error("No test files found in tests/.");
  process.exit(1);
}

const checks = [
  ["Types", [command("typescript", "tsc"), "--noEmit"]],
  ["Lint", [command("eslint")]],
  // Most test files start many Git programs, so more files at once would only slow each other down
  ["Tests", ["--import", "tsx", "--test", "--test-concurrency=4", ...tests]],
];

function run([name, args]) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => {
      // Lint warnings don't fail the check, so a pass shows only their count
      const shown = code === 0 && name === "Lint" ? output.trim().split("\n").at(-1) : output.trim();
      const seconds = ((Date.now() - started) / 1000).toFixed(0);
      console.log(`\n=== ${name}: ${code === 0 ? "passed" : "FAILED"} (${seconds}s)\n${shown}`);
      done({ name, ok: code === 0 });
    });
  });
}

const results = await Promise.all(checks.map(run));
const failed = results.filter((r) => !r.ok).map((r) => r.name);
console.log(failed.length ? `\nFAILED: ${failed.join(", ")}` : "\nEverything passed.");
process.exit(failed.length ? 1 : 0);
