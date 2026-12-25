import fs from "fs/promises";
import { randomUUID } from "crypto";

/** What Windows answers while something else has the file open: this app reading it, a virus scanner, a backup. */
const IN_USE = new Set(["EPERM", "EACCES", "EBUSY"]);
const WAITS_MS = [10, 20, 40, 80, 160, 320, 640];

/**
 * Writes a file in one step, so nobody ever reads half of it. A file that is
 * being read can't be replaced on Windows, so it is tried again for about a second.
 */
export async function replaceFile(file: string, content: string): Promise<void> {
  // Unique temp name per write so concurrent writers never tear a shared tmp file.
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, content, "utf-8");
    for (let attempt = 0; ; attempt++) {
      try {
        return await fs.rename(tmp, file);
      } catch (err) {
        if (attempt === WAITS_MS.length || !IN_USE.has((err as NodeJS.ErrnoException).code ?? "")) throw err;
        await new Promise((resolve) => setTimeout(resolve, WAITS_MS[attempt]));
      }
    }
  } catch (err) {
    await fs.unlink(tmp).catch(() => {});
    throw err;
  }
}
