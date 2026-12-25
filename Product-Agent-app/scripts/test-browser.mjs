/**
 * `npm run test:browser`: opens the app in a real browser and runs tests/browser/*.browser.ts.
 * To run other files, name them: `npm run test:browser -- path/to/mine.browser.ts`.
 *
 * It uses the production build, and builds first when the code changed since the last one.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const run = (args) => spawnSync(process.execPath, args, { stdio: "inherit" }).status ?? 1;

/** When something in here last changed. A folder's own time changes when a file in it is added or deleted. */
function lastChange(target) {
  if (!existsSync(target)) return 0;
  const info = statSync(target);
  if (!info.isDirectory()) return info.mtimeMs;
  return Math.max(info.mtimeMs, ...readdirSync(target).map((name) => lastChange(path.join(target, name))));
}

const sources = ["app", "components", "lib", "public", "instrumentation.ts", "next.config.ts", "package-lock.json", "postcss.config.mjs", "tsconfig.json"];
const isBuilt = existsSync(".next/BUILD_ID") && statSync(".next/BUILD_ID").mtimeMs > Math.max(...sources.map(lastChange));
if (!isBuilt) {
  console.log("The code changed since the last build, so building first.");
  const status = run([require.resolve("next/dist/bin/next"), "build"]);
  if (status !== 0) process.exit(status);
}

const named = process.argv.slice(2);
const files = named.length ? named : readdirSync("tests/browser").filter((f) => f.endsWith(".browser.ts")).map((f) => path.join("tests/browser", f));
process.exit(run(["--import", "tsx", "--test", "--test-concurrency=2", ...files]));
