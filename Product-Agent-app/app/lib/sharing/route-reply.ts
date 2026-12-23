import { NextResponse } from "next/server";
import { SharingError } from "./errors";
import { refuseOutsiders } from "./guard";
import type { SharingApiReply } from "./types";

/** Shared by the /api/sharing routes: refuses outsiders, reads the JSON body and shapes the reply. */
export async function answerSharing<T>(
  request: Request,
  action: (body: Record<string, unknown>) => Promise<T>
): Promise<NextResponse> {
  const refusal = refuseOutsiders(request);
  if (refusal) return refusal;
  try {
    const body = await request.json().catch(() => null);
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return reply<T>({ ok: false, error: "Invalid payload shape" }, 400);
    }
    return reply<T>({ ok: true, data: await action(body) }, 200);
  } catch (err) {
    if (err instanceof SharingError) return reply<T>({ ok: false, error: err.message }, 400);
    console.error("[sharing]", err);
    return reply<T>({ ok: false, error: String(err) }, 500);
  }
}

function reply<T>(body: SharingApiReply<T>, status: number): NextResponse {
  return NextResponse.json(body, { status });
}
