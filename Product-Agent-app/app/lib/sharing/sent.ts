/** What the last push sent, for going back when it's declined and for the summary. */
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { ProductLine } from "@/app/lib/schemas";
import { combine } from "./combine";
import type { RenumberedStory } from "./combine-stories";
import { withNewStoryNumbers } from "./late-edits";
import { localHash, parseSharedFile, serializeSharedFile } from "./shared-file";

const FOLDER = path.join(process.cwd(), "data", "sharing");
const sentFile = (id: string) => path.join(FOLDER, "sent", `${id}.json`);

async function writeWhole(file: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, content, "utf-8");
  await fs.rename(tmp, file);
}

/**
 * Keeps what the last push sent. `blob` is what that push put in the repo. After
 * a pull the content also has what the pull brought, and `blob` stays the same.
 */
export async function writeSent(blob: string, content: ProductLine): Promise<void> {
  await writeWhole(sentFile(content.id), JSON.stringify({ blob, content: serializeSharedFile(content) }));
}

/** Null when the file is about another push, or can't be read. */
export async function readSentFile(id: string, blob: string): Promise<ProductLine | null> {
  try {
    const saved = JSON.parse(await fs.readFile(sentFile(id), "utf-8")) as { blob: string; content: string };
    return saved.blob === blob ? parseSharedFile(saved.content, id) : null;
  } catch {
    return null;
  }
}

/** Writes both versions in the same format, so a coding agent can compare them. Returns their full paths. */
export async function writeCompared(approved: ProductLine | null, pushed: ProductLine): Promise<{ approvedFile?: string; pushedFile: string }> {
  const fileOf = (which: string) => path.join(FOLDER, "compare", `${pushed.id}-${which}.json`);
  const pushedFile = fileOf("pushed");
  await writeWhole(pushedFile, serializeSharedFile(pushed));
  if (!approved) return { pushedFile };
  const approvedFile = fileOf("approved");
  await writeWhole(approvedFile, serializeSharedFile(approved));
  return { approvedFile, pushedFile };
}

/**
 * What was sent, as if the pull had brought the approved version into it too. Going back compares that with
 * the tree, so what the pull brought doesn't count as the person's own later edit. Null when they don't fit.
 */
export function carryForward(start: ProductLine, sent: ProductLine, incoming: ProductLine): ProductLine | null {
  const first = combine(start, sent, incoming);
  if (first.ok) return first.productLine;
  const listed = new Map(first.clashes.map((clash) => [clash.key, { mineHash: clash.mine === undefined ? undefined : "sent" }]));
  const kept = combine(start, sent, incoming, { listed, theirs: incoming });
  return kept.ok ? kept.productLine : null;
}

/**
 * Whether the approved version has everything that was sent. Not when the two clash: something that was deleted
 * in the push and changed by someone else is still there, and then combining them gives the approved version too.
 */
export function hasAllThatWasSent(start: ProductLine, sent: ProductLine, incoming: ProductLine): boolean {
  const combined = combine(start, sent, incoming);
  return combined.ok && localHash(combined.productLine) === localHash(incoming);
}

/** Gives the stories in what was sent the numbers that a pull has just given them in the tree. */
export function withPulledNumbers(sent: ProductLine, pulled: ProductLine, renumbered: RenumberedStory[]): ProductLine {
  return withNewStoryNumbers({ start: sent, current: sent }, pulled, renumbered).start;
}
