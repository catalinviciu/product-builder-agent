/**
 * What the /api/sharing routes do. Git runs under a lock per repo. The store
 * mutex is only held while reading and writing files, never while Git runs.
 */
import fs from "fs/promises";
import path from "path";
import { withStoreLock, withStoreRead, writeStore, type Store } from "@/app/lib/storeAccess";
import { DEFAULT_PRODUCT_LINE_SETTINGS, type ProductLine } from "@/app/lib/schemas";
import type { Clash, ListedClash } from "./clashes";
import { BrokenTreeError, combine } from "./combine";
import { SharingError } from "./errors";
import { advanceBase, newLinkRecord, readLinks, sharingInfo, writeLinks, type LinkRecord, type Links, type Version } from "./links";
import { shareInFlight } from "./locks";
import {
  approvedBlob, approvedHistory, commitFile, listSharedFiles, pushBranch, readBlob,
  readDefaultBranch, sharedPath, syncRepo, withRepoLock, writeBlob, type RepoCopy,
} from "./repo-copy";
import { parseRepoUrl, type RepoLink } from "./repo-url";
import { hashOf, localHash, normalizedCopy, parseSharedFile, pushedHash, serializeSharedFile, toProductLine } from "./shared-file";
import type { FindReply, LinkedProductLine, PullReply, PushReply, RepoHost } from "./types";

const SAVED_COPIES = "data/saved-copies";
const ALREADY_HERE = "This product line is already in the app.";

/** Puts what failed in front of Git's message. */
async function failingWith<T>(prefix: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof SharingError) throw new SharingError(`${prefix} ${err.message}`);
    throw err;
  }
}

export async function check(repoUrl: unknown): Promise<Record<string, never>> {
  await readDefaultBranch(parseRepoUrl(repoUrl));
  return {};
}

/** Adds a new product line and its link record in one go. */
async function addLinked(productLine: ProductLine, record: LinkRecord): Promise<LinkedProductLine> {
  return withStoreLock(async (store) => {
    if (Object.hasOwn(store, productLine.id)) throw new SharingError(ALREADY_HERE);
    // The record goes first: one without a product line is dropped by the next save
    await writeLinks({ ...(await readLinks()), [productLine.id]: record });
    store[productLine.id] = productLine;
    await writeStore(store);
    return { productLine, sharing: sharingInfo(record) };
  });
}

export async function create(repoUrl: unknown, input: unknown): Promise<LinkedProductLine> {
  const link = parseRepoUrl(repoUrl);
  const given = input as ProductLine | null | undefined;
  // Validated like a shared file, but stored with the settings the page sent
  const valid = given?.id ? toProductLine(structuredClone(given), given.id) : null;
  if (!given || !valid) throw new SharingError("The product line couldn't be read, so it wasn't created.");
  const productLine = normalizedCopy({ ...given, settings: given.settings ?? DEFAULT_PRODUCT_LINE_SETTINGS });
  return addLinked(productLine, newLinkRecord(link));
}

export async function find(repoUrl: unknown): Promise<FindReply> {
  const link = parseRepoUrl(repoUrl);
  return failingWith("The repo could not be opened.", () =>
    withRepoLock(link, async () => {
      const copy = await syncRepo(link);
      const reply: FindReply = { productLines: [], damagedFiles: [] };
      for (const file of await listSharedFiles(copy)) {
        if (!file.name.endsWith(".json")) continue;
        const id = file.name.slice(0, -".json".length);
        const pl = parseSharedFile(await readBlob(copy, file.blob), id);
        if (!pl) {
          reply.damagedFiles.push(file.name);
          continue;
        }
        const alreadyHere = await withStoreRead((store) => Object.hasOwn(store, id));
        reply.productLines.push({ id, name: pl.name, description: pl.description, status: pl.status, alreadyHere });
      }
      reply.productLines.sort((a, b) => a.name.localeCompare(b.name));
      return reply;
    })
  );
}

export async function open(repoUrl: unknown, productLineId: unknown): Promise<LinkedProductLine> {
  const link = parseRepoUrl(repoUrl);
  if (typeof productLineId !== "string") throw new SharingError("Pick a product line to open.");
  if (await withStoreRead((store) => Object.hasOwn(store, productLineId))) throw new SharingError(ALREADY_HERE);

  return failingWith("The repo could not be opened.", () =>
    withRepoLock(link, async () => {
      const copy = await syncRepo(link);
      const blob = await approvedBlob(copy, productLineId);
      if (!blob) throw new SharingError("The repo doesn't hold this product line.");
      const productLine = parseSharedFile(await readBlob(copy, blob), productLineId);
      if (!productLine) throw new SharingError(`Couldn't read ${productLineId}.json.`);
      const record: LinkRecord = {
        ...newLinkRecord(link),
        seq: 1,
        base: { blob, hash: localHash(productLine), seq: 1 },
      };
      return addLinked(productLine, record);
    })
  );
}

