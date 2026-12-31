import { NextResponse } from "next/server";
import { EntityMoveError, moveEntity, withStoreMutex } from "@/app/lib/storeAccess";

/** Moves an entity, with everything under it, to another parent. `parentId` null means the top. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
    }
    const { parentId } = body as { parentId: unknown };
    if (parentId !== null && (typeof parentId !== "string" || !parentId)) {
      return NextResponse.json({ ok: false, error: "parentId must be an entity id, or null to move to the top" }, { status: 400 });
    }

    const moved = await withStoreMutex(async (store) => ({ store, result: moveEntity(store, id, parentId) }));
    return NextResponse.json({ ok: true, data: moved });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = err instanceof EntityMoveError ? 400 : /not found/.test(msg) ? 404 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
