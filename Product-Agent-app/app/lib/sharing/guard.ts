import { NextResponse } from "next/server";
import { PEER_ADDRESS_HEADER } from "./peer-address";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const LOOPBACK_ADDRESS = /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/;

/**
 * The Git actions use the person's own Git sign-in, so only the app's own page
 * on this computer may start them. Returns the refusal, or null when allowed.
 */
export function refuseOutsiders(request: Request): NextResponse | null {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const peer = request.headers.get(PEER_ADDRESS_HEADER) ?? "";

  const hostName = host.replace(/:\d+$/, "");
  const allowed =
    LOOPBACK_ADDRESS.test(peer) &&
    LOOPBACK_HOSTS.has(hostName) &&
    (origin === `http://${host}` || origin === `https://${host}`) &&
    (site === null || site === "same-origin");

  if (allowed) return null;
  return NextResponse.json(
    { ok: false, error: "Git actions only work from Product Agent's own page on this computer." },
    { status: 403 }
  );
}
