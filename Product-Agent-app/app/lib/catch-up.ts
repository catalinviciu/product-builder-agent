/**
 * Brings what someone else wrote to the store file together with the edits on
 * this page: a coding agent, or the app in another tab. No file access, so the
 * page can use it.
 */
import type { ProductLine } from "./schemas";
import { combine } from "./sharing/combine";
import type { RenumberedStory } from "./sharing/combine-stories";
import { pickFields, same } from "./sharing/three-way";

type Lines = Record<string, ProductLine>;

export interface CaughtUp {
  productLines: Lines;
  /** New stories of this page that got another number. */
  renumbered: RenumberedStory[];
  /** Names of the product lines where both changed the same thing, and this page's version was kept. */
  kept: string[];
}

/**
 * `base` is the file as this page last saw it, `mine` what the page shows, and
 * `file` what is in the file now. Lines in `skip` stay as they are on the page:
 * a pull changed those, and a pull has its own way in.
 */
export function catchUp(base: Lines, mine: Lines, file: Lines, skip: ReadonlySet<string> = new Set()): CaughtUp {
  const out: CaughtUp = { productLines: {}, renumbered: [], kept: [] };
  for (const id of new Set([...Object.keys(file), ...Object.keys(mine)])) {
    const [before, here, there] = [base[id], mine[id], file[id]];
    const put = (pl: ProductLine) => { out.productLines[id] = pl; };
    if (skip.has(id)) {
      if (here) put(here);
    } else if (!here || !there) {
      // Added on one side, or deleted on the other. A changed one isn't deleted from under the page.
      const left = here ?? there;
      if (!before || (here && here !== before)) put(left);
    } else if (here === before || same(here, there)) {
      put(there);
    } else if (!before || same(before, there)) {
      put(here);
    } else {
      put(combineOne(before, here, there, out));
    }
  }
  return out;
}

function combineOne(before: ProductLine, here: ProductLine, there: ProductLine, out: CaughtUp): ProductLine {
  try {
    let result = combine(before, here, there);
    if (!result.ok) {
      out.kept.push(here.name);
      // Counting every clash as seen keeps this page's version of just those things
      const listed = new Map(result.clashes.map((clash) => [clash.key, { mineHash: undefined }]));
      result = combine(before, here, there, { listed, theirs: there });
    }
    if (result.ok) {
      out.renumbered.push(...result.renumbered);
      // Sharing leaves these out, because they belong to one computer. Here both sides are on it.
      const settings = pickFields({ base: before.settings, mine: here.settings, theirs: there.settings }, [], () => {});
      const codePath = here.codePath === before.codePath ? there.codePath : here.codePath;
      return { ...result.productLine, settings, codePath };
    }
  } catch (err) {
    console.warn("[ProductAgent] Failed to combine with the file:", err);
    out.kept.push(here.name);
  }
  return here;
}
