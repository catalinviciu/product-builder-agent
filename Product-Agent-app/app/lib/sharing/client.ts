import type { FindReply, LinkedProductLine, PullReply, PushReply, SharingApiReply } from "./types";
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
  post<Record<string, never>>("check", { repoUrl }, signal);

export const createInRepo = (repoUrl: string, productLine: ProductLine) =>
  post<LinkedProductLine>("create", { repoUrl, productLine });

export const findInRepo = (repoUrl: string, signal?: AbortSignal) =>
  post<FindReply>("find", { repoUrl }, signal);

export const openFromRepo = (repoUrl: string, productLineId: string) =>
  post<LinkedProductLine>("open", { repoUrl, productLineId });

export const pushToRepo = (productLineId: string, startRepo: boolean) =>
  post<PushReply>("push", { productLineId, startRepo });

export const pullFromRepo = (productLineId: string, replaceChanges: boolean) =>
  post<PullReply>("pull", { productLineId, replaceChanges });
