import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import { DEFAULT_PRODUCT_LINE_ID, DEFAULT_PRODUCT_LINE_SETTINGS, metricTypeForLevel, createBlockTemplate, todayIso } from "./schemas";
import type { Entity, Block, ProductLine, ProductLineSettings, DiscoveryTree, Persona, AssumptionType, TestType, IceScore, EntityStatus, Metric, EntityLevel } from "./schemas";
import {
  getMetric,
  getChildMetrics,
  outcomesForMetric,
  activeOutcomeForMetric,
  nearestOutcomeAncestor,
  attachBlockedBecause,
  canParentMetric,
  changeFrequency,
  syncOutcomeParentage,
  releaseMetricTarget,
  reopenBlockedBy,
  placeOutcome,
  upsertDataPoint,
  createMetric,
  levelForMetric,
  type NewMetricInput,
} from "./metrics";
import type { SettingsFieldKey } from "./settings-redirect";
import { analyticsEmitter, type AnalyticsEventMap } from "./analytics-events";
import { getDescendantIds } from "./utils";
import { normalizeProductLine } from "./normalize-product-line";
import { catchUp } from "./catch-up";
import { combine } from "./sharing/combine";
import type { RenumberedStory } from "./sharing/combine-stories";
import { withNewStoryNumbers } from "./sharing/late-edits";
import { returnedText, type ListedClash } from "./sharing/clashes";
import { NEEDS_UPDATE } from "./sharing/errors";
import { readClashBox, writeClashBox, type ClashBoxState } from "./sharing/clash-memory";
import { changePushedBox, checkNewerInRepo, finishPullFromRepo, goBackInRepo, pullFromRepo, pushToRepo, recountInRepo, shareInRepo } from "./sharing/client";
import {
  REVISIONS_HEADER,
  SEEN_HEADER,
  type LinkedProductLine,
  type NewerReply,
  type PullReply,
  type RepoHost,
  type SaveReply,
  type SharingApiReply,
  type SharingInfo,
  type SharingMap,
} from "./sharing/types";
import { showToast } from "@/components/ui/toast";
import { saveOpenDrafts } from "./hooks/useKeepDraft";
import { renameInStories, StoryMapError } from "./story-backbone";
import type { SectionTab } from "./solution-tabs";
import { writeTreeFocus } from "./tree-focus-memory";

/** Result of the last Push or Pull of a linked product line, shown until dismissed. */
export interface RepoNote {
  tone: "info" | "warning" | "error";
  text: string;
  /** Where Pull saved the earlier version. */
  path?: string;
  link?: { url: string; label: string };
}

type NewerNote = "newer" | "needs-update" | "sign-in";

export type EntityTab = "discovery" | "signals" | "stories" | SectionTab;

export interface AppStore {
  // Data
  productLines: Record<string, ProductLine>;

  // Sharing through a repo. UI-only here: the server keeps the links.
  sharing: SharingMap;
  repoBusy: Record<string, "push" | "pull">;
  repoNotes: Record<string, RepoNote>;
  /** What the check found when the product line was opened. Nothing for one that is up to date. */
  newerNotes: Record<string, NewerNote>;
  /** The app is finding out if the last push was merged, and the person is waiting for it. */
  checkingMerge: Record<string, boolean>;
  /** Clashes of the last Pull, until the pull is finished. Also kept in localStorage. */
  clashLists: Record<string, ClashBoxState>;
  /** Product line whose pull would keep the person's version of this many clashes, waiting for them to confirm. */
  finishConfirm: { id: string; unsettled: number } | null;
  /** Product line whose first Push would start an empty repo, waiting for the person to confirm. */
  startConfirm: { id: string; branch: string } | null;
  pushProductLine: (id: string, startRepo?: boolean) => Promise<void>;
  pullProductLine: (id: string) => Promise<void>;
  /** Finishes a pull with clashes. Asks first when some of them aren't settled. */
  finishPull: (id: string, confirmed?: boolean) => Promise<void>;
  /** After a decline: takes what the last push sent out of the tree. */
  goBack: (id: string) => Promise<void>;
  cancelStart: () => void;
  cancelFinish: () => void;
  markClashPromptCopied: (id: string) => void;
  /** Only hides the box. The next Pull shows it again. */
  hideClashes: (id: string) => void;
  dismissRepoNote: (id: string) => void;
  /**
   * Looks for a newer approved version in the background, and if the last push was merged. `return` is for when the
   * person comes back to the page, and `wait` for looking again while they stay on it. Those two only look while
   * something about a push is still offered. `wait` doesn't show that it's looking.
   */
  checkForNewer: (id: string, reason?: "open" | "return" | "wait") => Promise<void>;
  dismissNewerNote: (id: string) => void;
  /** The person copied the prompt that sums up the last push. From then on they can create the request. */
  markSummaryPromptCopied: (id: string) => void;
  /** Closes the box about the last push and the link for creating its request. The next push offers them again. */
  closePushedBox: (id: string) => void;
  addSharedProductLine: (linked: LinkedProductLine) => void;
  /** Links a product line that is already here, then starts its first push. Returns why it wasn't linked, or null. */
  shareProductLine: (id: string, repoUrl: string) => Promise<string | null>;

  // UI state
  currentProductLineId: string;
  currentEntityId: string | null;
  isHydrated: boolean;
  /** store.json is there but can't be read as data. */
  isDataFileDamaged: boolean;
  sidebarOpen: boolean;
  viewMode: "discovery" | "metric-tree";
  /**
   * A metric the tree should scroll to and centre on. UI-only, cleared as soon
   * as the tree has scrolled, so it never fires twice.
   */
  focusedMetricId: string | null;
  focusMetric: (metricId: string) => void;
  clearFocusedMetric: () => void;
  /**
   * The metric the tree is currently "zoomed" into — sticky across
   * navigation and persisted per product line so the tree reopens where the
   * builder left it. Distinct from `focusedMetricId`, which is a one-shot
   * scroll trigger.
   */
  treeFocusMetricId: string | null;
  setTreeFocus: (metricId: string | null) => void;
  clearTreeFocus: () => void;
  /** Switch to the metric tree and centre it on one metric. */
  openMetricTreeAt: (metricId: string) => void;
  /** Explicit expand/collapse overrides on top of the default fold. UI-only, never persisted. */
  expandedMetricIds: Record<string, boolean>;
  toggleMetricExpanded: (metricId: string, expanded: boolean) => void;
  resetMetricExpansion: () => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setViewMode: (mode: "discovery" | "metric-tree") => void;
  /** Tab open on an item's page. Every other item starts on Details. UI-only, never persisted. */
  entityTab: { entityId: string; tab: EntityTab } | null;
  setEntityTab: (entityId: string, tab: EntityTab) => void;
  clearEntityTab: () => void;
  settingsOpen: boolean;
  settingsTab: "product-line" | "appearance";
  openSettings: (source: "header-link") => void;
  closeSettings: () => void;
  setSettingsTab: (tab: "product-line" | "appearance") => void;
  settingsRedirect: {
    actionName: string;
    missingFields: SettingsFieldKey[];
    returnEntityId: string | null;
  } | null;
  openSettingsWithRedirect: (plId: string, redirect: { actionName: string; missingFields: SettingsFieldKey[]; returnEntityId: string | null }) => void;
  exitSettingsRedirect: () => void;
  personaPanelOpen: boolean;
  personaPanelId: string | null;
  openPersonaPanel: (id?: string) => void;
  closePersonaPanel: () => void;
  storyDetailOpen: boolean;
  storyDetailSolutionId: string | null;
  storyDetailStoryId: string | null;
  openStoryDetail: (solutionId: string, storyId: string) => void;
  closeStoryDetail: () => void;
  navigateStoryDetail: (storyId: string) => void;
  setStoryDone: (solutionId: string, storyId: string, done: boolean) => void;
  addStoryToCell: (
    solutionId: string,
    cell: { activity: string; task: string; iteration: import("./schemas").StoryIteration; persona: string; taskType: "user" | "system" },
    title: string
  ) => string | null;
  /** Applies one story-backbone.ts edit to a solution. Returns the reason when the edit isn't allowed. */
  editStoryMap: (solutionId: string, edit: (solution: Entity) => void) => string | null;

  // Persistence
  hydrate: () => Promise<void>;
  resetData: () => Promise<void>;
  startPolling: () => void;
  stopPolling: () => void;

  // Navigation
  switchProductLine: (id: string) => void;
  navigateTo: (id: string | null) => void;
  navigateUp: () => void;
  navigateToChild: (childId: string) => void;
  navigateFromMetricTree: (entityId: string) => void;
  reparentEntity: (entityId: string, newParentId: string) => void;