function linkedRecord(links: Links, id: string): LinkRecord {
  if (!Object.hasOwn(links, id)) throw new SharingError("This product line isn't linked to a repo.");
  return links[id];
}

function productLineIn(store: Store, id: string): ProductLine {
  if (!Object.hasOwn(store, id)) throw new SharingError("This product line is no longer in the app.");
  return store[id];
}

/** Changes a link record on disk. */
async function updateRecord(id: string, change: (record: LinkRecord) => boolean | void): Promise<LinkRecord> {
  return withStoreLock(async () => {
    const links = await readLinks();
    const record = linkedRecord(links, id);
    if (change(record) !== false) await writeLinks(links);
    return record;
  });
}

interface Approved {
  copy: RepoCopy;
  record: LinkRecord;
  /** Blob id of the approved file, null when there is none. */
  blob: string | null;
  /** Blob ids of every version that was approved, newest first. */
  history: string[];
}

/** Fetches, then catches up on whether something this computer sent was approved. */
async function readApproved(link: RepoLink, id: string): Promise<Approved> {
  const copy = await syncRepo(link);
  const blob = await approvedBlob(copy, id);
  const history = await approvedHistory(copy, id);
  const record = await updateRecord(id, (r) => advanceBase(r, history));
  return { copy, record, blob, history };
}

const isNewer = ({ record, blob }: Approved) => blob !== null && blob !== record.base?.blob;

async function linkOf(id: string): Promise<RepoLink> {
  return parseRepoUrl(linkedRecord(await readLinks(), id).repoUrl);
}

/** `startRepo` allows a push without approval, and only into a repo that is still empty. */
export async function push(productLineId: unknown, startRepo: boolean): Promise<PushReply> {
  const id = String(productLineId);
  return shareInFlight(`push:${id}:${startRepo}`, async () => {
    const link = await linkOf(id);
    return failingWith("The push failed.", () => withRepoLock(link, () => runPush(link, id, startRepo)));
  });
}

async function runPush(link: RepoLink, id: string, startRepo: boolean): Promise<PushReply> {
  // Read once, so edits made while Git runs wait for the next push
  const pl = await withStoreRead((store) => productLineIn(store, id));
  const approved = await readApproved(link, id);
  const { copy, record } = approved;
  const hash = localHash(pl);

  if (copy.empty) {
    if (!startRepo) return { outcome: "confirm-start", branch: copy.branch, sharing: sharingInfo(record) };
    return startEmptyRepo(copy, record, pl, hash);
  }
  if (isNewer(approved)) return { outcome: "pull-first", sharing: sharingInfo(record) };
  if (approved.blob !== null && hash === record.base?.hash) {
    return { outcome: "nothing-to-send", sharing: sharingInfo(record) };
  }

  const blob = await writeBlob(copy, serializeSharedFile(pl, record.base ? undefined : hash));
  const commit = await commitFile(copy, sharedPath(id), blob, pl.name);
  const branch = newBranchName(record, id);
  const printed = await pushBranch(copy, commit, branch);
  const { host, requestUrl } = requestPage(link, copy.branch, branch, pl.name, printed);

  const updated = await updateRecord(id, (r) => {
    r.seq += 1;
    r.host = host;
    r.sent.push({ blob, hash, seq: r.seq, branch, ...(requestUrl ? { requestUrl } : {}) });
  });
  return { outcome: "pushed", sharing: sharingInfo(updated) };
}

/** Puts the first version on the default branch. There is nothing to approve it against yet. */
async function startEmptyRepo(copy: RepoCopy, record: LinkRecord, pl: ProductLine, hash: string): Promise<PushReply> {
  const { link, branch } = copy;
  const { id } = pl;
  const blob = await writeBlob(copy, serializeSharedFile(pl, record.base ? undefined : hash));
  const commit = await commitFile(copy, sharedPath(id), blob, pl.name);
  // Noted before the push, so a version that arrives while the answer gets lost is still known as our own
  await updateRecord(id, (r) => {
    r.seq += 1;
    // The repo is still empty, so nothing sent earlier ever arrived
    r.sent = [{ blob, hash, seq: r.seq, branch }];
  });
  try {
    // Git refuses this when the branch exists by now, so it never replaces anything
    await pushBranch(copy, commit, branch);
  } catch (err) {
    const now = await readDefaultBranch(link).catch(() => null);
    // Someone else was first: from here on it needs approval like any other push
    if (now !== null) return runPush(link, id, false);
    if (err instanceof SharingError && err.refused) {
      throw new SharingError(
        `This repo doesn't allow pushing straight to ${branch}. Add a first file to it in GitLab or GitHub, such as a README, then push again. Git said: ${err.message}`
      );
    }
    throw err;
  }
  const updated = await updateRecord(id, (r) => advanceBase(r, [blob]));
  return { outcome: "started", branch, sharing: sharingInfo(updated) };
}

