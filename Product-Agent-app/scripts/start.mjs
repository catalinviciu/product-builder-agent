/**
 * The desktop shortcut runs this. It starts Product Agent in this window and opens it in
 * the browser. If the app is already running, it only opens the browser.
 *
 * Must run on Windows and macOS with Node built-ins only: when an installation is broken,
 * it still has to say what is wrong.
 */
import { spawn } from "node:child_process";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const appFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The options are for the tests. The coding agents find the app only on port 3000. */
export async function start({ port = 3000, command = `npm run dev -- --port ${port}`, open = openInBrowser } = {}) {
  const url = `http://localhost:${port}`;

  // After a second double-click, this waits until the first one has started the app
  const release = await takeTurn(port);
  try {
    if (await isInUse(port)) {
      console.log(`Something already runs at ${url}. Checking that it is Product Agent...`);
      if (await isProductAgent(url)) {
        await open(url);
        return 0;
      }
      await showMessage(open, "Product Agent can't start", `Another program is using ${url}. Close that program, then open Product Agent again.`);
      return 1;
    }

    console.log("Starting Product Agent. Close this window to stop it.\n");
    const app = spawn(command, { cwd: appFolder, shell: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    for (const [from, to] of [[app.stdout, process.stdout], [app.stderr, process.stderr]]) {
      from.setEncoding("utf8").on("data", (text) => {
        to.write(text);
        // npm and Next.js put their own names on the window
        process.title = "Product Agent - close this window to stop it";
        output = (output + text).slice(-5000);
      });
    }
    let stopped = false;
    const end = new Promise((done) => app.on("close", (code) => {
      stopped = true;
      done(code);
    }));

    // No time limit: the first start can take minutes, and a start that fails ends by itself
    while (!stopped && !(await isInUse(port))) await Promise.race([sleep(300), end]);
    const started = !stopped;
    if (started) {
      release();
      await open(url);
    }

    const code = await end;
    if (started && code === 0) return 0;
    const title = started ? "Product Agent stopped" : "Product Agent didn't start";
    await showMessage(open, title, "Give the text below to your coding agent and ask it to fix the problem.", stripVTControlCharacters(output).trim());
    return 1;
  } finally {
    release();
  }
}

/** Only one start at a time. Returns what ends this turn. */
async function takeTurn(port) {
  const file = path.join(tmpdir(), `product-agent-start-${port}`);
  for (;;) {
    try {
      writeFileSync(file, String(process.pid), { flag: "wx" });
      let mine = true;
      return () => {
        if (mine) rmSync(file, { force: true });
        mine = false;
      };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    if (isLeftover(file)) rmSync(file, { force: true });
    else await sleep(300);
  }
}

/** The file of a start whose window was closed. After ten minutes, its number may belong to another program. */
function isLeftover(file) {
  try {
    if (Date.now() - statSync(file).mtimeMs > 600_000) return true;
    const pid = Number(readFileSync(file, "utf8"));
    // Another start made the file a moment ago and hasn't written its number yet
    if (!pid) return false;
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error.code === "ESRCH";
  }
}

/** Other programs may listen on only one of the two addresses that `localhost` stands for. */
async function isInUse(port) {
  const answers = await Promise.all(["127.0.0.1", "::1"].map((host) => new Promise((done) => {
    const socket = net.connect({ host, port });
    socket.on("connect", () => done(true)).on("error", () => done(false)).on("close", () => done(false));
    socket.setTimeout(2000, () => socket.destroy());
    socket.on("connect", () => socket.destroy());
  })));
  return answers.includes(true);
}

/** The first page can take a minute or more, when the app has just started. */
async function isProductAgent(url) {
  try {
    const page = await fetch(url, { signal: AbortSignal.timeout(180_000) });
    return (await page.text()).includes("<title>Product Agent</title>");
  } catch {
    return false;
  }
}

async function openInBrowser(url) {
  const [program, args] = process.platform === "win32" ? ["cmd", ["/c", "start", url]] : ["open", [url]];
  await new Promise((done) => {
    spawn(program, args, { stdio: "ignore", windowsHide: true }).on("close", done).on("error", done);
  });
}

/** Shows a page in the browser, because the window is minimized on Windows. */
async function showMessage(open, title, text, details = "") {
  console.error(`\n${title}. ${text}`);
  const safe = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  const page = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${safe(title)}</title>
<style>:root { color-scheme: light dark } body { font: 16px/1.5 system-ui; max-width: 45rem; margin: 4rem auto; padding: 0 1rem } pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px }</style>
<h1>${safe(title)}</h1><p>${safe(text)}</p>${details && `<pre>${safe(details)}</pre>`}</html>`;
  let shown;
  const seen = new Promise((done) => (shown = done));
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" }).end(page, shown);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  await open(`http://127.0.0.1:${server.address().port}`);
  await Promise.race([seen, sleep(60_000, undefined, { ref: false })]);
  server.close();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The shortcut starts Node by its full path, so `npm` may not be on the PATH
  process.env.PATH = `${process.env.PATH ?? ""}${path.delimiter}${path.dirname(process.execPath)}`;
  start().then((code) => process.exit(code));
}
