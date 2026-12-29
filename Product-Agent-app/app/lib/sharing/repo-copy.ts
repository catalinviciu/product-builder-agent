/**
 * The app's own hidden bare copy of each repo, so it never touches anyone's
 * checkout. It can be rebuilt from the repo at any time.
 */
import fs from "fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
import { SharingError } from "./errors";
import { runGit, type GitOptions } from "./git";
import { lastInLine, withLock } from "./locks";
import type { RepoLink } from "./repo-url";

const REPOS_DIR = path.join(process.cwd(), "data", "sharing", "repos");
const APPROVED = "refs/pa/approved";
export const SHARED_DIR = "product-agent";
const NO_DEFAULT_BRANCH = "This repo's default branch doesn't exist. Set one in the repo's settings and try again.";

export const sharedPath = (productLineId: string) => `${SHARED_DIR}/${productLineId}.json`;

export interface RepoCopy {
  link: RepoLink;
  gitDir: string;
  /** The repo's default branch, where approved versions live. */
  branch: string;
  /** True when nothing was ever pushed, so the default branch doesn't exist yet. */
  empty: boolean;
  /** Environment for commands that talk to the repo. */
  env: Record<string, string>;
}

export function withRepoLock<T>(link: RepoLink, fn: () => Promise<T>): Promise<T> {
  return withLock(`repo:${link.url}`, fn);
}

/** Stays the same until another push, pull or other action on this repo starts. */
export const lastRepoAction = (link: RepoLink) => lastInLine(`repo:${link.url}`);

function repoDir(name: string): string {
  return path.join(REPOS_DIR, `${name}.git`);
}

const copyName = (link: RepoLink) => createHash("sha256").update(link.url).digest("hex").slice(0, 32);

/** An empty repo for commands that only ask questions. */
export async function probeRepo(): Promise<string> {
  const probe = repoDir("_probe");
  await withLock("repo-probe", () => initBare(probe));
  return probe;
}

async function initBare(gitDir: string): Promise<void> {
  try {
    await fs.access(path.join(gitDir, "HEAD"));
  } catch {
    await fs.mkdir(gitDir, { recursive: true });
    await runGit(gitDir, ["init", "--bare", "--quiet"]);
  }
}

/** Without a terminal, SSH must fail instead of waiting for a password. */
async function remoteEnv(link: RepoLink, gitDir: string): Promise<Record<string, string>> {
  if (!link.ssh || process.env.GIT_SSH_COMMAND || process.env.GIT_SSH) return {};
  const configured = await runGit(gitDir, ["config", "--get", "core.sshCommand"]).then(
    () => true,
    () => false
  );
  return configured ? {} : { GIT_SSH_COMMAND: "ssh -oBatchMode=yes" };
}

/** Proves the repo can be read and returns its default branch, or null when the repo is empty. */
export async function readDefaultBranch(link: RepoLink): Promise<string | null> {
  const probe = await probeRepo();
  const env = await remoteEnv(link, probe);
  const { stdout } = await runGit(probe, ["ls-remote", "--symref", "--", link.url, "HEAD"], { env });
  const output = stdout.toString("utf-8");
  const branch = /^ref: refs\/heads\/(.+)\tHEAD$/m.exec(output)?.[1];
  if (branch && /^[0-9a-f]{40,}\tHEAD$/m.test(output)) return branch;

  const all = await runGit(probe, ["ls-remote", "--", link.url], { env });
  if (all.stdout.toString("utf-8").trim()) throw new SharingError(NO_DEFAULT_BRANCH);
  return null;
}

/**
 * Starts the hidden copy over for an empty repo. Only a clone tells which
 * default branch the server expects. Servers that don't say get "main".
 */
async function cloneEmpty(link: RepoLink, gitDir: string): Promise<RepoCopy> {
  const probe = await probeRepo();
  await fs.rm(gitDir, { recursive: true, force: true });
  const env = await remoteEnv(link, probe);
  await runGit(probe, ["-c", "init.defaultBranch=main", "clone", "--bare", "--quiet", "--", link.url, gitDir], { env });
  const { stdout } = await runGit(gitDir, ["symbolic-ref", "--short", "HEAD"]);
  return { link, gitDir, branch: stdout.toString("utf-8").trim(), empty: true, env };
}