  // Product Line CRUD
  /** `sharing` is passed when the server has already stored the product line with a repo link. */
  addProductLine: (pl: ProductLine, sharing?: SharingInfo) => void;
  updateProductLine: (id: string, updates: Partial<Pick<ProductLine, "name" | "description" | "status">>) => void;
  updateProductLineSettings: (id: string, patch: Partial<ProductLineSettings>) => void;
  updateTree: (plId: string, updates: Partial<Pick<DiscoveryTree, "title" | "description" | "rootChildren">>) => void;
  deleteProductLine: (id: string) => void;
  addRootEntity: (entity: Entity) => void;

  // Entity CRUD
  updateEntity: (id: string, updates: Partial<Entity>) => void;
  addChildEntity: (parentId: string, entity: Entity) => void;
  deleteEntity: (id: string) => void;
  dropEntityCascade: (id: string) => void;
  setEntityStatus: (id: string, status: EntityStatus) => void;

  // Block CRUD
  addBlock: (entityId: string, block: Block) => void;
  updateBlock: (entityId: string, blockId: string, updates: Partial<Block>) => void;
  removeBlock: (entityId: string, blockId: string) => void;

  // Metric CRUD — metrics belong to the product line, not to an entity
  addMetric: (input: NewMetricInput) => string | null;
  updateMetric: (metricId: string, updates: Partial<Pick<Metric, "name" | "metricType" | "frequency" | "valueFormat" | "status" | "initialValue" | "numericTarget" | "startDate" | "endDate">>) => void;
  removeMetric: (metricId: string) => void;
  reparentMetric: (metricId: string, newParentMetricId: string | undefined) => void;
  recordMetricValue: (metricId: string, date: string, value: number) => void;
  reorderMetrics: (parentMetricId: string | undefined, metricIds: string[]) => void;

  // Outcome <-> metric linking
  attachOutcome: (metricId: string, entityId: string) => void;
  detachOutcome: (entityId: string) => void;
  createOutcomeForMetric: (metricId: string, title: string) => string | null;

  // Product Line Block CRUD
  addProductLineBlock: (plId: string, block: Block) => void;
  updateProductLineBlock: (plId: string, blockId: string, updates: Partial<Block>) => void;
  removeProductLineBlock: (plId: string, blockId: string) => void;

  // Persona CRUD
  addPersona: (persona: Persona) => void;
  updatePersona: (id: string, updates: Partial<Pick<Persona, "name" | "description">>) => void;
  deletePersona: (id: string) => void;
  assignPersona: (entityId: string, personaId: string | undefined) => void;
  assignSecondaryPersonas: (entityId: string, personaIds: string[]) => void;
  assignAssumptionType: (entityId: string, assumptionType: AssumptionType | undefined) => void;
  assignTestType: (entityId: string, testType: TestType | undefined) => void;
  updateIceScore: (entityId: string, iceScore: IceScore) => void;
}

// Debounced save to /api/store
interface PendingSave {
  productLines: Record<string, ProductLine>;
  /** Captured with productLines, so an old copy is never sent with a newer revision. */
  revisions: Record<string, number>;
  /** The `fileEpoch` it was made in. */
  epoch: number;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave: PendingSave | null = null;
let failedSave: PendingSave | null = null;
/** Saves that failed one after another. The next save that works sets it back to 0. */
let failedInARow = 0;
let saveChain: Promise<boolean> = Promise.resolve(true);
let savesInFlight = 0;
let lastSavedAt = 0;
let pollingInterval: ReturnType<typeof setInterval> | null = null;
/** Tells other tabs that a linked product line was added or pulled. */
let tabChannel: BroadcastChannel | null = null;
/** Goes up when a linked product line arrives from the server, so older replies of GET are fetched again. */
let serverEpoch = 0;
/** Product lines as last loaded or saved. One that isn't here holds an edit made in this tab. */
const syncedLines = new WeakSet<ProductLine>();
/** The product lines in the file as this page last saw them, which is where its unsaved edits started from. */
let fileLines: Record<string, ProductLine> = {};
/** Goes up when what someone else wrote was brought in, so a save made before that isn't sent any more. */
let fileEpoch = 0;
/**
 * For each product line being pulled, the last version the server accepted from
 * this page. The pull combines exactly that one, so an edit is late when it was
 * made after it. The server's own copy won't do: what a coding agent added there
 * would look deleted by the page.
 */
const pullStarts = new Map<string, ProductLine>();
/**
 * Set right before the store takes over data the server already has. Saving that
 * again would only make other tabs reload and save in turn, and one of those
 * saves could overwrite what a coding agent wrote in between.
 */
let cameFromServer = false;

/** Everything on the page, ready to send. */
function makeSave(productLines = useAppStore.getState().productLines): PendingSave {
  const revisions: Record<string, number> = {};
  for (const [id, info] of Object.entries(useAppStore.getState().sharing)) revisions[id] = info.revision;
  return { productLines, revisions, epoch: fileEpoch };
}

function debouncedSave(productLines: Record<string, ProductLine>) {
  if (saveTimer) clearTimeout(saveTimer);
  pendingSave = makeSave(productLines);
  failedSave = null;
  saveTimer = setTimeout(sendPendingSave, 500);
}

/** Saves go out one after another, in the order they were made. */
function sendPendingSave(): Promise<boolean> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const save = pendingSave ?? failedSave;
  pendingSave = null;
  failedSave = null;
  if (!save) return saveChain;
  savesInFlight++;
  saveChain = saveChain
    .then(() => postSave(save))
    .finally(() => { savesInFlight--; });
  return saveChain;
}

/** Sends a waiting save now and waits for one in flight. False when it failed. */
export function flushSave(): Promise<boolean> {
  if (pendingSave || (failedSave && savesInFlight === 0)) return sendPendingSave();
  return saveChain;
}

/** Also sends what is edited during that save. False when it failed. */
async function saveEverything(): Promise<boolean> {
  do {
    if (!(await flushSave())) return false;
  } while (pendingSave);
  return true;
}

/**
 * Linked product lines that were pulled, linked or unlinked somewhere else. The
 * server and `reloadLinked` bring those in.
 */
function changedLinks(sharing: SharingMap): Set<string> {
  const known = useAppStore.getState().sharing;
  return new Set([...Object.keys(sharing), ...Object.keys(known)].filter((id) => sharing[id]?.revision !== known[id]?.revision));
}

function warnKept(names: string[]) {
  for (const name of names) {
    showToast({ message: `Something you changed in ${name} was also changed outside this page. Your version was kept.`, durationMs: 8000 });
  }
}

/** A coding agent or another tab wrote the file since this page last saw it. Puts that on the page, together with the edits made here. */
async function catchUpWithFile(): Promise<void> {
  const res = await fetch("/api/store");
  const json = await res.json();
  if (!json.exists || !json.data) throw new Error("The saved data could not be read");
  const data = json.data as Record<string, ProductLine>;
  const skip = changedLinks((json.sharing ?? {}) as SharingMap);
  for (const pl of Object.values(data)) {
    normalizeProductLine(pl);
    syncedLines.add(pl);
  }
  const state = useAppStore.getState();
  const { productLines, renumbered, kept } = catchUp(fileLines, state.productLines, data, skip);
  for (const id of skip) {
    if (fileLines[id]) data[id] = fileLines[id];
    else delete data[id];
  }
  fileLines = data;
  fileEpoch++;
  lastSavedAt = json.mtime ?? 0;
  const currentProductLineId = productLines[state.currentProductLineId] ? state.currentProductLineId : Object.keys(productLines)[0] ?? DEFAULT_PRODUCT_LINE_ID;
  const shown = productLines[currentProductLineId];
  useAppStore.setState({ ...(shown ? missingSelection(state, shown) : {}), productLines, currentProductLineId });
  followRenumbered(renumbered);
  warnKept(kept);
}

