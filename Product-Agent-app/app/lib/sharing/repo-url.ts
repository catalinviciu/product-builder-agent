import { SharingError } from "./errors";
import type { RepoHost } from "./types";

export interface RepoLink {
  /** The link as given to Git. */
  url: string;
  repoName: string;
  webUrl: string;
  host: RepoHost;
  ssh: boolean;
}

const NOT_A_REPO = "Paste the link of a GitLab or GitHub repo.";
/** Addresses that are only there for SSH, for networks that block its usual port, and their website. */
const WEBSITE_OF: Record<string, string> = {
  "ssh.github.com": "github.com",
  "altssh.gitlab.com": "gitlab.com",
  "altssh.bitbucket.org": "bitbucket.org",
};
const HAS_SECRET = "Remove the password or token from the link.";

/**
 * Only web and SSH addresses get through. Git also accepts local paths and
 * helpers such as ext:: that run commands, so anything else is refused.
 */
export function parseRepoUrl(input: unknown): RepoLink {
  const url = typeof input === "string" ? input.trim().replace(/\/+$/, "") : "";
  if (!url || url.startsWith("-") || /[\s\\\x00-\x1f\x7f]/.test(url)) throw new SharingError(NOT_A_REPO);

  const web = /^(https?|ssh):\/\//i.exec(url);
  if (web) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new SharingError(NOT_A_REPO);
    }
    const scheme = web[1].toLowerCase();
    const ssh = scheme === "ssh";
    if (parsed.password || (!ssh && parsed.username)) throw new SharingError(HAS_SECRET);
    if (parsed.search || parsed.hash || parsed.username.startsWith("-")) throw new SharingError(NOT_A_REPO);
    const port = ssh || !parsed.port ? "" : `:${parsed.port}`;
    return link(url, parsed.hostname, port, parsed.pathname, scheme === "http" ? "http" : "https", ssh);
  }

  const scp = /^([A-Za-z0-9._-]+)@([A-Za-z0-9.-]+):(?!\/\/)(.+)$/.exec(url);
  if (scp && !scp[1].startsWith("-")) return link(url, scp[2], "", scp[3], "https", true);
  throw new SharingError(NOT_A_REPO);
}

function link(url: string, hostname: string, port: string, rawPath: string, scheme: string, ssh: boolean): RepoLink {
  const path = rawPath.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "");
  if (!hostname || hostname.startsWith("-") || hostname.includes("%") || !path) throw new SharingError(NOT_A_REPO);
  const name = hostname.toLowerCase();
  const host: RepoHost = name.includes("github") ? "github" : name.includes("gitlab") ? "gitlab" : "other";
  const website = (ssh && WEBSITE_OF[name]) || hostname;
  return { url, repoName: path, webUrl: `${scheme}://${website}${port}/${path}`, host, ssh };
}
