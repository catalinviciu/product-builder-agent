import type { CheckReply, ClashList, FindReply, LinkedProductLine, NewerReply, PullReply, PushReply, SharingApiReply, SharingInfo } from "./types";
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

/** Looks for a newer approved version. Changes nothing. */
export const checkNewerInRepo = (productLineId: string) =>
  post<NewerReply>("newer", { productLineId });

/** `seq` says which push the box is about. */
export const changePushedBox = (productLineId: string, seq: number, change: "copied" | "closed") =>
  post<{ sharing: SharingInfo }>("pushed-box", { productLineId, seq, change });

/** Finishes a pull, or going back, with the clashes it listed. */
export const finishPullFromRepo = (productLineId: string, { blob, listed, sentBlob }: ClashList, confirmed: boolean) =>
  post<PullReply>("finish-pull", { productLineId, shown: { blob, listed, sentBlob }, confirmed });

/** `list` is what an earlier pull listed, if it wasn't finished. */
export const pullFromRepo = (productLineId: string, list?: ClashList) =>
  post<PullReply>("pull", { productLineId, shown: list && { blob: list.blob, listed: list.listed } });

/** Takes what the last push sent out of the tree. `list` is what going back listed before, if it wasn't finished. */
export const goBackInRepo = (productLineId: string, list?: ClashList) =>
  post<PullReply>("go-back", { productLineId, shown: list && { blob: list.blob, listed: list.listed, sentBlob: list.sentBlob } });
