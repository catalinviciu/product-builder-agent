/** What a clash is: the same thing changed by two people. Used by the server, the page and the prompt. */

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
}

export function clashKey({ kind, id, part, field }: ClashPlace): string {
  return [kind, id, part, field].filter((x) => x !== undefined).join(":");
}

/** A clash as the page sends it back: its key, and a hash of the person's version when it was listed. */
export interface ListedClash {
  key: string;
  mineHash: string;
}
