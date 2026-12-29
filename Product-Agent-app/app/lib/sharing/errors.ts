/** A failure whose message is written for the person and can be shown as it is. */
export class SharingError extends Error {
  /** True when the server received a push and turned it down, as branch rules do. */
  refused = false;
  /** True when Git has no sign-in for the repo, or one that no longer works. */
  signIn = false;
}

export const NEEDS_UPDATE = "The approved version needs the latest version of the Product Agent app. Ask your coding agent to install it.";

/** The approved file has a newer data version than this app knows. Reading it would lose what the app doesn't know. */
export class NewerDataError extends SharingError {
  constructor() {
    super(NEEDS_UPDATE);
  }
}