async function postSave(save: PendingSave, attempt = 1): Promise<boolean> {
  if (save.epoch !== fileEpoch) save = makeSave();
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", [SEEN_HEADER]: String(lastSavedAt) };
    if (Object.keys(save.revisions).length > 0) {
      // Header values must be plain ASCII.
      headers[REVISIONS_HEADER] = JSON.stringify(save.revisions).replace(
        /[\u007f-\uffff]/g,
        (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
      );
    }
    const res = await fetch("/api/store", {
      method: "POST",
      headers,
      body: JSON.stringify(save.productLines),
    });
    const reply = (await res.json()) as SaveReply;
    if (reply.changed && attempt < 5) {
      await catchUpWithFile();
      // Everything on the page goes out now, so nothing is left waiting
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      pendingSave = null;
      return postSave(makeSave(), attempt + 1);
    }
    if (!res.ok || !reply.ok) throw new Error(reply.error ?? `HTTP ${res.status}`);
    lastSavedAt = reply.mtime ?? Date.now();
    if (failedInARow > 1) showToast({ message: "Your changes are saved again.", tone: "success" });
    failedInARow = 0;
    const stale = reply.stale ?? [];
    for (const id of Object.keys(fileLines)) if (!save.productLines[id]) delete fileLines[id];
    for (const [id, pl] of Object.entries(save.productLines)) {
      if (stale.includes(id)) continue;
      syncedLines.add(pl);
      fileLines[id] = pl;
      if (pullStarts.has(id)) pullStarts.set(id, pl);
    }
    forgetDeletedLinks(save);
    // A running pull combines the edits made meanwhile, so it brings its own version in
    const old = stale.filter((id) => useAppStore.getState().repoBusy[id] !== "pull");
    if (old.length > 0) await reloadLinked(old);
    return true;
  } catch (err) {
    console.warn("[ProductAgent] Failed to save data:", err);
    failedSave = save;
    // The first one is tried again within seconds, which is often enough
    if (++failedInARow === 2) {
      showToast({ message: "Your latest changes aren't saved yet. Keep this page open and check that Product Agent is still running.", durationMs: 15000 });
    }
    return false;
  }
}

/**
 * A deleted product line keeps its sharing entry until the server has the
 * deletion, because the header is how it knows. Keeping it longer would delete
 * the product line again if it were opened from the repo later.
 */
function forgetDeletedLinks(save: PendingSave) {
  const { productLines, sharing } = useAppStore.getState();
  const gone = Object.keys(save.revisions).filter((id) => !save.productLines[id] && !productLines[id] && sharing[id]);
  if (gone.length === 0) return;
  const next = { ...sharing };
  for (const id of gone) delete next[id];
  useAppStore.setState({ sharing: next });
}

function warnEditLost(name: string) {
  showToast({
    message: `Your last edit to ${name} wasn't saved because a newer version was pulled.`,
    tone: "error",
    durationMs: 8000,
  });
}

/** The selected item or open story may not exist in the version that replaced the product line. */
function missingSelection(
  state: Pick<AppStore, "currentEntityId" | "storyDetailSolutionId">,
  pl: ProductLine,
): Partial<AppStore> {
  const patch: Partial<AppStore> = {};
  if (state.currentEntityId && !pl.entities[state.currentEntityId]) patch.currentEntityId = null;
  const storyGone = state.storyDetailSolutionId && !pl.entities[state.storyDetailSolutionId];
  if (patch.currentEntityId === null || storyGone) {
    patch.storyDetailOpen = false;
    patch.storyDetailSolutionId = null;
    patch.storyDetailStoryId = null;
  }
  return patch;
}

/** Puts product lines and their sharing info in the store in one step. With `unsaved`, they hold an edit the server doesn't have yet. */
function applyLinked(lines: LinkedProductLine[], unsaved = false) {
  if (lines.length === 0) return;
  serverEpoch++;
  if (!unsaved) {
    for (const { productLine } of lines) {
      syncedLines.add(productLine);
      fileLines[productLine.id] = productLine;
    }
  }
  // Plain objects rather than an immer draft, so syncedLines sees the same references.
  const state = useAppStore.getState();
  const productLines = { ...state.productLines };
  const sharing = { ...state.sharing };
  let patch: Partial<AppStore> = {};
  for (const linked of lines) {
    const id = linked.productLine.id;
    productLines[id] = linked.productLine;
    sharing[id] = linked.sharing;
    if (id === state.currentProductLineId) patch = missingSelection(state, linked.productLine);
  }
  cameFromServer = !unsaved;
  // Whatever clashed or was newer, was so for the version before
  for (const { productLine } of lines) {
    setClashBox(productLine.id, undefined);
    setNewerNote(productLine.id);
  }
  useAppStore.setState({ ...patch, productLines, sharing });
}

/** Puts a pulled version on the page, together with any edit made since `start`, the version the pull combined. */
function applyPulled(start: ProductLine, pulled: LinkedProductLine, renumbered: RenumberedStory[]) {
  const current = useAppStore.getState().productLines[start.id];
  if (current !== start) {
    try {
      const page = withNewStoryNumbers({ start, current }, pulled.productLine, renumbered);
      const late = combine(page.start, page.current, pulled.productLine);
      if (late.ok) {
        fileLines[start.id] = pulled.productLine;
        applyLinked([{ ...pulled, productLine: late.productLine }], true);
        followRenumbered(page.moved);
        followRenumbered(late.renumbered);
        return;
      }
    } catch (err) {
      console.warn("[ProductAgent] Failed to combine a late edit:", err);
    }
    // The edit touched what the pull has just changed
    warnEditLost(current.name);
  }
  applyLinked([pulled]);
  followRenumbered(renumbered);
}

/** Keeps the open story open when the pull gave it another number. */
function followRenumbered(renumbered: RenumberedStory[]) {
  const { storyDetailSolutionId, storyDetailStoryId } = useAppStore.getState();
  const open = renumbered.find((r) => r.solutionId === storyDetailSolutionId && r.from === storyDetailStoryId);
  if (open) useAppStore.setState({ storyDetailStoryId: open.to });
}

/**
 * Replaces the linked product lines this tab holds an old copy of, and nothing
 * else. Without `only`, also adds linked product lines another tab added.
 */
async function reloadLinked(only?: string[]): Promise<void> {
  try {
    const epoch = serverEpoch;
    const res = await fetch("/api/store");
    const json = await res.json();
    if (epoch !== serverEpoch) return reloadLinked(only);
    if (!json.exists || !json.data) return;
    const data = json.data as Record<string, ProductLine>;
    const sharing = (json.sharing ?? {}) as SharingMap;
    const state = useAppStore.getState();
    const lines: LinkedProductLine[] = [];
    const links = { ...state.sharing };
    let linksChanged = false;
    for (const id of only ?? Object.keys(sharing)) {
      const productLine = data[id];
      const info = sharing[id];
      if (!productLine || !info) continue;
      const current = state.productLines[id];
      // Deleted here and not saved yet.
      if (!current && state.sharing[id]) continue;
      // Already up to date: replacing it could drop a newer edit.
      if (current && state.sharing[id]?.revision === info.revision) continue;
      // Linked in another tab, and nothing was pulled since: what's here is no old copy.
      if (current && !state.sharing[id] && info.isUnpulled) {
        links[id] = info;
        linksChanged = true;
        continue;
      }
      if (current && !syncedLines.has(current)) warnEditLost(current.name);
      normalizeProductLine(productLine);
      lines.push({ productLine, sharing: info });
    }
    // A pull in another tab can also end a link.
    const ended = only ? [] : Object.keys(links).filter((id) => state.productLines[id] && data[id] && !sharing[id]);
    for (const id of ended) delete links[id];
    if (linksChanged || ended.length > 0) {
      serverEpoch++;
      useAppStore.setState({ sharing: links });
    }
    applyLinked(lines);
  } catch (err) {
    console.warn("[ProductAgent] Failed to reload shared product lines:", err);
  }
}

/** Takes the sharing info of a reply that carries no product line. */
async function applySharing(id: string, info: SharingInfo): Promise<void> {
  const state = useAppStore.getState();
  if (!state.productLines[id]) return;
  // A different revision means this tab's copy is old. The two only change together.
  if (state.sharing[id]?.revision !== info.revision) return reloadLinked([id]);
  useAppStore.setState({ sharing: { ...state.sharing, [id]: info } });
}

export function requestName(host: RepoHost): string {
  if (host === "github") return "pull request";
  if (host === "gitlab") return "merge request";
  return "request";
}

function setRepoNote(id: string, note: RepoNote) {
  useAppStore.setState({ repoNotes: { ...useAppStore.getState().repoNotes, [id]: note } });
}

/** The running check of each product line. A Push or Pull ends it, because that gives the answer itself. So does closing the offers of a push. */
const newerChecks = new Map<string, symbol>();

/** Product lines whose note about a newer version the person closed, until they open it again, push or pull. */
const dismissedNewer = new Set<string>();

function setCheckingMerge(id: string, isChecking: boolean) {
  if (!!useAppStore.getState().checkingMerge[id] === isChecking) return;
  useAppStore.setState((draft) => {
    if (isChecking) draft.checkingMerge[id] = true;
    else delete draft.checkingMerge[id];
  });
}

/** The answer of the running check isn't used anymore. */
function endNewerCheck(id: string) {
  newerChecks.delete(id);
  setCheckingMerge(id, false);
}

function setNewerNote(id: string, note?: NewerNote) {
  useAppStore.setState((draft) => {
    if (note) draft.newerNotes[id] = note;
    else delete draft.newerNotes[id];
  });
}

