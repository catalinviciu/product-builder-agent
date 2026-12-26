import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { migrateData, readStore, runExclusive, writeStore, type Store } from "@/app/lib/storeAccess";
import { isUnpulled, readLinks, sharingMap, writeLinks, type Links } from "@/app/lib/sharing/links";
import { REVISIONS_HEADER, SEEN_HEADER, type SaveReply } from "@/app/lib/sharing/types";
import { PRODUCT_LINES } from "@/app/lib/mock-data";

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");
const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB

/** A links file that can't be read must not stop product lines from loading or saving. */
async function readLinksOrNone(): Promise<Links> {
  try {
    return await readLinks();
  } catch (err) {
    console.error("[sharing-links]", err);
    return {};
  }
}

export async function GET() {
  // Data and revisions are read together: old data with a new revision would let a page undo a pull
  return runExclusive(async () => {
    try {
      // The time comes first: a write in between then looks newer than this data, and is fetched again
      const { mtimeMs: mtime } = await fs.stat(STORE_FILE);
      const raw = await fs.readFile(STORE_FILE, "utf-8");
      const data = JSON.parse(raw) as Store;
      const sharing = sharingMap(await readLinksOrNone(), data);
      return NextResponse.json({ exists: true, data: migrateData(data), mtime, sharing });
    } catch (err: unknown) {
      if (err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") {
        return NextResponse.json({ exists: true, data: PRODUCT_LINES, sharing: {} });
      }
      const damaged = err instanceof SyntaxError;
      return NextResponse.json({ exists: false, ...(damaged ? { damaged } : {}) });
    }
  });
}

/** What the page says it knows about linked product lines. */
function readRevisions(request: Request): Record<string, unknown> {
  try {
    const parsed = JSON.parse(request.headers.get(REVISIONS_HEADER) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * A save carries every product line. For linked ones, a page with an old copy
 * must not undo a pull, or remove one it never saw. Changes `body` in place and
 * returns the ids whose old copy was turned down.
 */
function keepLinked(body: Store, disk: Store, links: Links, revisions: Record<string, unknown>): string[] {
  const stale: string[] = [];
  for (const [id, record] of Object.entries(links)) {
    if (!Object.hasOwn(disk, id)) continue;
    const sent = Object.hasOwn(body, id);
    const known = Object.hasOwn(revisions, id);
    if (sent && revisions[id] === record.revision) continue;
    if (sent && !known && isUnpulled(record)) continue; // edited on a page that doesn't know the link yet
    if (!sent && known) continue; // deleted on the page
    if (sent) stale.push(id);
    body[id] = disk[id];
  }
  return stale;
}

/** True when a coding agent or another tab wrote the file after the page last saw it. */
async function hasChangedSince(seen: string | null): Promise<boolean> {
  if (seen === null) return false;
  const stat = await fs.stat(STORE_FILE).catch(() => null);
  return stat !== null && stat.mtimeMs !== Number(seen);
}

/** The full-store save. With no linked product lines it writes exactly what the page sent. */
async function saveFromPage(body: Store, revisions: Record<string, unknown>, seen: string | null): Promise<SaveReply> {
  // Serialized against scoped mutations (entity/settings PATCHes) so they can't race on the file and tear it
  return runExclusive(async () => {
    if (await hasChangedSince(seen)) return { ok: false, changed: true };
    const disk = await readStore();
    const links = await readLinksOrNone();
    const linked = Object.keys(links).length;
    const stale = keepLinked(body, disk, links, revisions);
    await writeStore(body);

    for (const id of Object.keys(links)) {
      if (!Object.hasOwn(body, id)) delete links[id];
    }
    if (Object.keys(links).length !== linked) await writeLinks(links);
    const { mtimeMs: mtime } = await fs.stat(STORE_FILE);
    return { ok: true, mtime, ...(stale.length ? { stale } : {}) };
  });
}

export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }

    const body = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: "Invalid payload shape" }, { status: 400 });
    }

    const serialized = JSON.stringify(body, null, 2);
    if (serialized.length > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }

    const reply = await saveFromPage(body as Store, readRevisions(request), request.headers.get(SEEN_HEADER));
    return NextResponse.json(reply, { status: reply.changed ? 409 : 200 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await fs.unlink(STORE_FILE);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