function newBranchName(record: LinkRecord, id: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const name = `product-agent/${id}-${stamp}`;
  // Two pushes within the same second must not share a branch
  const taken = record.sent.filter((s) => s.branch === name || s.branch.startsWith(`${name}-`)).length;
  return taken ? `${name}-${taken + 1}` : name;
}

/** The page where the person creates the request. */
function requestPage(link: RepoLink, target: string, branch: string, title: string, printed: string) {
  const ref = (name: string) => name.split("/").map(encodeURIComponent).join("/");
  if (link.host === "github") {
    const requestUrl = `${link.webUrl}/compare/${ref(target)}...${ref(branch)}?expand=1&title=${encodeURIComponent(title)}`;
    return { host: link.host, requestUrl };
  }
  if (link.host === "gitlab") {
    const query = [
      ["source_branch", branch],
      ["target_branch", target],
      ["title", title],
    ].map(([key, value]) => `merge_request[${key}]=${encodeURIComponent(value)}`);
    return { host: link.host, requestUrl: `${link.webUrl}/-/merge_requests/new?${query.join("&")}` };
  }
  const requestUrl = /^remote:.*?(https?:\/\/\S+)/m.exec(printed)?.[1];
  const host: RepoHost = requestUrl?.includes("/merge_requests/")
    ? "gitlab"
    : requestUrl?.includes("/pull/new/")
      ? "github"
      : "other";
  return { host, requestUrl };
}

export async function pull(productLineId: unknown): Promise<PullReply> {
  const id = String(productLineId);
  return shareInFlight(`pull:${id}`, async () => {
    const link = await linkOf(id);
    return failingWith("The pull failed.", () => withRepoLock(link, () => runPull(link, id)));
  });
}

/** What the person was shown before they chose to finish a pull with clashes. */
interface Finish {
  /** Blob id of the approved version the clashes were with. */
  blob: string;
  listed: ListedClash[];
  /** True once they agreed to keep their version of what isn't settled. */
  confirmed: boolean;
}

/** Pulls although there were clashes: what is left of them keeps the person's version. */
export async function finishPull(productLineId: unknown, blob: unknown, listed: unknown, confirmed: boolean): Promise<PullReply> {
  const id = String(productLineId);
  const isListed = (x: unknown): x is ListedClash =>
    typeof (x as ListedClash | null)?.key === "string" && typeof (x as ListedClash).mineHash === "string";
  if (typeof blob !== "string" || !Array.isArray(listed) || !listed.every(isListed)) {
    throw new SharingError("The list of clashes couldn't be read. Pull again to get a new one.");
  }
  return shareInFlight(`finish:${id}:${confirmed}`, async () => {
    const link = await linkOf(id);
    return failingWith("The pull failed.", () => withRepoLock(link, () => runPull(link, id, { blob, listed, confirmed })));
  });
}