/** Why a Push or Pull didn't work. */
function setFailedNote(id: string, error: string) {
  // The note about a newer version says to pull it, and this app can't
  if (error === NEEDS_UPDATE) setNewerNote(id);
  setRepoNote(id, { tone: "error", text: error });
}

/** Runs one Push or Pull per product line at a time. */
async function runRepoAction(id: string, kind: "push" | "pull", action: () => Promise<void>) {
  if (useAppStore.getState().repoBusy[id]) return;
  endNewerCheck(id);
  dismissedNewer.delete(id);
  useAppStore.setState((draft) => {
    draft.repoBusy[id] = kind;
    delete draft.repoNotes[id];
    draft.startConfirm = null;
    draft.finishConfirm = null;
  });
  try {
    await action();
  } finally {
    useAppStore.setState((draft) => {
      delete draft.repoBusy[id];
    });
  }
}

function setClashBox(id: string, box: ClashBoxState | undefined) {
  writeClashBox(id, box);
  useAppStore.setState((draft) => {
    if (box) draft.clashLists[id] = box;
    else delete draft.clashLists[id];
  });
}

function changeClashBox(id: string, change: Partial<ClashBoxState>) {
  const box = useAppStore.getState().clashLists[id];
  if (box) setClashBox(id, { ...box, ...change });
}

/** How often each box was counted again, so only the last answer is used. */
const recounts = new Map<string, number>();

/** Counts again which clashes are settled. A coding agent settles them outside the page, so nothing here tells. */
async function recountClashes(id: string) {
  const asked = useAppStore.getState().clashLists[id];
  if (!asked) return;
  const turn = (recounts.get(id) ?? 0) + 1;
  recounts.set(id, turn);
  const reply = await recountInRepo(id, asked);
  const box = useAppStore.getState().clashLists[id];
  // Without an answer the box stays as it is. The next Pull counts too.
  if (!reply.ok || recounts.get(id) !== turn || box?.clashes !== asked.clashes) return;
  const now = new Map(reply.data.clashes.map((clash) => [clash.key, clash]));
  const clashes = box.clashes.map(({ isSettled: _was, isGone: _gone, ...clash }) => {
    const found = now.get(clash.key);
    if (!found) return { ...clash, isSettled: true as const, isGone: true as const };
    return { ...clash, mine: found.mine, ...(found.isSettled ? { isSettled: true as const } : {}) };
  });
  if (JSON.stringify(clashes) !== JSON.stringify(box.clashes)) setClashBox(id, { ...box, clashes });
}

/** Shown straight away. The server remembers it for after a reload. */
function changePushed(id: string, change: "copied" | "closed") {
  const { pushed, requestSeq } = useAppStore.getState().sharing[id] ?? {};
  const seq = pushed?.seq ?? requestSeq;
  if (seq === undefined) return;
  endNewerCheck(id);
  useAppStore.setState((draft) => {
    const info = draft.sharing[id];
    if (change === "closed") {
      delete info.pushed;
      delete info.requestUrl;
      delete info.requestSeq;
    } else if (info.pushed) info.pushed.promptCopied = true;
  });
  void changePushedBox(id, seq, change);
}

/** Pull, going back and finishing either one: the same steps around a different request. */
async function runPull(
  id: string, request: () => Promise<SharingApiReply<PullReply>>, keepsPrompt: (listed: ListedClash[]) => boolean, isBack = false,
): Promise<void> {
  if (!(await saveEverything())) {
    setRepoNote(id, { tone: "error", text: `Your latest edit couldn't be saved, so nothing was ${isBack ? "changed" : "pulled"}.` });
    return;
  }
  pullStarts.set(id, useAppStore.getState().productLines[id]);
  const reply = await request();
  // A save sent before the pull finished can still be waiting for its reply
  await saveChain;
  const start = pullStarts.get(id)!;
  pullStarts.delete(id);
  if (!reply.ok) {
    setFailedNote(id, reply.error);
    return;
  }
  const { data } = reply;
  setNewerNote(id, data.outcome === "approved" && data.hasNewer ? "newer" : undefined);
  if (data.outcome === "unlinked") {
    serverEpoch++;
    useAppStore.setState((draft) => { delete draft.sharing[id]; });
    tabChannel?.postMessage("linked-changed");
    const name = useAppStore.getState().productLines[id]?.name;
    const what = data.isUnsure
      ? `A version of ${name} is approved in ${data.repoName}, and the app can't tell if it came from your push.`
      : `Someone else's version of ${name} is approved in ${data.repoName}.`;
    setRepoNote(id, {
      tone: "warning",
      text: `${what} Your product line wasn't changed, and it isn't linked to that repo anymore.`,
    });
    return;
  }
  if (data.outcome === "confirm-finish") {
    await applySharing(id, data.sharing);
    useAppStore.setState({ finishConfirm: { id, unsettled: data.unsettled } });
    return;
  }
  // The box can still be about the other one of the two
  const isSameKind = !!useAppStore.getState().clashLists[id]?.sentBlob === isBack;
  if (data.outcome !== "clashes" && isSameKind) setClashBox(id, undefined);
  if (data.outcome === "pulled") {
    const { productLines, sharing } = useAppStore.getState();
    if (!productLines[id]) return;
    if (sharing[id]?.revision === data.sharing.revision) {
      // A save reply already brought this version in. Keep any edit made since.
      await applySharing(id, data.sharing);
    } else {
      applyPulled(start, { productLine: data.productLine, sharing: data.sharing }, data.renumbered);
    }
    tabChannel?.postMessage("linked-changed");
    const result = [
      isBack
        ? `You're back on the approved version.${data.keptChanges ? " What you changed after the push is still here." : ""}`
        : data.keptChanges
        ? "You have the latest approved version, and your changes were kept."
        : "You have the latest approved version.",
      returnedText(data.returned, isBack),
    ].filter(Boolean).join(" ");
    setRepoNote(id, data.copyPath
      ? { tone: "info", text: `${result} Your earlier version is saved in`, path: data.copyPath }
      : { tone: "info", text: result });
    if (!isBack) analyticsEmitter.emit("ProductLinePulled", {});
    return;
  }
  await applySharing(id, data.sharing);
  if (data.outcome === "clashes") {
    const { clashes, blob, listed, sentBlob } = data;
    setClashBox(id, { clashes, blob, listed, ...(sentBlob ? { sentBlob } : {}), revision: data.sharing.revision, promptCopied: keepsPrompt(listed) });
  } else if (data.outcome === "up-to-date") {
    setRepoNote(id, {
      tone: "info",
      text: data.hasOwnChanges
        ? "No newer version was approved. Your changes are still here."
        : "You have the latest approved version.",
    });
  } else if (data.outcome === "approved") {
    setRepoNote(id, { tone: "info", text: "Your change was approved, so nothing was changed." });
  } else if (data.outcome === "not-approved-yet") {
    setRepoNote(id, {
      tone: "info",
      text: data.emptyRepo
        ? "The repo is empty, so there's nothing to pull yet. Push to put the first version in it."
        : "No approved version yet. There's nothing to pull until the first request is merged.",
    });
  } else {
    setRepoNote(id, { tone: "warning", text: "The repo no longer holds this product line. Your copy is unchanged." });
  }
}

/** `isBack` is for going back after a decline. The list of the one doesn't fit the other. */
function startPull(id: string, isBack: boolean): Promise<void> {
  const box = useAppStore.getState().clashLists[id];
  const list = !!box?.sentBlob === isBack ? box : undefined;
  // The prompt copied before still holds when it had all of these clashes
  const isInPrompt = (clash: ListedClash) => list?.listed.some((x) => x.key === clash.key && x.theirsHash === clash.theirsHash);
  return runPull(
    id, () => (isBack ? goBackInRepo : pullFromRepo)(id, list), (listed) => !!list?.promptCopied && listed.every(isInPrompt), isBack,
  );
}

/** Strips the fields an outcome contributed, leaving a plain tracked metric. */
/** A new Business or Product Outcome arrives with a metric of its own. */
function seedOutcomeMetric(pl: ProductLine, entity: Entity, parentMetricId: string | undefined): void {
  if (entity.level !== "business_outcome" && entity.level !== "product_outcome") return;
  if (entity.metricId) return;
  const metric = createMetric(`metric-${entity.id}`, {
    name: "Key metric",
    metricType: metricTypeForLevel(entity.level),
    parentMetricId,
  });
  pl.metrics ??= [];
  pl.metrics.push(metric);
  entity.metricId = metric.id;
}

