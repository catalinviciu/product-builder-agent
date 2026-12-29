import type { CheckReply, ClashList, FindReply, LinkedProductLine, NewerReply, PullReply, PushReply, RecountReply, SharingApiReply, SharingInfo } from "./types";
import type { ProductLine } from "@/app/lib/schemas";

const UNREACHABLE = "Couldn't reach the app. Check that it is still running and try again.";

async function post<T>(route: string, body: unknown, signal?: AbortSignal): Promise<SharingApiReply<T>> {
  try {
    const res = await fetch(`/api/sharing/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    return (await res.json()) as SharingApiReply<T>;
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
}

export const checkRepo = (repoUrl: string, signal?: AbortSignal) =>
  post<CheckReply>("check", { repoUrl }, signal);

export const createInRepo = (repoUrl: string, productLine: ProductLine) =>
  post<LinkedProductLine>("create", { repoUrl, productLine });

/** Links a product line that is already in the app. */
export const shareInRepo = (repoUrl: string, productLineId: string) =>
  post<{ sharing: SharingInfo }>("share", { repoUrl, productLineId });

export const findInRepo = (repoUrl: string, signal?: AbortSignal) =>
  post<FindReply>("find", { repoUrl }, signal);

export const openFromRepo = (repoUrl: string, productLineId: string) =>
  post<LinkedProductLine>("open", { repoUrl, productLineId });

export const pushToRepo = (productLineId: string, startRepo: boolean) =>
  post<PushReply>("push", { productLineId, startRepo });

/** Looks for a newer approved version, and if the last push was merged. Never changes the product line. */
export const checkNewerInRepo = (productLineId: string, hasClashes: boolean) =>
  post<NewerReply>("newer", { productLineId, hasClashes });

/** `seq` says which push the box, or the link for creating the request, is about. */
export const changePushedBox = (productLineId: string, seq: number, change: "copied" | "closed") =>
  post<{ sharing: SharingInfo }>("pushed-box", { productLineId, seq, change });

/** What the server needs of a list of clashes. */
const shownPart = ({ blob, listed, sentBlob, revision }: ClashList) => ({ blob, listed, sentBlob, revision });

/** Which of the listed clashes are settled by now. Changes nothing. */
export const recountInRepo = (productLineId: string, list: ClashList) =>
  post<RecountReply>("recount", { productLineId, shown: shownPart(list) });

/** Finishes a pull, or going back, with the clashes it listed. */
export const finishPullFromRepo = (productLineId: string, list: ClashList, confirmed: boolean) =>
  post<PullReply>("finish-pull", { productLineId, shown: shownPart(list), confirmed });

/** `list` is what an earlier pull listed, if it wasn't finished. */
export const pullFromRepo = (productLineId: string, list?: ClashList) =>
  post<PullReply>("pull", { productLineId, shown: list && shownPart(list) });

/** Takes what the last push sent out of the tree. `list` is what going back listed before, if it wasn't finished. */
export const goBackInRepo = (productLineId: string, list?: ClashList) =>
  post<PullReply>("go-back", { productLineId, shown: list && shownPart(list) });
