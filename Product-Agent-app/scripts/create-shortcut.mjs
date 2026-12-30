/**
 * `npm run shortcut`: puts a "Product Agent" shortcut on the desktop, on Windows and macOS.
 * It runs scripts/start.mjs of this copy. A shortcut to another copy stays as it is.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startScript = path.join(appFolder, "scripts", "start.mjs");

/** `desktop` is for the tests. Returns the shortcut, and the folder of the copy it starts. */
export function createShortcut(desktop) {
  if (process.platform === "win32") return onWindows(desktop);
  if (process.platform === "darwin") return onMac(desktop);
  throw new Error("Only Windows and Mac have the shortcut.");
}

/** A copy that was deleted doesn't count. */
const startsAnother = (folder) => path.relative(folder, appFolder) !== "" && existsSync(folder);

function onWindows(desktop) {
  // The values go in as environment variables, so a quote in a folder name can't break the command
  const powershell = (command, values) => execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; ${command}`],
    { env: { ...process.env, ...values }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  ).trim();

  // Windows knows where the desktop is, also when OneDrive or the company moved it
  const file = path.join(desktop ?? powershell("[Environment]::GetFolderPath('Desktop')"), "Product Agent.lnk");
  // The older WScript.Shell can't handle every letter, such as the one in C:\Users\Ștefan on an English Windows
  const link = "$link = (New-Object -ComObject Shell.Application).NameSpace((Split-Path $env:PA_FILE)).ParseName((Split-Path $env:PA_FILE -Leaf)).GetLink;";
  if (existsSync(file)) {
    const folder = powershell(`${link} $link.WorkingDirectory`, { PA_FILE: file });
    if (folder && startsAnother(folder)) return { file, folder, created: false };
  }
  // Windows can only change a shortcut that is there, so start with an empty one. 7 is a minimized window.
  writeFileSync(file, "");
  try {
    powershell(
      `${link} $link.Path = $env:PA_NODE; $link.Arguments = '"' + $env:PA_SCRIPT + '"'; $link.WorkingDirectory = $env:PA_FOLDER; $link.SetIconLocation($env:PA_ICON, 0); $link.ShowCommand = 7; $link.Save()`,
      { PA_FILE: file, PA_NODE: process.execPath, PA_SCRIPT: startScript, PA_FOLDER: appFolder, PA_ICON: path.join(appFolder, "app", "favicon.ico") },
    );
  } catch (error) {
    rmSync(file, { force: true });
    throw error;
  }
  return { file, folder: appFolder, created: true };
}

function onMac(desktop = path.join(homedir(), "Desktop")) {
  const file = path.join(desktop, "Product Agent.command");
  const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;
  if (existsSync(file)) {
    const line = /^cd '(.*)'$/m.exec(readFileSync(file, "utf8"));
    const folder = line?.[1].replaceAll("'\\''", "'");
    if (folder && startsAnother(folder)) return { file, folder, created: false };
  }
  // An update can move Node to another folder, so today's folder is only the second choice
  writeFileSync(file, `#!/bin/sh
cd ${quote(appFolder)}
PATH="$PATH":${quote(path.dirname(process.execPath))}
exec node scripts/start.mjs
`);
  chmodSync(file, 0o755);
  return { file, folder: appFolder, created: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { file, folder, created } = createShortcut();
    console.log(created
      ? `Created the shortcut: ${file}`
      : `There is already a shortcut that starts another copy, so nothing changed.\nShortcut: ${file}\nThe copy it starts: ${folder}`);
  } catch (error) {
    console.error(`The shortcut wasn't created. ${String(error.stderr || error.message).trim()}\nProduct Agent works without it: run \`npm run dev\` in ${appFolder}`);
    process.exit(1);
  }
}
