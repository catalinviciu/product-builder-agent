import type { ProductLine, ProductLineStatus } from "@/app/lib/schemas";
import type { Clash, ListedClash, Returned } from "./clashes";
import type { RenumberedStory } from "./combine-stories";

/** Which service hosts the repo. "other" when neither the link nor Git's reply tells. */
export type RepoHost = "gitlab" | "github" | "other";

/** Who can read a repo: anyone, only people who sign in, or no clear answer. */
export type RepoAccess = "public" | "private" | "unknown";

export interface CheckReply {
  access: RepoAccess;
  /** Short name for the screen, such as "acme/product-context". */
  repoName: string;
}

/** What the page knows about a linked product line. Product lines without a repo link have none. */
export interface SharingInfo {
  /** The link as the person gave it. */
  repoUrl: string;
  /** Short name for the screen, such as "acme/product-context". */
  repoName: string;
  /** Web address of the repo, also for SSH links. */
  webUrl: string;
  host: RepoHost;
  /**
   * Goes up each time a pull replaces the product line. A page sends back the
   * number it holds when it saves, so a page with an old copy is recognised.
   */
  revision: number;
  /** Page for creating the request of the last push. Gone once it was opened or closed, or that version was approved. The next push has it again. */
  requestUrl?: string;
  /** Number of the push that `requestUrl` is for, so a click in an old tab doesn't close that of a newer push. */
  requestSeq?: number;
  /** The box about the last push. Gone together with `requestUrl`. */
  pushed?: PushedBox;
  /** The last push can still be taken out of the tree, for when its request was declined. */
  canGoBack?: true;
  /** It was in the app before it was linked, and nothing was pulled since. A tab that doesn't know the link yet holds no old copy. */
  isUnpulled?: true;
}

/** What the last push sent, for the box under Push and for the prompt that sums it up. */
export interface PushedBox {
  /** Number of the push, so a click in an old tab doesn't change the box of a newer push. */
  seq: number;
  /** Items that differ from the approved version the person started from. Missing when that isn't known. */
  changes?: number;
  /** The repo has no approved version yet, so all of it is new. */
  isNew?: true;
  /** Full path of the approved version the person started from. Missing when there is none, or it couldn't be read. */
  approvedFile?: string;
  /** Full path of the version that was pushed. */
  pushedFile: string;
  /** It went to the branch of the push before, where a request can already be open. */
  isSameBranch?: true;
  promptCopied?: true;
}

export type SharingMap = Record<string, SharingInfo>;

/** Header on POST /api/store: JSON of { [productLineId]: revision } for the linked product lines the page knows. */
export const REVISIONS_HEADER = "x-pa-revisions";

/** Header of POST /api/store with the time of the file as the page last saw it. */
export const SEEN_HEADER = "x-pa-seen";

/** Reply of POST /api/store. `stale` lists linked product lines the server kept because the page's copy was old. */
export interface SaveReply {
  ok: boolean;
  stale?: string[];
  /** The file changed after the page last saw it, so nothing was saved. */
  changed?: true;
  /** When the file was written, so the page can tell its own save from a later change. */
  mtime?: number;
  error?: string;
}

export interface SharedProductLineSummary {
  id: string;
  name: string;
  description: string;
  status: ProductLineStatus;
  /** True when this product line is already in the app. */
  alreadyHere: boolean;
}

export interface FindReply {
  productLines: SharedProductLineSummary[];
  /** File names in the repo that can't be read. */
  damagedFiles: string[];
}

export interface LinkedProductLine {
  productLine: ProductLine;
  sharing: SharingInfo;
}

export type PushReply =
  /** `earlier`: someone else changed the branch of the push before, so this one has a new branch. `url` is the old request page. */
  | { outcome: "pushed"; earlier?: { url?: string }; sharing: SharingInfo }
  /** The product line is as approved again, and the branch of the waiting request has that now. */
  | { outcome: "taken-back"; sharing: SharingInfo }
  /** The repo was empty, so this version went straight to its default branch. */
  | { outcome: "started"; branch: string; sharing: SharingInfo }
  /** The repo is empty and nothing was sent. Starting it has to be confirmed first. */
  | { outcome: "confirm-start"; branch: string; sharing: SharingInfo }
  | { outcome: "nothing-to-send"; sharing: SharingInfo }
  | { outcome: "pull-first"; sharing: SharingInfo };

/** The clashes of a pull, and what the page sends back to finish it. */
export interface ClashList {
  /** `isSettled`: listed before, and the person changed their text since. `copyPath`: the saved copy with their original text. */
  clashes: (Clash & {
    isSettled?: true;
    copyPath: string;
    /** Settled in a way that leaves no clash, such as taking their text. */
    isGone?: true;
  })[];
  /** Blob id of the approved version they are with. */
  blob: string;
  /** Every clash of this pull so far, also those that are gone by now. */
  listed: ListedClash[];
  /** Only for going back after a decline: blob id of the push that is taken out. */
  sentBlob?: string;
  /** The product line's revision when it was listed. After another pull, the list is an old one. Older lists don't have it. */
  revision?: number;
}

/** How the listed clashes are now. One that is missing is no clash anymore. */
export interface RecountReply {
  clashes: { key: string; mine?: unknown; isSettled: boolean }[];
}

/** Of Pull, of going back to the approved version, and of finishing either one with clashes. */
export type PullReply =
  | ({
      outcome: "pulled";
      /** The person's own unsent changes are still in it. */
      keptChanges: boolean;
      copyPath?: string;
      /** The person's new stories that got another number, because the approved version uses theirs. */
      renumbered: RenumberedStory[];
      /** What one person deleted and is still there, because the other changed it or needs it. */
      returned: Returned[];
    } & LinkedProductLine)
  /** Two people changed the same thing. Nothing was changed, only a copy was saved. */
  | ({ outcome: "clashes"; sharing: SharingInfo } & ClashList)
  /** So many clashes would keep the person's version. Nothing was changed. That has to be confirmed first. */
  | { outcome: "confirm-finish"; unsettled: number; sharing: SharingInfo }
  | { outcome: "up-to-date"; hasOwnChanges: boolean; sharing: SharingInfo }
  | { outcome: "not-approved-yet"; emptyRepo: boolean; sharing: SharingInfo }
  | { outcome: "removed"; sharing: SharingInfo }
  /** Only for going back: the push was approved after all. Nothing was changed. */
  | { outcome: "approved"; hasNewer: boolean; sharing: SharingInfo }
  /** Someone else's version of a product line that both had before is approved there. Nothing was changed, and it isn't linked anymore. */
  | {
      outcome: "unlinked";
      repoName: string;
      /** It can also be the person's own push, because an approver removed the line that tells. */
      isUnsure?: true;
    };

/** Of the check when a linked product line is opened. */
export interface NewerReply {
  /** `needs-update`: this app is too old for the approved version. */
  outcome: "newer" | "nothing-newer" | "needs-update" | "sign-in";
  /** Without the link for the last push when its request was merged. Missing when the repo couldn't be read. */
  sharing?: SharingInfo;
  /** This check found out that the request was merged. */
  isMerged?: true;
}

/** Every /api/sharing/* route answers with this shape. */
export type SharingApiReply<T> = { ok: true; data: T } | { ok: false; error: string };
