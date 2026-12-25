/**
 * Tells if anyone can read a repo without signing in. It asks a second time, with none of the person's
 * sign-ins, after the app has read the repo with them.
 */
import fs from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { runGit } from "./git";
import { probeRepo } from "./repo-copy";
import type { RepoLink } from "./repo-url";
import type { RepoAccess } from "./types";

const API_LIMIT_MS = 10_000;

/** Every public repo here can be read on its web address, so a sign-in question there means private. */
const OPEN_WEBSITES = new Set(["github.com", "bitbucket.org"]);

/** Asks for a sign-in for a repo of a "limited" owner, which anyone with an account can read. And anyone can get one. */
const isCodeberg = (hostname: string) => hostname === "codeberg.org";

/** How the computer reaches the internet. Everything else in Git's settings can hold a sign-in, so it stays out. */
const CONNECTION_SETTINGS = new Set([
  "http.proxy", "http.sslcainfo", "http.sslcapath", "http.sslbackend", "http.sslverify",
  "http.schannelusesslcainfo", "http.schannelcheckrevoke",
]);

/** `isEmpty`: the read with the person's own sign-in found that nothing was ever pushed. */
export async function readAccess(link: RepoLink, isEmpty: boolean): Promise<RepoAccess> {
  const answer = await readAnonymously(link, isEmpty);
  const { hostname } = new URL(link.webUrl);
  if (answer === "private" && isCodeberg(hostname)) return "unknown";
  // The web address of an SSH link is a guess. A GitLab that only allows SSH asks for a sign-in there, also for public projects.
  const isGuess = link.ssh && !OPEN_WEBSITES.has(hostname);
  return answer === "private" && isGuess ? askGitLab(link) : answer;
}

async function readAnonymously(link: RepoLink, isEmpty: boolean): Promise<RepoAccess> {
  const url = link.ssh ? link.webUrl : link.url;
  let home: string | undefined;
  try {
    const settings = await connectionSettings(url);
    home = await fs.mkdtemp(path.join(tmpdir(), "product-agent-anonymous-"));
    // A bare repo by hand: `git init` can copy settings from a template
    await Promise.all(["objects", "refs"].map((name) => fs.mkdir(path.join(home!, name))));
    await fs.writeFile(path.join(home, "HEAD"), "ref: refs/heads/main\n");
    await fs.writeFile(path.join(home, "no-settings"), "");
    const { stdout } = await runGit(home, ["ls-remote", "--", url, "HEAD"], { env: anonymousEnv(home, settings) });
    // Without a version in it, the answer can also come from a web page
    return isEmpty || /^[0-9a-f]{40,}\tHEAD$/m.test(stdout.toString("utf-8")) ? "public" : "unknown";
  } catch (err) {
    // Only when Git was asked for a sign-in. A proxy or firewall can refuse in other ways.
    return /could not read Username for|returned error: 401/.test(String(err)) ? "private" : "unknown";
  } finally {
    if (home) await fs.rm(home, { recursive: true, force: true }).catch(() => {});
  }
}

/** The person's own settings for reaching this address, as [name, value]. */
async function connectionSettings(url: string): Promise<[string, string][]> {
  // Fails when there are none
  const found = await runGit(await probeRepo(), ["config", "-z", "--type=path", "--get-urlmatch", "http", url]).catch(() => null);
  return (found?.stdout.toString("utf-8") ?? "").split("\0").flatMap((entry): [string, string][] => {
    const [name, ...value] = entry.split("\n");
    return CONNECTION_SETTINGS.has(name.toLowerCase()) ? [[name, value.join("\n")]] : [];
  });
}

function anonymousEnv(home: string, settings: [string, string][]): Record<string, string | undefined> {
  // Passed on this way because a proxy address can hold a password, and other programs can read the command
  const config = [...settings, ["http.emptyAuth", "false"]];
  return {
    // No saved sign-ins (.netrc) and no settings files
    HOME: home,
    USERPROFILE: home,
    GIT_CONFIG_GLOBAL: path.join(home, "no-settings"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_PARAMETERS: undefined,
    GIT_CONFIG_COUNT: String(config.length),
    ...Object.fromEntries(config.flatMap(([name, value], i) => [[`GIT_CONFIG_KEY_${i}`, name], [`GIT_CONFIG_VALUE_${i}`, value]])),
    // A certificate of the person is a sign-in too
    GIT_SSL_CERT: undefined,
    GIT_SSL_KEY: undefined,
  };
}

/** GitLab says without a sign-in if a project is public. */
async function askGitLab({ webUrl, repoName }: RepoLink): Promise<RepoAccess> {
  try {
    const res = await fetch(`${new URL(webUrl).origin}/api/v4/projects/${encodeURIComponent(repoName)}`, {
      credentials: "omit",
      signal: AbortSignal.timeout(API_LIMIT_MS),
    });
    const reply = (await res.json()) as { path_with_namespace?: unknown; message?: unknown } | null;
    if (res.status === 200 && typeof reply?.path_with_namespace === "string") return "public";
    return res.status === 404 && reply?.message === "404 Project Not Found" ? "private" : "unknown";
  } catch {
    return "unknown";
  }
}
