/**
 * data/sharing/links.json: which product lines are linked to a repo, and what
 * each last got from it and sent to it. Only the server reads it. Write it only
 * inside the store mutex.
 */
import fs from "fs/promises";
import path from "path";
import { replaceFile } from "@/app/lib/replace-file";
import type { RepoLink } from "./repo-url";
import type { PushedBox, SharingInfo, SharingMap } from "./types";

const LINKS_FILE = path.join(process.cwd(), "data", "sharing", "links.json");
const SENT_KEPT = 50;

/** A version of the shared file: its Git blob id and the hash of the matching local content. */
export interface Version {
  blob: string;
  hash: string;
  /** Goes up with every pull and push, so versions can be put in order. */
  seq: number;
}

export interface SentVersion extends Version {
  branch: string;
  /** The commit that was pushed. Older records don't have it. */
  commit?: string;
  /** The approved commit of the repo at that time, so what was approved later can be told apart. Older records don't have it. */
  approvedCommit?: string;
  requestUrl?: string;
  /** The person opened the page for creating the request, or closed the offer. */
  isRequestDone?: true;
  /** The box about this push, until it's closed. */
  box?: PushedBox;
  /** It had no changes, because the person had undone them. */
  isEmpty?: true;
  /** No request waits for this one: it was approved, taken back after a decline, or never needed approval. Older records don't have it. */
  isClosed?: boolean;
}

export interface LinkRecord extends Omit<SharingInfo, "requestUrl" | "requestSeq" | "pushed" | "canGoBack" | "isUnpulled"> {
  seq: number;
  /** The approved version the local copy started from. Null until there is one. */
  base: Version | null;
  sent: SentVersion[];
  /**
   * Until something is approved: pushes that were started and whose answer never came. They aren't in `sent`,
   * but they can be in the repo.
   */
  tried?: (Version & { branch: string })[];
  /** Only for a product line that was in the app before it was linked: the revision it was linked with. */
  linkedRevision?: number;
}

export type Links = Record<string, LinkRecord>;

export function newLinkRecord(link: RepoLink): LinkRecord {
  const { url, repoName, webUrl, host } = link;
  // Starts at the time, so a page that still holds a copy deleted earlier never matches a reopened one
  return { repoUrl: url, repoName, webUrl, host, revision: Date.now(), seq: 0, base: null, sent: [] };
}

export async function readLinks(): Promise<Links> {
  try {
    return JSON.parse(await fs.readFile(LINKS_FILE, "utf-8")) as Links;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

export async function writeLinks(links: Links): Promise<void> {
  for (const record of Object.values(links)) {
    record.sent = record.sent.slice(-SENT_KEPT);
    if (record.tried) record.tried = record.tried.slice(-SENT_KEPT);
  }
  await fs.mkdir(path.dirname(LINKS_FILE), { recursive: true });
  await replaceFile(LINKS_FILE, JSON.stringify(links, null, 2));
}

/** The last push, while its request can still be open. */
export function waitingPush({ sent, base }: LinkRecord): SentVersion | undefined {
  const last = sent.at(-1);
  if (!last || last.seq === base?.seq) return undefined;
  // Without isClosed: the app then only removed the link of an approved push, and a pull after it moved the base past it
  const isClosed = last.isClosed ?? (!last.requestUrl && last.seq < (base?.seq ?? 0));
  return isClosed ? undefined : last;
}

/** Nothing was pulled since the product line was linked, so a page that had it before the link doesn't hold an old copy. */
export const isUnpulled = ({ linkedRevision, revision }: LinkRecord) => linkedRevision === revision;

export function sharingInfo(record: LinkRecord): SharingInfo {
  const { repoUrl, repoName, webUrl, host, revision } = record;
  const last = waitingPush(record);
  const { requestUrl, box, isRequestDone } = last ?? {};
  return {
    repoUrl, repoName, webUrl, host, revision, ...(last && requestUrl && !isRequestDone ? { requestUrl, requestSeq: last.seq } : {}), ...(box ? { pushed: box } : {}),
    ...(record.base && last && !last.isEmpty ? { canGoBack: true } : {}),
    ...(isUnpulled(record) ? { isUnpulled: true } : {}),
  };
}

export function sharingMap(links: Links, store: object): SharingMap {
  return Object.fromEntries(
    Object.entries(links)
      .filter(([id]) => Object.hasOwn(store, id))
      .map(([id, record]) => [id, sharingInfo(record)])
  );
}

/**
 * Moves the base forward when a version this computer sent has been approved.
 * `history` is every approved version of the file, newest first, so a merge
 * commit, a squash and someone else's change on top all work.
 */
export function advanceBase(record: LinkRecord, history: string[]): boolean {
  const baseSeq = record.base?.seq ?? 0;
  for (const blob of history) {
    if (blob === record.base?.blob) return false;
    const match = [...(record.tried ?? []), ...record.sent].findLast((s) => s.blob === blob && s.seq > baseSeq);
    if (!match) continue;
    record.base = { blob: match.blob, hash: match.hash, seq: match.seq };
    for (const sent of record.sent) {
      if (sent.seq <= match.seq) sent.isClosed = true;
    }
    return true;
  }
  return false;
}
