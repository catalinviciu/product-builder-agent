/**
 * What the /api/sharing routes do. Git runs under a lock per repo. The store
 * mutex is only held while reading and writing files, never while Git runs.
 */
import fs from "fs/promises";
import path from "path";
import { withStoreLock, withStoreRead, writeStore, type Store } from "@/app/lib/storeAccess";
import { DEFAULT_PRODUCT_LINE_SETTINGS, type ProductLine } from "@/app/lib/schemas";
import type { ListedClash } from "./clashes";
import { BrokenTreeError } from "./combine";
import type { RenumberedStory } from "./combine-stories";
import { countChanges } from "./count-changes";
import { NewerDataError, SharingError } from "./errors";
import {
  advanceBase, newLinkRecord, readLinks, sharingInfo, waitingPush, writeLinks, type LinkRecord, type Links, type SentVersion, type Version,
} from "./links";
import { shareInFlight } from "./locks";
import {
  approvedBlob, approvedCommit, approvedHistory, approvedVersions, commitFile, compareBranch, isInApproved, lastRepoAction, listSharedFiles, localCopy,
  pushBranch, pushedTip, readBlob, readDefaultBranch, readPushedBranch, sharedPath, syncRepo, withCheckedRepo, withRepoLock, writeBlob, type PushedBranch, type RepoCopy,
} from "./repo-copy";
import { readAccess } from "./repo-access";
import { parseRepoUrl, type RepoLink } from "./repo-url";
import { carryForward, hasAllThatWasSent, readSentFile, withPulledNumbers, writeCompared, writeSent } from "./sent";
import { newList, settle, type Settled, type ShownList, type Versions } from "./settle";
import { localHash, normalizedCopy, parseSharedFile, pushedHash, readNewerFile, serializeSharedFile, toProductLine } from "./shared-file";
import type { CheckReply, FindReply, LinkedProductLine, NewerReply, PullReply, PushedBox, PushReply, RecountReply, RepoHost, SharingInfo } from "./types";

const SAVED_COPIES = "data/saved-copies";
const ALREADY_HERE = "This product line is already in the app.";

/** Puts what failed in front of Git's message. */
async function failingWith<T>(prefix: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof NewerDataError) throw err;
    if (err instanceof SharingError) throw new SharingError(`${prefix} ${err.message}`);
    throw err;
  }
}

