/**
 * Next.js calls register() once, when the server starts.
 *
 * Route handlers can't see which computer a request came from: the only hint
 * they get is the x-forwarded-for header, and the sender can write anything in
 * it. The Git actions (see app/lib/sharing/guard.ts) must only run for this
 * computer, so the real network address is stamped on every request here,
 * replacing whatever the sender put there.
 */
export async function register() {
  // Written as a block so the bundler leaves the Node-only import out of other runtimes
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { stampPeerAddress } = await import("./app/lib/sharing/peer-address");
    stampPeerAddress();
  }
}
