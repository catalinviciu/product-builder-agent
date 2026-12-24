import { spawn, type ChildProcess } from "child_process";
import { SharingError } from "./errors";

const SILENCE_LIMIT_MS = 30_000;
const PROGRESS_LINE = /\d+% \(|(Enumerating|Counting|Compressing|Writing|Receiving|Unpacking) objects|Resolving deltas|Delta compression|^(remote:\s*)?Total \d+/;

export interface GitOptions {
  input?: string;
  /** Undefined takes a variable away. */
  env?: Record<string, string | undefined>;
}

export interface GitResult {
  stdout: Buffer;
  stderr: string;
}

/** Runs Git with no shell and no way to prompt. Throws SharingError with Git's own message. */
export function runGit(gitDir: string, args: string[], options: GitOptions = {}): Promise<GitResult> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    LC_ALL: "C",
  };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  Object.assign(env, options.env);

  return new Promise((resolve, reject) => {
    const child = spawn("git", [`--git-dir=${gitDir}`, ...args], {
      env,
      shell: false,
      windowsHide: true,
      // Gives Git its own process group, so its helpers can be stopped with it
      detached: process.platform !== "win32",
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let timer: NodeJS.Timeout;

    const waitForOutput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        killTree(child);
        child.stdout?.destroy();
        child.stderr?.destroy();
        reject(new SharingError("The repo did not answer."));
      }, SILENCE_LIMIT_MS);
    };
    const collect = (into: Buffer[]) => (chunk: Buffer) => {
      into.push(chunk);
      waitForOutput();
    };

    waitForOutput();
    child.stdout?.on("data", collect(stdout));
    child.stderr?.on("data", collect(stderr));
    child.on("error", (err: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        new SharingError(
          err.code === "ENOENT"
            ? "Git was not found on this computer. Install Git and try again."
            : err.message
        )
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const errorText = Buffer.concat(stderr).toString("utf-8");
      if (code === 0) resolve({ stdout: Buffer.concat(stdout), stderr: errorText });
      else {
        const error = new SharingError(readableError(errorText) || `Git stopped with code ${code}.`);
        error.refused = errorText.includes("[remote rejected]");
        error.signIn = NO_SIGN_IN.test(errorText);
        reject(error);
      }
    });
    // Git can exit before reading its input
    child.stdin?.on("error", () => {});
    child.stdin?.end(options.input ?? "");
  });
}

const NO_SIGN_IN = /could not read (Username|Password)|Authentication failed|user interactivity has been disabled|Invalid username or|Access denied|Permission denied \(|returned error: 401/i;
const NO_IDENTITY = /Please tell me who you are|empty ident name|unable to auto-detect email address/i;

function readableError(stderr: string): string {
  if (NO_IDENTITY.test(stderr)) {
    return "Git doesn't know your name and email yet. Set them with git config --global user.name and git config --global user.email, then try again.";
  }
  return stderr
    .split(/[\r\n]+/)
    .filter((line) => line.trim() && !PROGRESS_LINE.test(line))
    .map((line) => line.replace(/fatal: /g, "").trim())
    .join(" ")
    .slice(0, 500);
}

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on("error", () => child.kill());
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}
