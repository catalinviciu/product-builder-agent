/** What a clash is: the same thing changed by two people. Used by the server, the page and the prompt. */
import type { ProductLine } from "@/app/lib/schemas";

/** Where a clash is. Its values joined together are the clash's key. */
export interface ClashPlace {
  kind: "product-line" | "persona" | "metric" | "item" | "story" | "story-map";
  /** Id of the persona, metric or item. Stories and story maps belong to an item. */
  id?: string;
  /** Id of the block, story, step or activity, or the date of a metric value. */
  part?: string;
  /** The field, or what happened, such as "deleted". */
  field: string;
}

export interface Clash {
  /** The same clash has the same key each time the versions are combined. */
  key: string;
  place: ClashPlace;
  /** One plain sentence for the person. */
  text: string;
  /** The same place with names and ids, for the coding agent. */
  where: string;
  /** The three versions. Undefined where it doesn't exist. */
  before?: unknown;
  mine?: unknown;
  theirs?: unknown;
  /** A customer quote or a text in a test, which nobody may reword. */
  exactWords?: true;
  /** Keeping one side doesn't settle it, so the tree has to change first. */
  needsChange?: true;
}

export type AddClash = (clash: Omit<Clash, "key">) => void;

/** Something one person deleted that stays, because the other changed it or needs it. */
export interface Returned {
  name: string;
  deletedBy: "mine" | "theirs";
  /** Only here because it was deleted together with something that stays. */
  isAlong?: true;
}

export function clashKey({ kind, id, part, field }: ClashPlace): string {
  return [kind, id, part, field].filter((x) => x !== undefined).join(":");
}

/** One person deleted it. It stays, and there is nothing to settle about that. */
export const isAboutDeleted = (clash: Clash) => clash.place.field.endsWith("deleted");

/** A clash the person was shown, with hashes of both versions at that time. */
export interface ListedClash {
  key: string;
  /** Missing when they had already deleted it. */
  mineHash?: string;
  theirsHash?: string;
  /** Full path of the saved copy with their text from before it was settled. */
  copyPath: string;
}

/** How the sentence about a clash says who did what. */
export interface ClashWords {
  /** `alone` is the same said of one person, when that needs other words. */
  both(did: string, alone?: string): string;
  /** `did` is what the other one did with it. */
  deleted(by: "mine" | "theirs", what: string, did: string): string;
  /** One of the two deleted or renamed it, and the other changed it. */
  oneOfTwo(pull: string, back: string): string;
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export const PULL_WORDS: ClashWords = {
  both: (did) => `You and someone else ${did}.`,
  deleted: (by, what, did) => by === "mine"
    ? `You deleted ${what}, and someone else ${did}.`
    : `Someone else deleted ${what}, and you ${did}.`,
  oneOfTwo: (pull) => pull,
};

/** After going back, the other side can be just the approved version without what was pushed. So nobody is named. */
export const BACK_WORDS: ClashWords = {
  both: (did, alone = did) => `You ${alone} after the push, and the approved version is different there.`,
  deleted: (by, what) => by === "mine"
    ? `You deleted ${what} after the push, and the approved version still uses it or is different there.`
    : `${capital(what)} isn't in the approved version, and you changed or used it after the push.`,
  oneOfTwo: (_, back) => back,
};

/** What the person was shown before. What they have now in those places was decided by them. */
export interface Shown {
  listed: ReadonlyMap<string, Pick<ListedClash, "mineHash">>;
  /** The approved version the clashes were with. */
  theirs: ProductLine;
  words?: ClashWords;
}

/** True when the person still had the thing when a clash in it was listed. If it's gone now, they deleted it to settle that. */
export function hadThing(listed: Shown["listed"], ...places: string[]): boolean {
  return [...listed].some(([key, { mineHash }]) => mineHash !== undefined && places.some((place) => key.startsWith(`${place}:`)));
}

/**
 * What to tell the person about deleted things that are still there after the pull. Empty when there are none.
 * After going back, it can also be the approved version that never had them, or still has them.
 */
export function returnedText(returned: Returned[], isBack = false): string {
  const sentence = (deletedBy: Returned["deletedBy"], one: string, more: string) => {
    const all = returned.filter((r) => r.deletedBy === deletedBy);
    const names = all.filter((r) => !r.isAlong).map((r) => r.name);
    if (names.length === 0) return [];
    const shown = names.length > 3 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
    const list = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0];
    const text = (names.length > 1 ? more : one).replace("{}", () => list);
    const along = `What was deleted along with ${names.length > 1 ? "them" : "it"} is ${deletedBy === "mine" ? "back" : "still here"} too.`;
    return [capital(text), ...(all.length > names.length ? [along] : [])];
  };
  if (isBack) {
    return [
      ...sentence("mine", "{} is back, because it's different in the approved version. You can delete it again.",
        "{} are back, because they're different in the approved version. You can delete them again."),
      ...sentence("theirs", "{} isn't in the approved version. It's still here, because you changed or used it after the push. You can delete it.",
        "{} aren't in the approved version. They're still here, because you changed or used them after the push. You can delete them."),
    ].join(" ");
  }
  return [
    ...sentence("mine", "{} is back, because someone else changed or used it. You can delete it again.",
      "{} are back, because someone else changed or used them. You can delete them again."),
    ...sentence("theirs", "Someone else deleted {}. It's still here, because you changed or used it. You can delete it again.",
      "Someone else deleted {}. They're still here, because you changed or used them. You can delete them again."),
  ].join(" ");
}