async function runPull(link: RepoLink, id: string, finish?: Finish): Promise<PullReply> {
  const approved = await readApproved(link, id);
  const { copy, record, blob, history } = approved;
  const sharing = sharingInfo(record);

  if (blob === null) {
    return record.base ? { outcome: "removed", sharing } : { outcome: "not-approved-yet", emptyRepo: copy.empty, sharing };
  }
  if (!isNewer(approved)) {
    const pl = await withStoreRead((store) => productLineIn(store, id));
    return { outcome: "up-to-date", hasOwnChanges: localHash(pl) !== record.base?.hash, sharing };
  }

  const incoming = parseSharedFile(await readBlob(copy, blob), id);
  if (!incoming) throw new SharingError("The approved file is damaged, so nothing was replaced.");
  const startVersion = await findStart(copy, record, history);
  const start = await readStart(copy, startVersion, id);

  return withStoreLock(async (store): Promise<PullReply> => {
    const current = productLineIn(store, id);
    const links = await readLinks();
    const latest = linkedRecord(links, id);
    // Undoing everything since an older approved version is a change too, when a later push was approved
    const hasOwnChanges = startVersion !== record.base || localHash(current) !== latest.base?.hash;
    const listed = new Map(finish?.listed.map((clash) => [clash.key, clash.mineHash]));
    const result = hasOwnChanges ? combineOrFail(start, normalizedCopy(current), incoming, new Set(listed.keys())) : null;
    // The person decides about each clash with the version they saw, so a newer one gives them a new list
    if (result && (!result.ok || (result.settled.length > 0 && finish?.blob !== blob))) {
      const clashes = withHashes(result.ok ? result.settled : result.clashes);
      const copyPath = path.join(process.cwd(), await saveCopy(current));
      return { outcome: "clashes", clashes, blob, copyPath, sharing: sharingInfo(latest) };
    }
    const unsettled = withHashes(result?.settled ?? []).filter((clash) => clash.mineHash === listed.get(clash.key)).length;
    if (unsettled > 0 && !finish?.confirmed) return { outcome: "confirm-finish", unsettled, sharing: sharingInfo(latest) };

    const pulled = result?.productLine ?? incoming;
    pulled.settings = current.settings ?? incoming.settings;
    pulled.codePath = current.codePath ?? "";
    // False when the approved version already holds everything the person changed
    const keptChanges = localHash(pulled) !== localHash(incoming);
    const copyPath = hasOwnChanges ? await saveCopy(current) : undefined;
    store[id] = pulled;
    // The store goes first: a base that runs ahead of the content could push old content over the approved one
    await writeStore(store);
    latest.seq += 1;
    latest.revision += 1;
    latest.base = { blob, hash: localHash(incoming), seq: latest.seq };
    await writeLinks(links);
    return {
      outcome: "pulled",
      keptChanges,
      ...(copyPath ? { copyPath } : {}),
      renumbered: result?.renumbered ?? [],
      returned: result?.returned ?? [],
      productLine: pulled,
      sharing: sharingInfo(latest),
    };
  });
}

/**
 * The version the person started from. Usually that's the approved one they last had. But a later push can be
 * approved with an edit, and then its hash tells which one it was. Someone else's approval on top has no such
 * hash, so this looks through the approved versions from the newest back.
 */
async function findStart(copy: RepoCopy, { base, sent }: LinkRecord, history: string[]): Promise<Version | undefined> {
  const newer = sent.filter((s) => s.seq > (base?.seq ?? 0));
  if (newer.length > 0) {
    for (const blob of new Set(history)) {
      if (blob === base?.blob) break;
      const hash = pushedHash(await readBlob(copy, blob));
      const named = newer.find((s) => s.hash === hash);
      if (named) return named;
    }
  }
  // Nothing tells, so take the oldest: from a later one, what the person added since would look deleted
  return base ?? sent[0];
}

/** Null when it can't be read, which only matters if the person changed something. */
async function readStart(copy: RepoCopy, start: Version | undefined, id: string): Promise<ProductLine | null> {
  if (!start) return null;
  try {
    return parseSharedFile(await readBlob(copy, start.blob), id);
  } catch (err) {
    console.error("[sharing] start version", err);
    return null;
  }
}

const withHashes = (clashes: Clash[]) => clashes.map((clash) => ({ ...clash, mineHash: hashOf(clash.mine) }));

function combineOrFail(start: ProductLine | null, mine: ProductLine, theirs: ProductLine, listed: ReadonlySet<string>) {
  if (!start) throw new SharingError("The version you started from couldn't be read, so nothing was changed.");
  try {
    return combine(start, mine, theirs, listed);
  } catch (err) {
    if (!(err instanceof BrokenTreeError)) throw err;
    console.error("[sharing] combine", err);
    throw new SharingError("Your changes and the approved version couldn't be combined, so nothing was changed.");
  }
}

/** Saves the product line next to the store. When the latest copy has the same content, that one is enough. */
async function saveCopy(pl: ProductLine): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const copyPath = `${SAVED_COPIES}/${pl.id}-${stamp}.json`;
  const folder = path.join(process.cwd(), SAVED_COPIES);
  const content = JSON.stringify(pl, null, 2);
  try {
    await fs.mkdir(folder, { recursive: true });
    // Another id can start with this one, so what follows has to be a time
    const isCopy = (name: string) => name.startsWith(`${pl.id}-`) && /^\d{4}-\d\d-\d\dT[\d-]+Z\.json$/.test(name.slice(pl.id.length + 1));
    const latest = (await fs.readdir(folder)).filter(isCopy).sort().at(-1);
    if (latest && (await fs.readFile(path.join(folder, latest), "utf-8")) === content) return `${SAVED_COPIES}/${latest}`;
    await fs.writeFile(path.join(process.cwd(), copyPath), content, { flag: "wx" });
  } catch {
    throw new SharingError("The copy of your version could not be saved, so nothing was changed.");
  }
  return copyPath;
}