/** Proves the person can read the repo, and tells if anyone else can too. */
export async function check(repoUrl: unknown): Promise<CheckReply> {
  const link = parseRepoUrl(repoUrl);
  const branch = await readDefaultBranch(link);
  return { access: await readAccess(link, branch === null), repoName: link.repoName };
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

/** Links a product line that is already in the app. Nothing is sent yet. */
export async function share(repoUrl: unknown, productLineId: unknown): Promise<{ sharing: SharingInfo }> {
  const link = parseRepoUrl(repoUrl);
  const id = String(productLineId);
  return withRepoLock(link, async () => {
    const isInRepo = (await approvedBlob(await syncRepo(link), id)) !== null;
    return withStoreLock(async (store) => {
      const current = productLineIn(store, id);
      const links = await readLinks();
      if (Object.hasOwn(links, id)) {
        // It was linked before, but the page never got the answer
        if (links[id].repoUrl === link.url) return { sharing: sharingInfo(links[id]) };
        throw new SharingError(`This product line is already linked to ${links[id].repoName}.`);
      }
      if (isInRepo) throw new SharingError(`This repo already has ${current.name}, so it wasn't linked. Nothing was changed.`);
      if (!toProductLine(structuredClone(current), id)) throw new SharingError("The product line couldn't be read, so it wasn't linked.");
      await saveCopy(current);
      const record = newLinkRecord(link);
      record.linkedRevision = record.revision;
      await writeLinks({ ...links, [id]: record });
      return { sharing: sharingInfo(record) };
    });
  });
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
        const content = await readBlob(copy, file.blob);
        const pl = readNewerFile(content, id) ?? parseSharedFile(content, id);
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
      const content = await readBlob(copy, blob);
      if (readNewerFile(content, productLineId)) throw new NewerDataError();
      const productLine = parseSharedFile(content, productLineId);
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

/** Fetches, then catches up on whether something this computer sent was approved. Stops first when this app is too old for the approved version. */
async function readApproved(link: RepoLink, id: string): Promise<Approved> {
  const copy = await syncRepo(link);
  const blob = await approvedBlob(copy, id);
  if (blob !== null && readNewerFile(await readBlob(copy, blob), id)) throw new NewerDataError();
  const history = await approvedHistory(copy, sharedPath(id));
  const record = await updateRecord(id, (r) => advanceBase(r, history));
  const approved = { copy, record, blob, history };
  const own = await ownVersion(approved, id);
  if (!own) return approved;
  return { ...approved, record: await updateRecord(id, (r) => startFrom(r, own)) };
}

/**
 * The newest approved version, when it is the last push with only what was pulled since. Git gives that
 * another blob id than the push had, so `advanceBase` doesn't know it.
 */
async function ownVersion(approved: Approved, id: string): Promise<Omit<Version, "seq"> | null> {
  const { copy, record, blob } = approved;
  const last = waitingPush(record);
  if (!last || blob === null || !isNewer(approved)) return null;
  const [sent, newest] = [await readSent(copy, last, id), await readStart(copy, { blob }, id)];
  if (!sent || !newest) return null;
  const hash = localHash(newest);
  return hash === localHash(sent) ? { blob, hash } : null;
}

/** The last push was approved, so the tree starts from there now. */
function startFrom(record: LinkRecord, version: Omit<Version, "seq">): void {
  record.seq += 1;
  record.base = { ...version, seq: record.seq };
  record.sent.at(-1)!.isClosed = true;
}

/** What the last push sent, with what was pulled since. Null when it can't be read. */
async function readSent(copy: RepoCopy, last: SentVersion, id: string): Promise<ProductLine | null> {
  return (await readSentFile(id, last.blob)) ?? readStart(copy, last, id);
}

const isNewer = ({ record, blob }: Approved) => blob !== null && blob !== record.base?.blob;

async function linkOf(id: string): Promise<RepoLink> {
  return parseRepoUrl(linkedRecord(await readLinks(), id).repoUrl);
}

/**
 * For when a product line is opened, or the person comes back to it. It never changes the product line, and a push or
 * pull doesn't wait for its Git work. It only notes that the last push was merged, or that its branch is gone.
 * `hasClashes`: the page has a list of clashes, and that has to keep the version it was made from.
 */
export async function checkNewer(productLineId: unknown, hasClashes = false): Promise<NewerReply> {
  const id = String(productLineId);
  return shareInFlight(`newer:${id}:${hasClashes}`, async () => {
    const link = await linkOf(id);
    // Read before the fetch, so a push that comes after it isn't compared with a repo that doesn't have it yet
    const reading = withRepoLock(link, async () => linkedRecord(await readLinks(), id));
    const lastAction = lastRepoAction(link);
    const before = await reading;
    let found: { outcome: NewerReply["outcome"]; request: RequestState };
    try {
      found = await withCheckedRepo(link, (copy) => lookInRepo(copy, before, id));
    } catch (err) {
      if (err instanceof SharingError && err.signIn) return { outcome: "sign-in" };
      throw err;
    }

    const { outcome, request } = found;
    if (request === "open") return { outcome, sharing: sharingInfo(await updateRecord(id, () => false)) };
    // A pull or going back that ran in between can have made a list of clashes too
    const keepsStart = hasClashes || lastRepoAction(link) !== lastAction;
    let isNoted = false;
    const record = await withRepoLock(link, () => updateRecord(id, (r) => {
      const isSame = r.seq === before.seq && r.revision === before.revision && r.base?.blob === before.base?.blob;
      if (!isSame || r.sent.at(-1)?.branch !== before.sent.at(-1)?.branch) return false;
      isNoted = request !== "gone" && !keepsStart ? (request.noteMerged(r), true) : stopOffering(r.sent.at(-1)!);
      return isNoted;
    }));
    return { outcome, sharing: sharingInfo(record), ...(isNoted && request !== "gone" ? { isMerged: true } : {}) };
  });
}

async function lookInRepo(copy: RepoCopy, before: LinkRecord, id: string): Promise<{ outcome: NewerReply["outcome"]; request: RequestState }> {
  const [blob, history] = [await approvedBlob(copy, id), await approvedHistory(copy, sharedPath(id))];
  const record = structuredClone(before);
  const request = await findRequest(copy, record, history, id);
  if (typeof request === "object") request.noteMerged(record);
  if (blob !== null && readNewerFile(await readBlob(copy, blob), id)) return { outcome: "needs-update", request };
  const approved = { copy, record, blob, history };
  const hasNewer = isNewer(approved) && !(await ownVersion(approved, id));
  return { outcome: hasNewer ? "newer" : "nothing-newer", request };
}

/** What became of the request of the last push. `gone`: its branch isn't in the repo anymore, and nothing tells that it was merged. */
type RequestState = "open" | "gone" | { noteMerged: (record: LinkRecord) => void };

const CLOSED: RequestState = { noteMerged: (record) => { record.sent.at(-1)!.isClosed = true; } };

/** Also moves the base of `record` forward when an earlier push was approved. */
async function findRequest(copy: RepoCopy, record: LinkRecord, history: string[], id: string): Promise<RequestState> {
  const last = waitingPush(record);
  advanceBase(record, history);
  if (!last || last.isEmpty) return "open";
  if (last.isClosed) return { noteMerged: (r) => { advanceBase(r, history); } };

  const file = sharedPath(id);
  const { base } = record;
  const isAfterPull = !!base && base.seq > last.seq;
  const afterBase = (blobs: string[]) => (base ? blobs.slice(0, Math.max(blobs.indexOf(base.blob), 0)) : blobs);
  // Only what was approved since the push. Undoing an approved change gives the same file as an older approved version.
  const isKnown = !!last.approvedCommit && (await isInApproved(copy, last.approvedCommit));
  const since = isKnown ? await approvedVersions(copy, file, last.approvedCommit) : afterBase(await approvedVersions(copy, file));
  const notPulled = new Set(isAfterPull ? afterBase(since) : since);
  const versions: { blob: string; content: ProductLine }[] = [];
  for (const blob of notPulled) {
    const content = await readStart(copy, { blob }, id);
    if (content) versions.push({ blob, content });
  }

  const sent = await readSent(copy, last, id);
  const sentHash = sent && localHash(sent);
  const same = versions.find(({ content }) => localHash(content) === sentHash);
  if (same) return { noteMerged: (r) => startFrom(r, { blob: same.blob, hash: sentHash! }) };
  if (since.includes(last.blob) || (last.commit && (await isInApproved(copy, last.commit)))) return CLOSED;
  if (!base && (await approvedPush(copy, record, history))?.seq === last.seq) return CLOSED;
  const hasAll = (start: ProductLine | null, all: ProductLine | null) =>
    !!start && !!all && versions.some(({ content }) => isAllIn(start, all, content));
  // Without a base there is nothing to compare with, and then any version would seem to have it all
  if (base && hasAll(await readStart(copy, base, id), sent)) return CLOSED;

  // A reviewer can have edited it on its branch
  const tip = await pushedTip(copy, last.branch);
  if (!tip) return "gone";
  const onBranch = (await compareBranch(copy, tip))?.files.find((f) => f.path === file);
  if (!onBranch) return "open";
  if (since.includes(onBranch.blob)) return CLOSED;
  if (/^0+$/.test(onBranch.before)) return "open";
  const [start, there] = [await readStart(copy, { blob: onBranch.before }, id), await readStart(copy, onBranch, id)];
  const hasChanges = !!start && !!there && localHash(start) !== localHash(there);
  return hasChanges && hasAll(start, there) ? CLOSED : "open";
}

function isAllIn(start: ProductLine, sent: ProductLine, approved: ProductLine): boolean {
  try {
    return hasAllThatWasSent(start, sent, approved);
  } catch (err) {
    console.error("[sharing] approved version", err);
    return false;
  }
}

/** Takes away the link for creating the request, and the box with the prompt. False when they were gone already. */
function stopOffering(last: SentVersion): boolean {
  if (last.isRequestDone && !last.box) return false;
  delete last.box;
  last.isRequestDone = true;
  return true;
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
  const isApproved = approved.blob !== null && hash === record.base?.hash;
  const last = waitingPush(record);
  if (isApproved && (!last || last.isEmpty)) return { outcome: "nothing-to-send", sharing: sharingInfo(record) };
  const earlier = last ? await earlierBranch(approved, last, id) : "gone";
  const same = typeof earlier === "object" ? earlier : null;
  // The waiting request still has what the person undid, so it gets the approved version. A new one would be empty.
  if (isApproved && !same) return { outcome: "nothing-to-send", sharing: sharingInfo(record) };

  const blob = await writeBlob(copy, serializeSharedFile(pl, record.base ? undefined : hash));
  const commit = await commitFile(copy, sharedPath(id), blob, commitMessage(pl.name), same?.parents);
  const branch = same ? last!.branch : newBranchName(record, id);
  const startedFrom = await approvedCommit(copy);
  const printed = await noteTried(record, { blob, hash, branch }, id, () => pushBranch(copy, commit, branch));
  const page = requestPage(link, copy.branch, branch, commitMessage(pl.name), printed);
  // Some servers name the page only for a new branch
  const { host, requestUrl } = same && !page.requestUrl ? { host: record.host, requestUrl: last!.requestUrl } : page;

  const compared = isApproved ? null : await compareWithApproved(copy, approved.blob, normalizedCopy(pl));
  const updated = await updateRecord(id, (r) => {
    // It arrived, so the note from before it isn't needed anymore
    if (!record.base) dropLastTried(r);
    r.seq += 1;
    r.host = host;
    const box = compared && { seq: r.seq, ...compared, ...(same ? { isSameBranch: true as const } : {}) };
    r.sent.push({
      blob, hash, seq: r.seq, branch, commit, approvedCommit: startedFrom, isClosed: false, ...(requestUrl ? { requestUrl } : {}), ...(box ? { box } : {}), ...(isApproved ? { isEmpty: true } : {}),
    });
  });
  // Without this file, going back reads the version from the app's copy of the repo
  await writeSent(blob, pl).catch((err) => console.error("[sharing] sent version", err));
  if (isApproved) return { outcome: "taken-back", sharing: sharingInfo(updated) };
  return { outcome: "pushed", ...(earlier === "changed" ? { earlier: { url: last?.requestUrl } } : {}), sharing: sharingInfo(updated) };
}

/**
 * Notes a push before it starts, while nothing is approved yet. Without that, a push whose answer got lost would
 * look like someone else's version once it's approved.
 */
async function noteTried<T>(before: LinkRecord, version: { blob: string; hash: string; branch: string }, id: string, send: () => Promise<T>): Promise<T> {
  if (before.base) return send();
  await updateRecord(id, (r) => {
    r.seq += 1;
    r.tried = [...(r.tried ?? []), { ...version, seq: r.seq }];
  });
  try {
    return await send();
  } catch (err) {
    // The server turned it down, so it never arrived
    if (err instanceof SharingError && err.refused) await updateRecord(id, dropLastTried);
    throw err;
  }
}

function dropLastTried(record: LinkRecord): void {
  record.tried?.pop();
  if (!record.tried?.length) delete record.tried;
  record.seq -= 1;
}

/**
 * The branch of the waiting push, when the next push can go on top of it. Only when it holds what this
 * computer sent and nothing else, because the next push replaces everything on it.
 */
async function earlierBranch({ copy, history }: Approved, last: SentVersion, id: string): Promise<PushedBranch | "gone" | "changed"> {
  // Never the approved version itself
  if (last.branch === copy.branch) return "gone";
  const branch = await readPushedBranch(copy, last.branch);
  if (!branch || branch.isMerged) return "gone";
  const { files } = branch;
  if (files.length === 0) return last.isEmpty ? branch : "changed";
  const isOurs = files.length === 1 && files[0].path === sharedPath(id);
  if (isOurs && files[0].blob === last.blob) return branch;
  // After a squash merge the branch doesn't look merged, but every file on it was approved as it is there
  let allApproved = true;
  for (const { path: file, blob } of files) {
    allApproved = (file === sharedPath(id) ? history : await approvedHistory(copy, file)).includes(blob);
    if (!allApproved) break;
  }
  if (allApproved) return "gone";
  if (!isOurs) return "changed";
  // Someone can have updated the branch with the approved version, which the person has pulled by now
  const [there, sent] = [await readStart(copy, files[0], id), await readSent(copy, last, id)];
  return there && sent && localHash(there) === localHash(sent) ? branch : "changed";
}

/** What the box about a push says. The push is done by now, so without the files there is only no box. */
async function compareWithApproved(copy: RepoCopy, approvedBlob: string | null, pushed: ProductLine): Promise<Omit<PushedBox, "seq"> | null> {
  const approved = approvedBlob === null ? null : await readStart(copy, { blob: approvedBlob }, pushed.id);
  try {
    return {
      ...(approvedBlob === null ? { isNew: true as const } : approved ? { changes: countChanges(approved, pushed) } : {}),
      ...(await writeCompared(approved, pushed)),
    };
  } catch (err) {
    console.error("[sharing] files to compare", err);
    return null;
  }
}

/** The person copied the prompt about a push, or is done with its box and with creating its request. */
export async function changePushedBox(productLineId: unknown, seq: unknown, change: unknown): Promise<{ sharing: SharingInfo }> {
  const record = await updateRecord(String(productLineId), ({ sent }) => {
    const last = sent.at(-1);
    if (!last || last.seq !== seq) return false;
    if (change === "copied") {
      if (!last.box) return false;
      last.box.promptCopied = true;
    } else stopOffering(last);
  });
  return { sharing: sharingInfo(record) };
}

/** Puts the first version on the default branch. There is nothing to approve it against yet. */
async function startEmptyRepo(copy: RepoCopy, record: LinkRecord, pl: ProductLine, hash: string): Promise<PushReply> {
  const { link, branch } = copy;
  const { id } = pl;
  const blob = await writeBlob(copy, serializeSharedFile(pl, record.base ? undefined : hash));
  const commit = await commitFile(copy, sharedPath(id), blob, commitMessage(pl.name));
  // Noted before the push, so a version that arrives while the answer gets lost is still known as our own
  await updateRecord(id, (r) => {
    r.seq += 1;
    // The repo is still empty, so nothing sent earlier ever arrived
    r.sent = [{ blob, hash, seq: r.seq, branch, isClosed: true }];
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

/**
 * Company servers often only accept messages like this, with just letters, numbers and underscores in the brackets.
 * It's the title of the request too, because a squash merge makes that a commit message.
 */
const commitMessage = (name: string) => `docs(product_agent): update ${name.replace(/\s+/g, " ").trim()}`;

function newBranchName(record: LinkRecord, id: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  // Company servers often only accept a few first words, such as feature/
  const name = `feature/product-agent-${id}-${stamp}`;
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

/** `shown` is the list the page still has, if any. What was settled in it stays settled. */
export async function pull(productLineId: unknown, shown?: unknown): Promise<PullReply> {
  const id = String(productLineId);
  const list = shown == null ? undefined : readShownList(shown);
  return shareInFlight(`pull:${id}`, async () => {
    const link = await linkOf(id);
    return failingWith("The pull failed.", () => withRepoLock(link, () => runPull(link, id, list)));
  });
}

/** After a decline: takes what the last push sent out of the tree, and keeps what the person changed since. */
export async function goBack(productLineId: unknown, shown?: unknown): Promise<PullReply> {
  const id = String(productLineId);
  const list = shown == null ? undefined : readShownList(shown);
  return shareInFlight(`back:${id}`, async () => {
    const link = await linkOf(id);
    return failingWith("Going back failed.", () => withRepoLock(link, () => runGoBack(link, id, list)));
  });
}

/**
 * Pulls, or goes back, although there were clashes: they keep what the person has now.
 * `confirmed` is true once they agreed to that for the ones that aren't settled.
 */
export async function finishPull(productLineId: unknown, shown: unknown, confirmed: boolean): Promise<PullReply> {
  const id = String(productLineId);
  const list = readShownList(shown);
  return shareInFlight(`finish:${id}:${confirmed}:${list.sentBlob}`, async () => {
    const link = await linkOf(id);
    if (list.sentBlob) {
      return failingWith("Going back failed.", () => withRepoLock(link, () => runGoBack(link, id, list, { confirmed })));
    }
    return failingWith("The pull failed.", () => withRepoLock(link, () => runPull(link, id, list, { confirmed })));
  });
}

/** Which of the listed clashes are settled by now. Only looks, and doesn't ask the repo for anything. */
export async function recount(productLineId: unknown, shown: unknown): Promise<RecountReply> {
  const id = String(productLineId);
  const list = readShownList(shown);
  const link = await linkOf(id);
  return withRepoLock(link, async () => {
    const copy = localCopy(link);
    const record = linkedRecord(await readLinks(), id);
    const last = waitingPush(record);
    if (!isCurrent(list, record) || (list.sentBlob && list.sentBlob !== last?.blob)) throw new SharingError("This list of clashes is an old one.");
    const start = list.sentBlob
      ? await readSent(copy, last!, id)
      : await readStart(copy, await findStart(copy, record, await approvedHistory(copy, sharedPath(id))), id);
    if (!start) throw new SharingError("The version you started from couldn't be read.");
    const incoming = await readIncoming(copy, list.blob, id);
    const mine = normalizedCopy(await withStoreRead((store) => productLineIn(store, id)));
    const settled = settle({ start, mine, incoming, blob: list.blob, incomingThen: incoming, isBack: !!list.sentBlob }, list);
    const clashes = settled.outcome === "clashes" ? settled.clashes : [];
    return { clashes: clashes.map(({ key, mine, isSettled }) => ({ key, mine, isSettled })) };
  });
}

function readShownList(shown: unknown): ShownList {
  const { blob, listed, sentBlob, revision } = (shown ?? {}) as Partial<ShownList>;
  const isBlob = (x: unknown) => /^[0-9a-f]{40,64}$/.test(String(x));
  const isText = (x: unknown) => typeof x === "string";
  const isListed = (x: ListedClash | null) =>
    isText(x?.key) && isText(x?.copyPath) && [x?.mineHash, x?.theirsHash].every((hash) => hash === undefined || isText(hash));
  if (!isBlob(blob) || (sentBlob !== undefined && !isBlob(sentBlob)) || !Array.isArray(listed) || !listed.every(isListed)) {
    throw new SharingError("The list of clashes couldn't be read. Pull again to get a new one.");
  }
  return { blob: String(blob), listed, ...(sentBlob ? { sentBlob } : {}), ...(typeof revision === "number" ? { revision } : {}) };
}

/** False for a list from before the last pull, which another browser can still have. */
const isCurrent = (list: ShownList | undefined, record: LinkRecord) => list?.revision === undefined || list.revision === record.revision;

async function runPull(link: RepoLink, id: string, shown?: ShownList, finish?: { confirmed: boolean }): Promise<PullReply> {
  const approved = await readApproved(link, id);
  const { copy, record, blob, history } = approved;
  const sharing = sharingInfo(record);
  const list = isCurrent(shown, record) ? shown : undefined;

  if (blob === null) {
    return record.base ? { outcome: "removed", sharing } : { outcome: "not-approved-yet", emptyRepo: copy.empty, sharing };
  }
  if (!isNewer(approved)) {
    const pl = await withStoreRead((store) => productLineIn(store, id));
    return { outcome: "up-to-date", hasOwnChanges: localHash(pl) !== record.base?.hash, sharing };
  }

  // Both had the product line before one of them linked it, so there is no version both started from
  const neverShared = record.linkedRevision !== undefined && !record.base;
  const ownPush = neverShared ? (await approvedPush(copy, record, history)) ?? (await editedOnBranch(copy, record, history, id)) : undefined;
  if (neverShared && !ownPush) return unlink(id, await isUnsure(copy, record, history));

  const incoming = await readIncoming(copy, blob, id);
  const startVersion = ownPush ?? (await findStart(copy, record, history));
  const start = await readStart(copy, startVersion, id);

  const incomingThen = await readIncomingThen(copy, list, { blob, incoming, start }, id);

  const last = waitingPush(record);
  const sent = last && (await readSent(copy, last, id));

  return bringIn(id, { start, incoming, blob, incomingThen }, list, finish, {
    // Undoing everything since an older approved version is a change too, when a later push was approved
    // So is setting every clash back to the start
    hasOwnChanges: (current, latest) =>
      startVersion !== record.base || localHash(current) !== latest.base?.hash || !!list?.listed.length,
    noteSent: async (latest, pulled, renumbered) => {
      if (last && sent) await bringSentAlong(last, sent, { start, startVersion, incoming, pulled, renumbered }, latest);
    },
  });
}

async function unlink(id: string, unsure: boolean): Promise<PullReply> {
  return withStoreLock(async () => {
    const links = await readLinks();
    const { repoName } = linkedRecord(links, id);
    delete links[id];
    await writeLinks(links);
    return { outcome: "unlinked", repoName, ...(unsure ? { isUnsure: true as const } : {}) };
  });
}

/** The same steps as a pull, but from what was pushed instead of from the approved version the person had. */
async function runGoBack(link: RepoLink, id: string, list?: ShownList, finish?: { confirmed: boolean }): Promise<PullReply> {
  if (!sharingInfo(linkedRecord(await readLinks(), id)).canGoBack) {
    throw new SharingError("There's no declined push to take out of your tree anymore. Reload the page.");
  }
  const approved = await readApproved(link, id);
  const { copy, record, blob, history } = approved;
  const sharing = sharingInfo(record);
  if (blob === null) return { outcome: "removed", sharing };
  const last = waitingPush(record);
  if (!last) return { outcome: "approved", hasNewer: isNewer(approved), sharing };
  if (finish && list?.sentBlob !== last.blob) {
    throw new SharingError("You pushed again after this list of clashes was made. Go back again to get a new one.");
  }

  const sent = await readSent(copy, last, id);
  if (!sent) throw new SharingError("The version you pushed couldn't be read, so nothing was changed.");
  const incoming = await readIncoming(copy, blob, id);
  if (isNewer(approved) && (await wasApproved(copy, record, history, { last, sent, incoming }, id))) {
    const closed = await updateRecord(id, (r) => { r.sent.at(-1)!.isClosed = true; });
    return { outcome: "approved", hasNewer: true, sharing: sharingInfo(closed) };
  }

  const shown = list?.sentBlob === last.blob && isCurrent(list, record) ? list : undefined;
  const incomingThen = await readIncomingThen(copy, shown, { blob, incoming, start: sent }, id);
  const reply = await bringIn(id, { start: sent, incoming, blob, incomingThen, isBack: true }, shown, finish, {
    // Always saves a copy: the declined changes are only in there from now on
    hasOwnChanges: () => true,
    noteSent: async (latest) => { latest.sent.at(-1)!.isClosed = true; },
  });
  return reply.outcome === "clashes" ? { ...reply, sentBlob: last.blob } : reply;
}

/** Whether a newer approved version has everything that was sent, although it isn't the file that was sent. */
async function wasApproved(
  copy: RepoCopy, record: LinkRecord, history: string[],
  { last, sent, incoming }: { last: SentVersion; sent: ProductLine; incoming: ProductLine }, id: string,
): Promise<boolean> {
  const startVersion = await findStart(copy, record, history);
  if (startVersion?.blob === last.blob) return true;
  const start = await readStart(copy, startVersion, id);
  return !!start && hasAllThatWasSent(start, sent, incoming);
}

async function readIncoming(copy: RepoCopy, blob: string, id: string): Promise<ProductLine> {
  const incoming = parseSharedFile(await readBlob(copy, blob), id);
  if (!incoming) throw new SharingError("The approved file is damaged, so nothing was replaced.");
  return incoming;
}

/** The approved version the list was made with. When it can't be read, everything they changed counts as changed since. */
async function readIncomingThen(
  copy: RepoCopy, list: ShownList | undefined,
  { blob, incoming, start }: { blob: string; incoming: ProductLine; start: ProductLine | null }, id: string,
): Promise<ProductLine> {
  return !list || list.blob === blob ? incoming : (await readStart(copy, list, id)) ?? start ?? incoming;
}

interface BringInSteps {
  /** Whether the person has anything that isn't in the approved version. Without that, it just replaces theirs. */
  hasOwnChanges: (current: ProductLine, record: LinkRecord) => boolean;
  /** Updates what is known about the last push, once the product line is replaced. */
  noteSent: (record: LinkRecord, pulled: ProductLine, renumbered: RenumberedStory[]) => Promise<void>;
}

/** Combines the tree with the approved version and saves the result, or says what has to be settled first. */
async function bringIn(
  id: string, { start, incoming, blob, incomingThen, isBack }: Omit<Versions, "start" | "mine"> & { start: ProductLine | null },
  list: ShownList | undefined, finish: { confirmed: boolean } | undefined, steps: BringInSteps,
): Promise<PullReply> {
  return withStoreLock(async (store): Promise<PullReply> => {
    const current = productLineIn(store, id);
    const links = await readLinks();
    const latest = linkedRecord(links, id);
    const hasOwnChanges = steps.hasOwnChanges(current, latest);
    const settled = hasOwnChanges ? settleOrFail({ start, mine: normalizedCopy(current), incoming, blob, incomingThen, isBack }, list, finish) : null;
    if (settled?.outcome === "clashes") {
      return { outcome: "clashes", ...(await newList(settled.clashes, list, copyFor(current))), blob, sharing: sharingInfo(latest) };
    }
    if (settled?.outcome === "confirm-finish") return { ...settled, sharing: sharingInfo(latest) };

    const result = settled?.result;
    const pulled = result?.productLine ?? incoming;
    pulled.settings = current.settings ?? incoming.settings;
    pulled.codePath = current.codePath ?? "";
    // False when the approved version already holds everything the person changed
    const keptChanges = localHash(pulled) !== localHash(incoming);
    const copyPath = hasOwnChanges ? await saveCopy(current) : undefined;
    store[id] = pulled;
    // The store goes first: a base that runs ahead of the content could push old content over the approved one
    await writeStore(store);
    await steps.noteSent(latest, pulled, result?.renumbered ?? []);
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

interface Pulled {
  start: ProductLine | null;
  startVersion: Version | undefined;
  incoming: ProductLine;
  pulled: ProductLine;
  renumbered: RenumberedStory[];
}

/**
 * The request of the last push can still be waiting. What it sent gets the approved version too, so going back
 * later doesn't take what was pulled for an edit of the person. Notes it when that shows it was approved.
 */
async function bringSentAlong(
  last: SentVersion, sent: ProductLine, { start, startVersion, incoming, pulled, renumbered }: Pulled, record: LinkRecord,
): Promise<void> {
  // It had nothing of the person's own to go back from
  if (last.isEmpty) return;
  try {
    const sentNow = withPulledNumbers(sent, pulled, renumbered);
    const carried = start && carryForward(start, sentNow, incoming);
    // Either the approved version is that push with an edit, or it has everything that was sent
    if (startVersion?.blob === last.blob || (start && hasAllThatWasSent(start, sentNow, incoming))) {
      record.sent.at(-1)!.isClosed = true;
    } else if (carried) await writeSent(last.blob, carried);
  } catch (err) {
    // The pull itself is done
    console.error("[sharing] sent version", err);
  }
}

/**
 * The version the person started from. Usually that's the approved one they last had. But a later push can be
 * approved with an edit, and then its hash tells which one it was. Someone else's approval on top has no such
 * hash, so this looks through the approved versions from the newest back.
 */
async function findStart(copy: RepoCopy, record: LinkRecord, history: string[]): Promise<Version | undefined> {
  // Nothing tells, so take the oldest: from a later one, what the person added since would look deleted
  return (await approvedPush(copy, record, history)) ?? record.base ?? record.sent[0];
}

/** The push from this computer that the hash in an approved version names. */
async function approvedPush(copy: RepoCopy, { base, sent, tried = [] }: LinkRecord, history: string[]): Promise<Version | undefined> {
  const newer = [...sent, ...tried].filter((s) => s.seq > (base?.seq ?? 0));
  if (newer.length > 0) {
    for (const blob of new Set(history)) {
      if (blob === base?.blob) break;
      const hash = pushedHash(await readBlob(copy, blob));
      const named = newer.find((s) => s.hash === hash);
      if (named) return named;
    }
  }
  return undefined;
}

/** The last push, when what is on its branch now was approved. An approver can edit it there, and drop the hash. */
async function editedOnBranch(copy: RepoCopy, { sent }: LinkRecord, history: string[], id: string): Promise<Version | undefined> {
  const last = sent.at(-1);
  const branch = last && last.branch !== copy.branch ? await readPushedBranch(copy, last.branch) : null;
  const file = branch?.files.find((f) => f.path === sharedPath(id));
  return file && history.includes(file.blob) ? last : undefined;
}

/** Something was pushed from here, and no approved version tells which push it came from. So it can be either. */
async function isUnsure(copy: RepoCopy, { sent, tried = [] }: LinkRecord, history: string[]): Promise<boolean> {
  if (sent.length + tried.length === 0) return false;
  for (const blob of new Set(history)) {
    if (pushedHash(await readBlob(copy, blob)) !== undefined) return false;
  }
  return true;
}

/** Null when it can't be read, which only matters if the person changed something. */
async function readStart(copy: RepoCopy, start: Pick<Version, "blob"> | undefined, id: string): Promise<ProductLine | null> {
  if (!start) return null;
  try {
    return parseSharedFile(await readBlob(copy, start.blob), id);
  } catch (err) {
    console.error("[sharing] start version", err);
    return null;
  }
}

/** The copy an earlier list has, or a new one when it's gone. */
const copyFor = (current: ProductLine) => async (earlier: string | undefined): Promise<string> => {
  const isThere = !!earlier && (await fs.access(earlier).then(() => true, () => false));
  return isThere ? earlier : path.join(process.cwd(), await saveCopy(current));
};

function settleOrFail(versions: Omit<Versions, "start"> & { start: ProductLine | null }, list?: ShownList, finish?: { confirmed: boolean }): Settled {
  const { start } = versions;
  if (!start) throw new SharingError("The version you started from couldn't be read, so nothing was changed.");
  try {
    return settle({ ...versions, start }, list, finish);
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