/** Brings the hidden copy up to date. Call inside withRepoLock. */
export const syncRepo = (link: RepoLink) => syncCopy(link, "");

/** For looking in the background. It has a copy of its own, so a push or pull never waits for it. */
export const withCheckedRepo = <T>(link: RepoLink, fn: (copy: RepoCopy) => Promise<T>): Promise<T> =>
  withLock(`check:${link.url}`, async () => fn(await syncCopy(link, "-check")));

async function syncCopy(link: RepoLink, suffix: string): Promise<RepoCopy> {
  const branch = await readDefaultBranch(link);
  const gitDir = repoDir(copyName(link) + suffix);
  if (branch === null) return cloneEmpty(link, gitDir);
  try {
    await initBare(gitDir);
    await runGit(gitDir, ["config", "remote.origin.url", link.url]);
    const env = await remoteEnv(link, gitDir);
    await runGit(
      gitDir,
      ["fetch", "--no-tags", "--filter=blob:none", "--progress", "origin", `+refs/heads/${branch}:${APPROVED}`],
      { env }
    );
    return { link, gitDir, branch, empty: false, env };
  } catch (err) {
    // A stopped fetch can leave lock files that would fail every later one
    await fs.rm(gitDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

/** The hidden copy as the last push or pull left it. Git can't ask the repo for what is missing in it. Call inside withRepoLock. */
export function localCopy(link: RepoLink): RepoCopy {
  return { link, gitDir: repoDir(copyName(link)), branch: "", empty: false, env: { GIT_ALLOW_PROTOCOL: "none" } };
}

function git(copy: RepoCopy, args: string[], options: GitOptions = {}) {
  return runGit(copy.gitDir, args, { ...options, env: { ...copy.env, ...options.env } });
}

const text = async (copy: RepoCopy, args: string[], options?: GitOptions) =>
  (await git(copy, args, options)).stdout.toString("utf-8").trim();

/** Files in the approved product-agent folder, with their blob ids. */
export async function listSharedFiles(copy: RepoCopy): Promise<{ name: string; blob: string }[]> {
  if (copy.empty) return [];
  const { stdout } = await git(copy, ["ls-tree", "-z", APPROVED, "--", `${SHARED_DIR}/`]);
  return stdout
    .toString("utf-8")
    .split("\0")
    .flatMap((entry) => {
      const match = /^100\d+ blob ([0-9a-f]+)\t(.+)$/.exec(entry);
      return match ? [{ name: match[2].slice(SHARED_DIR.length + 1), blob: match[1] }] : [];
    });
}

export async function approvedBlob(copy: RepoCopy, productLineId: string): Promise<string | null> {
  const file = `${productLineId}.json`;
  return (await listSharedFiles(copy)).find((f) => f.name === file)?.blob ?? null;
}

export const approvedCommit = (copy: RepoCopy) => text(copy, ["rev-parse", APPROVED]);

/** Whether this commit is part of what's approved, as it is after a merge commit. */
export function isInApproved(copy: RepoCopy, commit: string): Promise<boolean> {
  // One that isn't in the copy wasn't merged, so Git doesn't have to ask the repo for it
  return git(copy, ["merge-base", "--is-ancestor", commit, APPROVED], { env: { GIT_ALLOW_PROTOCOL: "none" } }).then(() => true, () => false);
}

/** Every version this file has had on the approved branch, newest first, with those on branches that were merged into it. */
export const approvedHistory = (copy: RepoCopy, file: string) => fileHistory(copy, file, [APPROVED]);

/**
 * Only the versions that were the approved one, newest first. With `after`, only those that came after that commit.
 * Someone's merged branch can hold an older version, and that one wasn't approved again.
 */
export const approvedVersions = (copy: RepoCopy, file: string, after?: string) =>
  fileHistory(copy, file, ["--first-parent", after ? `${after}..${APPROVED}` : APPROVED]);

async function fileHistory(copy: RepoCopy, file: string, commits: string[]): Promise<string[]> {
  if (copy.empty) return [];
  const { stdout } = await git(copy, [
    // A file name can have characters that Git would read as a pattern
    "--literal-pathspecs", "log", "--raw", "--no-abbrev", "--no-renames", "--full-history", "--topo-order", "-m", "--format=",
    ...commits, "--", file,
  ]);
  return stdout
    .toString("utf-8")
    .split("\n")
    .filter((line) => line.startsWith(":"))
    .map((line) => line.split(" ")[3])
    .filter((blob) => !/^0+$/.test(blob));
}

export async function readBlob(copy: RepoCopy, blob: string): Promise<string> {
  return (await git(copy, ["cat-file", "blob", blob])).stdout.toString("utf-8");
}

export async function writeBlob(copy: RepoCopy, content: string): Promise<string> {
  return text(copy, ["hash-object", "-w", "--stdin"], { input: content });
}

export interface PushedBranch {
  tip: string;
  /** Everything on it is approved, as it is after a merge. */
  isMerged: boolean;
  /** Files it changes, with their blob ids. `before` is the one it started from, all zeros for a new file. */
  files: { path: string; blob: string; before: string }[];
  /** What the next commit on it needs as parents, so it also has everything that was approved since. */
  parents: string[];
}

/** The newest commit on the branch of an earlier push. Null when the repo doesn't have that branch anymore. */
export async function pushedTip(copy: RepoCopy, branch: string): Promise<string | null> {
  // With a star, Git doesn't mind when the branch is gone, and removes the old one here
  await git(copy, ["fetch", "--no-tags", "--prune", "--filter=blob:none", "--progress", "origin", `+refs/heads/${branch}*:refs/pa/pushed/${branch}*`]);
  return (await text(copy, ["for-each-ref", "--format=%(objectname)", `refs/pa/pushed/${branch}`])) || null;
}

/** The branch of an earlier push, as it is in the repo now. Null when it was deleted, or has nothing in common with what's approved. */
export async function readPushedBranch(copy: RepoCopy, branch: string): Promise<PushedBranch | null> {
  const tip = await pushedTip(copy, branch);
  return tip ? compareBranch(copy, tip) : null;
}

export async function compareBranch(copy: RepoCopy, tip: string): Promise<PushedBranch | null> {
  const approved = await approvedCommit(copy);
  const shared = await text(copy, ["merge-base", APPROVED, tip]).catch(() => null);
  if (!shared) return null;
  const { stdout } = await git(copy, ["diff-tree", "-r", "-z", "--no-renames", "--no-abbrev", shared, tip]);
  // Each change is ":<modes> <old blob> <new blob> <status>", and then the path
  const parts = stdout.toString("utf-8").split("\0").filter(Boolean);
  const files = parts.flatMap((part, i) => (i % 2 === 0 ? [{ before: part.split(" ")[2], blob: part.split(" ")[3], path: parts[i + 1] }] : []));
  return { tip, isMerged: shared === tip, files, parents: shared === approved ? [tip] : [tip, approved] };
}

/**
 * A commit with the approved version of the repo and this one file. It goes on top of `parents`, or of the
 * approved version. In an empty repo it is the first commit.
 */
export async function commitFile(
  copy: RepoCopy, file: string, blob: string, message: string, parents = copy.empty ? [] : [APPROVED],
): Promise<string> {
  const index = path.join(copy.gitDir, `pa-index-${randomUUID()}`);
  const env = { GIT_INDEX_FILE: index };
  try {
    if (!copy.empty) await git(copy, ["read-tree", APPROVED], { env });
    await git(copy, ["update-index", "--add", "--cacheinfo", `100644,${blob},${file}`], { env });
    const tree = await text(copy, ["write-tree", "--missing-ok"], { env });
    return await text(copy, ["commit-tree", tree, ...parents.flatMap((parent) => ["-p", parent]), "-F", "-"], { input: message });
  } finally {
    await fs.rm(index, { force: true }).catch(() => {});
  }
}

/** Returns what Git and the server printed, which can hold the address for creating the request. */
export async function pushBranch(copy: RepoCopy, commit: string, branch: string): Promise<string> {
  return (await git(copy, ["push", "--progress", "origin", `${commit}:refs/heads/${branch}`])).stderr;
}