export const useAppStore = create<AppStore>()(subscribeWithSelector(immer((set, get) => ({
  productLines: {} as Record<string, ProductLine>,
  sharing: {},
  repoBusy: {},
  repoNotes: {},
  newerNotes: {},
  checkingMerge: {},
  clashLists: {},
  finishConfirm: null,
  startConfirm: null,

  pushProductLine: (id, startRepo = false) => runRepoAction(id, "push", async () => {
    if (!(await flushSave())) {
      setRepoNote(id, { tone: "error", text: "Your latest edit couldn't be saved, so nothing was sent." });
      return;
    }
    const reply = await pushToRepo(id, startRepo);
    if (!reply.ok) {
      setFailedNote(id, reply.error);
      return;
    }
    setNewerNote(id);
    const { data } = reply;
    await applySharing(id, data.sharing);
    // A list for going back is about the push before
    if ((data.outcome === "pushed" || data.outcome === "taken-back") && get().clashLists[id]?.sentBlob) setClashBox(id, undefined);
    if (data.outcome === "confirm-start") {
      set({ startConfirm: { id, branch: data.branch } });
    } else if (data.outcome === "started") {
      setRepoNote(id, { tone: "info", text: `Pushed to ${data.branch}. This is now the approved version, and your team can open it.` });
      analyticsEmitter.emit("ProductLinePushed", {});
    } else if (data.outcome === "nothing-to-send") {
      setRepoNote(id, { tone: "info", text: "Nothing to push. This is the approved version." });
    } else if (data.outcome === "taken-back") {
      setRepoNote(id, { tone: "info", text: "Pushed. This is the approved version again, so your open request has no changes left." });
      analyticsEmitter.emit("ProductLinePushed", {});
    } else if (data.outcome === "pull-first") {
      setRepoNote(id, { tone: "warning", text: "A newer version was approved. Pull it first, then push." });
    } else {
      // Normally the box about the push says what to do next
      if (data.earlier) {
        setRepoNote(id, {
          tone: "warning",
          text: "Someone else changed your earlier request, so this push has a branch of its own. What they changed there isn't in it.",
          ...(data.earlier.url ? { link: { url: data.earlier.url, label: "Open the earlier request" } } : {}),
        });
      } else if (!data.sharing.pushed) setRepoNote(id, { tone: "info", text: `Pushed. Create the ${requestName(data.sharing.host)} to get it approved.` });
      analyticsEmitter.emit("ProductLinePushed", {});
    }
  }),

  pullProductLine: (id) => runRepoAction(id, "pull", () => startPull(id, false)),
  goBack: (id) => runRepoAction(id, "pull", () => startPull(id, true)),

  finishPull: (id, confirmed = false) => runRepoAction(id, "pull", async () => {
    const list = get().clashLists[id];
    if (list) await runPull(id, () => finishPullFromRepo(id, list, confirmed), () => false, !!list.sentBlob);
  }),

  cancelStart: () => set({ startConfirm: null }),
  cancelFinish: () => set({ finishConfirm: null }),
  markClashPromptCopied: (id) => changeClashBox(id, { promptCopied: true }),
  hideClashes: (id) => changeClashBox(id, { isHidden: true }),
  dismissRepoNote: (id) => set((draft) => { delete draft.repoNotes[id]; }),
  checkForNewer: async (id, reason = "open") => {
    const isReturn = reason !== "open";
    const { revision, requestUrl, pushed, canGoBack } = get().sharing[id] ?? {};
    if (get().repoBusy[id] || (isReturn && !requestUrl && !pushed && !canGoBack)) return;
    // The one that is running gives the answer
    if (reason === "wait" && get().checkingMerge[id]) return;
    if (!isReturn) dismissedNewer.delete(id);
    const check = Symbol();
    newerChecks.set(id, check);
    setCheckingMerge(id, reason !== "wait" && !!(requestUrl || canGoBack));
    const reply = await checkNewerInRepo(id, !!get().clashLists[id]);
    if (newerChecks.get(id) !== check) return;
    setCheckingMerge(id, false);
    if (get().sharing[id]?.revision !== revision) return;
    // Any other failure, such as no network, is no news
    if (!reply.ok && isReturn) return;
    const { outcome, sharing, isMerged }: NewerReply = reply.ok ? reply.data : { outcome: "nothing-newer" };
    // With another revision, another browser pulled. Taking that version in is up to the next load.
    if (sharing && sharing.revision === revision) set((draft) => { draft.sharing[id] = sharing; });
    if (isMerged) dismissedNewer.delete(id);
    if (dismissedNewer.has(id)) return;
    setNewerNote(id, outcome === "nothing-newer" ? undefined : outcome);
  },
  dismissNewerNote: (id) => {
    dismissedNewer.add(id);
    setNewerNote(id);
  },
  markSummaryPromptCopied: (id) => changePushed(id, "copied"),
  closePushedBox: (id) => changePushed(id, "closed"),

  addSharedProductLine: ({ productLine, sharing }) => {
    applyLinked([{ productLine, sharing }]);
    get().switchProductLine(productLine.id);
    set({ settingsOpen: false, settingsRedirect: null });
    tabChannel?.postMessage("linked-changed");
  },

  shareProductLine: async (id, repoUrl) => {
    if (!(await saveEverything())) return "Your latest edit couldn't be saved, so nothing was linked.";
    const reply = await shareInRepo(repoUrl, id);
    if (!reply.ok) return reply.error;
    serverEpoch++;
    set((draft) => { draft.sharing[id] = reply.data.sharing; });
    tabChannel?.postMessage("linked-changed");
    void get().pushProductLine(id);
    return null;
  },

  currentProductLineId: DEFAULT_PRODUCT_LINE_ID,
  currentEntityId: null,
  isHydrated: false,
  isDataFileDamaged: false,
  sidebarOpen: true,
  viewMode: "discovery" as "discovery" | "metric-tree",
  focusedMetricId: null as string | null,
  focusMetric: (metricId) => set({ focusedMetricId: metricId }),
  clearFocusedMetric: () => set({ focusedMetricId: null }),
  treeFocusMetricId: null as string | null,
  setTreeFocus: (metricId) => {
    set({ treeFocusMetricId: metricId, expandedMetricIds: {} });
    writeTreeFocus(get().currentProductLineId, metricId);
  },
  // No memory write here: null means "go back to root", and the tree
  // re-resolves to the root metric itself when it sees a null focus.
  clearTreeFocus: () => set({ treeFocusMetricId: null, expandedMetricIds: {} }),
  openMetricTreeAt: (metricId) => set((draft) => {
    draft.viewMode = "metric-tree";
    draft.currentEntityId = null;
    draft.focusedMetricId = metricId;
    // Immer draft can't call setTreeFocus (it's a plain set-based action), so
    // only the in-memory field is updated here. The localStorage write
    // happens the next time the builder focuses a metric from the tree view.
    draft.treeFocusMetricId = metricId;
    draft.expandedMetricIds = {};
  }),
  expandedMetricIds: {},
  toggleMetricExpanded: (metricId, expanded) =>
    set((draft) => {
      draft.expandedMetricIds[metricId] = expanded;
    }),
  resetMetricExpansion: () => set({ expandedMetricIds: {} }),
  toggleSidebar: () => set((draft) => { draft.sidebarOpen = !draft.sidebarOpen; }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setViewMode: (mode) => set((draft) => {
    draft.viewMode = mode;
    draft.focusedMetricId = null;
    draft.currentEntityId = null;
  }),
  entityTab: null,
  setEntityTab: (entityId, tab) => set({ entityTab: { entityId, tab } }),
  clearEntityTab: () => set({ entityTab: null }),
  settingsOpen: false,
  settingsTab: "product-line",
  openSettings: (source) => {
    set({ settingsOpen: true, settingsTab: "product-line" });
    analyticsEmitter.emit("SettingsPageOpened", { source, productLineId: get().currentProductLineId });
  },
  closeSettings: () => set({ settingsOpen: false, settingsRedirect: null }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),
  settingsRedirect: null,
  openSettingsWithRedirect: (plId, redirect) => set((draft) => {
    if (plId !== draft.currentProductLineId) {
      draft.currentProductLineId = plId;
      // The focused metric belongs to the line we are leaving, so drop it and let
      // the tree re-resolve from the new line's own memory.
      draft.treeFocusMetricId = null;
      if (typeof window !== "undefined") localStorage.setItem("pa-current-pl", plId);
    }
    draft.settingsOpen = true;
    draft.settingsTab = "product-line";
    draft.currentEntityId = redirect.returnEntityId;
    draft.settingsRedirect = redirect;
  }),
  exitSettingsRedirect: () => set({ settingsOpen: false, settingsRedirect: null }),
  personaPanelOpen: false,
  personaPanelId: null,
  openPersonaPanel: (id) => set({ personaPanelOpen: true, personaPanelId: id ?? null }),
  closePersonaPanel: () => set({ personaPanelOpen: false, personaPanelId: null }),
  storyDetailOpen: false,
  storyDetailSolutionId: null,
  storyDetailStoryId: null,
  openStoryDetail: (solutionId, storyId) => set({ storyDetailOpen: true, storyDetailSolutionId: solutionId, storyDetailStoryId: storyId, entityTab: { entityId: solutionId, tab: "stories" } }),
  closeStoryDetail: () => set({ storyDetailOpen: false, storyDetailSolutionId: null, storyDetailStoryId: null }),
  navigateStoryDetail: (storyId) => set({ storyDetailStoryId: storyId }),
  setStoryDone: (solutionId, storyId, done) => {
    let iterationKind: "ws" | "enh" | "ga" | null = null;
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      const solution = pl?.entities[solutionId];
      const story = solution?.stories?.find((s) => s.id === storyId);
      if (!story) return;
      story.done = done;
      story.doneAt = done ? new Date().toISOString() : undefined;
      iterationKind = story.iteration.kind;
    });
    if (iterationKind) {
      analyticsEmitter.emit("story_marked_done", {
        solution_id: solutionId,
        story_id: storyId,
        done,
        iteration_kind: iterationKind,
      });
    }
  },

  addStoryToCell: (solutionId, cell, title) => {
    const trimmed = title.trim();
    if (!trimmed) return null;

    let newId: string | null = null;
    let emitKind: 'ws' | 'enh' | 'ga' | null = null;

    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      const solution = pl?.entities[solutionId];
      if (!solution || solution.level !== 'solution') return;
      if (!solution.stories) solution.stories = [];

      let max = 0;
      for (const s of solution.stories) {
        const m = /^story-(\d+)$/.exec(s.id);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > max) max = n;
        }
      }
      const id = `story-${max + 1}`;

      solution.stories.push({
        id,
        title: trimmed,
        persona: cell.persona,
        activity: cell.activity,
        task: cell.task,
        iteration: cell.iteration,
        taskType: cell.taskType,
      });

      newId = id;
      emitKind = cell.iteration.kind;
    });

    if (newId && emitKind) {
      analyticsEmitter.emit('story_added_manually', {
        solution_id: solutionId,
        iteration_kind: emitKind,
      });
    }

    return newId;
  },

  editStoryMap: (solutionId, edit) => {
    try {
      set((draft) => {
        const solution = draft.productLines[draft.currentProductLineId]?.entities[solutionId];
        if (solution?.level === "solution") edit(solution);
      });
      return null;
    } catch (err) {
      if (err instanceof StoryMapError) return err.message;
      throw err;
    }
  },

  hydrate: async () => {
    const maxRetries = 3;
    const retryDelay = 1000;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const epoch = serverEpoch;
        const seen = lastSavedAt;
        const res = await fetch("/api/store");
        const json = await res.json();
        // A linked product line arrived, or a save finished, while this reply was on its way.
        if (epoch !== serverEpoch || seen !== lastSavedAt) return get().hydrate();
        if (json.exists && json.data) {
          const data = json.data as Record<string, ProductLine>;
          const sharing = (json.sharing ?? {}) as SharingMap;
          const state = get();
          const savedPlId = typeof window !== "undefined" ? localStorage.getItem("pa-current-pl") : null;
          const fallbackId = savedPlId && data[savedPlId] ? savedPlId : Object.keys(data)[0] || DEFAULT_PRODUCT_LINE_ID;
          // A reload keeps the product line on screen.
          const currentProductLineId = state.isHydrated && data[state.currentProductLineId] ? state.currentProductLineId : fallbackId;
          if (json.mtime) lastSavedAt = json.mtime;
          const received = state.isHydrated ? JSON.stringify(data) : null;
          const clashLists: Record<string, ClashBoxState> = {};
          const newerNotes = { ...state.newerNotes };
          for (const [id, pl] of Object.entries(data)) {
            normalizeProductLine(pl);
            syncedLines.add(pl);
            const current = state.productLines[id];
            const pulledElsewhere = sharing[id] && state.sharing[id] && sharing[id].revision !== state.sharing[id].revision;
            if (pulledElsewhere && current && !syncedLines.has(current)) warnEditLost(current.name);
            const box = sharing[id] && !pulledElsewhere ? state.clashLists[id] ?? readClashBox(id) : undefined;
            // Another browser can have finished that pull
            const isOld = box?.revision !== undefined && box.revision !== sharing[id].revision;
            if (box && !isOld) clashLists[id] = box;
            else if (isOld || pulledElsewhere) writeClashBox(id, undefined);
            if (pulledElsewhere) delete newerNotes[id];
          }
          const shown = data[currentProductLineId];
          // A first load is always saved, and so is one the upgrade changed
          cameFromServer = received !== null && received === JSON.stringify(data);
          // An edit made here while the reply was on its way stays
          const isEdited = state.isHydrated && [...Object.keys(fileLines), ...Object.keys(state.productLines)]
            .some((id) => fileLines[id] !== state.productLines[id]);
          let productLines = data;
          let renumbered: RenumberedStory[] = [];
          if (isEdited) {
            const skip = changedLinks(sharing);
            const caughtUp = catchUp(fileLines, state.productLines, data, skip);
            productLines = caughtUp.productLines;
            for (const id of skip) {
              if (data[id]) productLines[id] = data[id];
              else delete productLines[id];
            }
            renumbered = caughtUp.renumbered;
            cameFromServer = false;
            warnKept(caughtUp.kept);
          }
          fileLines = { ...data };
          fileEpoch++;
          set({
            ...(state.isHydrated && shown ? missingSelection(state, productLines[currentProductLineId] ?? shown) : {}),
            productLines,
            sharing,
            clashLists,
            newerNotes,
            currentProductLineId,
            isHydrated: true,
          });
          followRenumbered(renumbered);
          for (const id of Object.keys(clashLists)) void recountClashes(id);
          return;
        }
        if (json.damaged) set({ isDataFileDamaged: true });
        break;
      } catch {
        if (attempt < maxRetries) {
          console.warn(`[ProductAgent] Hydration fetch failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying...`);
          await new Promise(r => setTimeout(r, retryDelay));
          continue;
        }
        console.warn("[ProductAgent] Hydration failed after all retries");
      }
    }
    set({ isHydrated: true });
  },

  resetData: async () => {
    try { await fetch("/api/store", { method: "DELETE" }); } catch {}
    try {
      const res = await fetch("/api/store");
      const json = await res.json();
      if (json.exists && json.data) {
        set({ productLines: json.data, sharing: json.sharing ?? {}, currentProductLineId: DEFAULT_PRODUCT_LINE_ID, currentEntityId: null });
        return;
      }
    } catch {}
    set({ productLines: {}, sharing: {}, currentProductLineId: DEFAULT_PRODUCT_LINE_ID, currentEntityId: null });
  },

  switchProductLine: (id) => {
    if (typeof window !== "undefined") localStorage.setItem("pa-current-pl", id);
    saveOpenDrafts();
    set({ currentProductLineId: id, currentEntityId: null, personaPanelOpen: false, personaPanelId: null, viewMode: "discovery", sidebarOpen: true, storyDetailOpen: false, storyDetailSolutionId: null, storyDetailStoryId: null, focusedMetricId: null, treeFocusMetricId: null, expandedMetricIds: {} });
  },
  navigateTo: (id) => set({ currentEntityId: id, storyDetailOpen: false, storyDetailSolutionId: null, storyDetailStoryId: null, settingsOpen: false }),
  navigateUp: () =>
    set((draft) => {
      if (!draft.currentEntityId) return;
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) { draft.currentEntityId = null; return; }
      const entity = pl.entities[draft.currentEntityId];
      draft.currentEntityId = entity ? (entity.parentId || null) : null;
    }),
  navigateToChild: (childId) => set({ currentEntityId: childId, storyDetailOpen: false, storyDetailSolutionId: null, storyDetailStoryId: null }),

  navigateFromMetricTree: (entityId) => set((draft) => {
    draft.viewMode = "discovery";
    draft.currentEntityId = entityId;
    draft.sidebarOpen = true;
  }),

  reparentEntity: (entityId, newParentId) => set((draft) => {
    const pl = draft.productLines[draft.currentProductLineId];
    if (!pl) return;
    const entity = pl.entities[entityId];
    const newParent = pl.entities[newParentId];
    if (!entity || !newParent) return;
    if (entity.parentId === newParentId) return;
    // Cycle prevention: can't reparent to self or a descendant
    const descendants = getDescendantIds(pl.entities, entityId);
    if (entityId === newParentId || descendants.includes(newParentId)) return;
    // Remove from old parent
    const oldParentId = entity.parentId;
    if (oldParentId && pl.entities[oldParentId]) {
      pl.entities[oldParentId].children = pl.entities[oldParentId].children.filter((id) => id !== entityId);
    } else {
      pl.tree.rootChildren = pl.tree.rootChildren.filter((id) => id !== entityId);
    }
    // Add to new parent
    newParent.children.push(entityId);
    entity.parentId = newParentId;

    // Keep the metric tree locked to the discovery tree: an outcome that moves
    // takes its metric with it, landing under the new parent's metric.
    if (entity.metricId) {
      const metric = pl.metrics?.find((m) => m.id === entity.metricId);
      if (metric && canParentMetric(pl, entity.metricId, newParent.metricId)) {
        metric.parentMetricId = newParent.metricId;
      }
    }
  }),

  reparentMetric: (metricId, newParentMetricId) => set((draft) => {
    const pl = draft.productLines[draft.currentProductLineId];
    if (!pl) return;
    const metric = getMetric(pl, metricId);
    if (!metric) return;
    if ((metric.parentMetricId ?? undefined) === (newParentMetricId ?? undefined)) return;
    if (!canParentMetric(pl, metricId, newParentMetricId)) return;
    metric.parentMetricId = newParentMetricId;
    syncOutcomeParentage(pl, metricId);
  }),

  addProductLine: (pl, sharing) => {
    saveOpenDrafts();
    const plWithSettings = { ...pl, settings: pl.settings ?? DEFAULT_PRODUCT_LINE_SETTINGS };
    if (sharing) {
      serverEpoch++;
      cameFromServer = true;
      syncedLines.add(plWithSettings);
      fileLines[plWithSettings.id] = plWithSettings;
    }
    if (typeof window !== "undefined") localStorage.setItem("pa-current-pl", plWithSettings.id);
    set((draft) => {
      draft.productLines[plWithSettings.id] = plWithSettings;
      if (sharing) draft.sharing[plWithSettings.id] = sharing;
      draft.currentProductLineId = plWithSettings.id;
      draft.currentEntityId = null;
      // Its overview says how to start. An AI action that needs a setting asks for it later.
      draft.viewMode = "discovery";
    });
    analyticsEmitter.emit("Product Line Created", {
      status: plWithSettings.status,
      has_personas: (plWithSettings.personas ?? []).length > 0,
      persona_count: (plWithSettings.personas ?? []).length,
    });
    if (sharing) tabChannel?.postMessage("linked-changed");
  },

  updateProductLine: (id, updates) =>
    set((draft) => {
      const pl = draft.productLines[id];
      if (!pl) return;
      Object.assign(pl, updates);
    }),

  updateProductLineSettings: (id, patch) =>
    set((draft) => {
      const pl = draft.productLines[id];
      if (!pl) return;
      if (!pl.settings) pl.settings = { ...DEFAULT_PRODUCT_LINE_SETTINGS };
      const patchCopy = { ...patch };
      if ("codebasePath" in patchCopy && typeof patchCopy.codebasePath === "string") {
        const trimmed = patchCopy.codebasePath.trim();
        patchCopy.codebasePath = trimmed || null;
      }
      if (patchCopy.designSystem?.mode === "skill" && typeof (patchCopy.designSystem as { mode: string; skillName?: string }).skillName === "string") {
        const ds = patchCopy.designSystem as { mode: "skill"; skillName: string | null };
        const trimmed = (ds.skillName as string).trim();
        ds.skillName = trimmed || null;
      }
      if (patchCopy.analyticsPlatform?.mode === "manual" && typeof (patchCopy.analyticsPlatform as { mode: string; otherName?: string | null }).otherName === "string") {
        const ap = patchCopy.analyticsPlatform as { mode: "manual"; platform: string | null; otherName: string | null };
        const trimmed = (ap.otherName as string).trim();
        ap.otherName = trimmed || null;
      }
      Object.assign(pl.settings, patchCopy);
    }),

  updateTree: (plId, updates) =>
    set((draft) => {
      const pl = draft.productLines[plId];
      if (!pl) return;
      Object.assign(pl.tree, updates);
    }),

  deleteProductLine: (id) =>
    set((draft) => {
      const remaining = Object.keys(draft.productLines).filter((k) => k !== id);
      if (remaining.length === 0) return;
      delete draft.productLines[id];
      if (draft.currentProductLineId === id) {
        draft.currentProductLineId = remaining[0];
        draft.currentEntityId = null;
      }
    }),

  addRootEntity: (entity) => {
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      pl.tree.rootChildren.push(entity.id);
      pl.entities[entity.id] = entity;
      seedOutcomeMetric(pl, pl.entities[entity.id], undefined);
    });
    analyticsEmitter.emit("Entity Created", {
      entity_type: entity.level,
      status: entity.status,
      has_children: entity.children.length > 0,
      child_count: entity.children.length,
    });
  },

  updateEntity: (id, updates) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[id]) return;
      Object.assign(pl.entities[id], updates);
    }),

  addChildEntity: (parentId, entity) => {
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[parentId]) return;
      pl.entities[parentId].children.push(entity.id);
      pl.entities[entity.id] = entity;
      seedOutcomeMetric(pl, pl.entities[entity.id], pl.entities[parentId].metricId);
    });
    const payload: AnalyticsEventMap["Entity Created"] = {
      entity_type: entity.level,
      status: entity.status,
      has_children: entity.children.length > 0,
      child_count: entity.children.length,
      ...(entity.level === "solution" && {
        assumption_count: 0,
        tests_total_count: 0,
        tests_done_count: 0,
      }),
    };
    analyticsEmitter.emit("Entity Created", payload);
  },

  deleteEntity: (id) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[id]) return;
      const entity = pl.entities[id];

      // Collect all descendant IDs before deleting
      const toDelete: string[] = [];
      const collectIds = (eid: string) => {
        toDelete.push(eid);
        const e = pl.entities[eid];
        if (e) e.children.forEach(collectIds);
      };
      collectIds(id);
      const metricIds = toDelete.flatMap((did) => pl.entities[did]?.metricId ?? []);
      toDelete.forEach((did) => delete pl.entities[did]);
      // Metrics outlive their outcomes. Clear the target the outcome set, keep
      // the name, the history and the children.
      metricIds.forEach((metricId) => releaseMetricTarget(pl, metricId));

      // Remove from parent's children
      if (entity.parentId && pl.entities[entity.parentId]) {
        pl.entities[entity.parentId].children = pl.entities[entity.parentId].children.filter((cid) => cid !== id);
      }

      // Remove from tree rootChildren if applicable
      pl.tree.rootChildren = pl.tree.rootChildren.filter((rid) => rid !== id);

      if (draft.currentEntityId === id) {
        draft.currentEntityId = entity.parentId || null;
      }
    }),

  dropEntityCascade: (id) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[id]) return;
      const today = todayIso();
      const cascade = (eid: string) => {
        const e = pl.entities[eid];
        if (!e) return;
        if (e.status !== "dropped") {
          e.status = "dropped";
          if (!e.statusHistory) e.statusHistory = [];
          e.statusHistory.push({ status: "dropped", date: today });
        }
        e.children.forEach(cascade);
      };
      cascade(id);
    }),

  setEntityStatus: (id, status) => {
    const prev = get();
    const pl = prev.productLines[prev.currentProductLineId];
    const entity = pl?.entities[id];
    if (!entity || entity.status === status) return;
    const working = reopenBlockedBy(pl, entity, status);
    if (working) {
      showToast({ message: `"${working.title}" is already being worked on for this metric. Finish or drop it first.` });
      return;
    }

    set((draft) => {
      const draftPl = draft.productLines[draft.currentProductLineId];
      if (!draftPl?.entities[id]) return;
      draftPl.entities[id].status = status;
      if (!draftPl.entities[id].statusHistory) draftPl.entities[id].statusHistory = [];
      draftPl.entities[id].statusHistory!.push({
        status,
        date: todayIso(),
      });
    });

    const payload: AnalyticsEventMap["Status Change"] = {
      entity_type: entity.level,
      from_status: entity.status,
      to_status: status,
      has_children: entity.children.length > 0,
      child_count: entity.children.length,
      ...(entity.level === "solution" && (() => {
        const children = entity.children
          .map((cid) => pl.entities[cid])
          .filter((e): e is Entity => e !== undefined);
        const tests = children.filter((c) => c.level === "test");
        return {
          assumption_count: children.filter((c) => c.level === "assumption").length,
          tests_total_count: tests.length,
          tests_done_count: tests.filter((t) => t.status === "done").length,
        };
      })()),
    };
    analyticsEmitter.emit("Status Change", payload);
  },

  addBlock: (entityId, block) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      pl.entities[entityId].blocks.push(block);
    }),

  updateBlock: (entityId, blockId, updates) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      const block = pl.entities[entityId].blocks.find((b) => b.id === blockId);
      if (block) Object.assign(block, updates);
    }),

  removeBlock: (entityId, blockId) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      pl.entities[entityId].blocks = pl.entities[entityId].blocks.filter((b) => b.id !== blockId);
    }),

  // ── Metric CRUD ──────────────────────────────────────────────────────

  addMetric: (input) => {
    const id = `metric-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let created = false;
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      if (input.parentMetricId && !getMetric(pl, input.parentMetricId)) return;
      pl.metrics ??= [];
      pl.metrics.push(createMetric(id, input));
      created = true;
    });
    if (!created) return null;
    analyticsEmitter.emit("Metric Created", {
      metric_type: input.metricType,
      is_root: !input.parentMetricId,
      frequency: input.frequency ?? "weekly",
    });
    return id;
  },

  updateMetric: (metricId, updates) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      const metric = getMetric(pl, metricId);
      if (!metric) return;
      const { frequency, ...rest } = updates;
      Object.assign(metric, rest);
      if (frequency) changeFrequency(metric, frequency);
    }),

  removeMetric: (metricId) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl?.metrics) return;
      const metric = getMetric(pl, metricId);
      if (!metric) return;
      // Children rise to take the removed metric's place rather than vanishing.
      for (const child of getChildMetrics(pl, metricId)) {
        child.parentMetricId = metric.parentMetricId;
      }
      // Every outcome on the metric has to let go, not just the active one — a
      // finished outcome left holding the id points at a metric that is gone.
      for (const outcome of outcomesForMetric(pl, metricId)) outcome.metricId = undefined;
      pl.metrics = pl.metrics.filter((m) => m.id !== metricId);
      if (metric.parentMetricId) syncOutcomeParentage(pl, metric.parentMetricId);
      else for (const root of pl.metrics.filter((m) => !m.parentMetricId)) syncOutcomeParentage(pl, root.id);
    }),

  recordMetricValue: (metricId, date, value) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      const metric = getMetric(pl, metricId);
      if (!metric) return;
      upsertDataPoint(metric, date, value);
    }),

  reorderMetrics: (parentMetricId, metricIds) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl?.metrics) return;
      const order = new Map(metricIds.map((id, i) => [id, i]));
      const siblings = pl.metrics.filter((m) => (m.parentMetricId ?? undefined) === (parentMetricId ?? undefined));
      const others = pl.metrics.filter((m) => (m.parentMetricId ?? undefined) !== (parentMetricId ?? undefined));
      siblings.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
      pl.metrics = [...others, ...siblings];
    }),

  // ── Outcome <-> metric linking ───────────────────────────────────────

  attachOutcome: (metricId, entityId) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      const entity = pl.entities[entityId];
      const metric = getMetric(pl, metricId);
      if (!entity || !metric) return;
      if (entity.level !== "business_outcome" && entity.level !== "product_outcome") return;
      // One *active* outcome per metric. A finished one leaves the metric free.
      if (activeOutcomeForMetric(pl, metricId) || attachBlockedBecause(pl, metricId, entity)) return;
      entity.metricId = metricId;
      placeOutcome(pl, entity, nearestOutcomeAncestor(pl, metricId)?.id);
      syncOutcomeParentage(pl, metricId);
    }),

  detachOutcome: (entityId) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      const entity = pl.entities[entityId];
      if (!entity?.metricId) return;
      const { metricId } = entity;
      entity.metricId = undefined;
      releaseMetricTarget(pl, metricId);
    }),

  createOutcomeForMetric: (metricId, title) => {
    const id = `entity-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let level: EntityLevel | null = null;
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      const metric = getMetric(pl, metricId);
      if (!metric || activeOutcomeForMetric(pl, metricId)) return;

      const outcomeLevel = levelForMetric(pl, metricId);
      const parent = nearestOutcomeAncestor(pl, metricId);
      const entity: Entity = {
        id,
        level: outcomeLevel,
        title: title.trim() || metric.name,
        icon: outcomeLevel === "business_outcome" ? "Target" : "TrendingUp",
        description: "",
        status: "draft",
        statusHistory: [{ status: "draft", date: todayIso() }],
        children: [],
        blocks: createBlockTemplate(outcomeLevel, id),
        metricId,
      };
      pl.entities[id] = entity;
      placeOutcome(pl, entity, parent?.id);
      syncOutcomeParentage(pl, metricId);
      level = outcomeLevel;
    });
    if (!level) return null;
    analyticsEmitter.emit("Entity Created", {
      entity_type: level,
      status: "draft",
      has_children: false,
      child_count: 0,
    });
    return id;
  },

  addProductLineBlock: (plId, block) =>
    set((draft) => {
      const pl = draft.productLines[plId];
      if (!pl) return;
      if (!pl.blocks) pl.blocks = [];
      pl.blocks.push(block);
    }),

  updateProductLineBlock: (plId, blockId, updates) =>
    set((draft) => {
      const pl = draft.productLines[plId];
      if (!pl?.blocks) return;
      const block = pl.blocks.find((b) => b.id === blockId);
      if (block) Object.assign(block, updates);
    }),

  removeProductLineBlock: (plId, blockId) =>
    set((draft) => {
      const pl = draft.productLines[plId];
      if (!pl?.blocks) return;
      pl.blocks = pl.blocks.filter((b) => b.id !== blockId);
    }),

  addPersona: (persona) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      if (!pl.personas) pl.personas = [];
      pl.personas.push(persona);
    }),

  updatePersona: (id, updates) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      const persona = (pl.personas ?? []).find((p) => p.id === id);
      if (!persona) return;
      const before = persona.name;
      Object.assign(persona, updates);
      renameInStories(pl, before, persona.name);
    }),

  deletePersona: (id) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl) return;
      for (const entity of Object.values(pl.entities)) {
        if (entity.personaId === id) entity.personaId = undefined;
        if (entity.secondaryPersonaIds?.includes(id)) {
          entity.secondaryPersonaIds = entity.secondaryPersonaIds.filter((pid) => pid !== id);
        }
      }
      pl.personas = (pl.personas ?? []).filter((p) => p.id !== id);
    }),

  assignPersona: (entityId, personaId) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      const entity = pl.entities[entityId];
      entity.personaId = personaId;
      if (personaId === undefined) entity.secondaryPersonaIds = [];
      else if (entity.secondaryPersonaIds?.includes(personaId)) {
        entity.secondaryPersonaIds = entity.secondaryPersonaIds.filter((id) => id !== personaId);
      }
    }),

  assignSecondaryPersonas: (entityId, personaIds) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      pl.entities[entityId].secondaryPersonaIds = personaIds;
    }),

  assignAssumptionType: (entityId, assumptionType) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      pl.entities[entityId].assumptionType = assumptionType;
    }),

  assignTestType: (entityId, testType) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      pl.entities[entityId].testType = testType;
    }),

  updateIceScore: (entityId, iceScore) =>
    set((draft) => {
      const pl = draft.productLines[draft.currentProductLineId];
      if (!pl || !pl.entities[entityId]) return;
      pl.entities[entityId].iceScore = iceScore;
    }),

  startPolling: () => {
    if (pollingInterval) return;
    if (typeof BroadcastChannel !== "undefined") {
      tabChannel = new BroadcastChannel("pa-sharing");
      tabChannel.onmessage = () => { void reloadLinked(); };
    }
    pollingInterval = setInterval(async () => {
      if (!useAppStore.getState().isHydrated) return;
      if (saveTimer !== null || savesInFlight > 0) return; // our own save in-flight, skip
      if (Object.values(useAppStore.getState().repoBusy).includes("pull")) return; // the pull brings its own version in
      if (failedSave) {
        await flushSave();
        return;
      }
      try {
        const res = await fetch("/api/store/mtime");
        const { mtime } = await res.json();
        if (mtime > lastSavedAt) {
          // External write detected — skill wrote to store.json
          await useAppStore.getState().hydrate();
        }
      } catch { /* ignore network errors */ }
    }, 3000);
  },

  stopPolling: () => {
    if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }
    tabChannel?.close();
    tabChannel = null;
  },
}))));

// Closing or reloading the page doesn't wait for the save that is about to go out, so it goes out right then.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    // Only a save that didn't work makes the browser ask before leaving
    if (failedSave) e.preventDefault();
    if (pendingSave) void flushSave();
  });
}

// Auto-save whenever productLines changes (after hydration)
useAppStore.subscribe(
  (state) => state.productLines,
  (productLines) => {
    const alreadySaved = cameFromServer && !pendingSave && !failedSave;
    cameFromServer = false;
    if (useAppStore.getState().isHydrated && !alreadySaved) {
      debouncedSave(productLines);
    }
  }
);
