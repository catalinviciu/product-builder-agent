/** A failure whose message is written for the person and can be shown as it is. */
export class SharingError extends Error {
  /** True when the server received a push and turned it down, as branch rules do. */
  refused = false;
  /** True when Git has no sign-in for the repo, or one that no longer works. */
  signIn = false;
}
