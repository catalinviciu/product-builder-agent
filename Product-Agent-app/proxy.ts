import { NextResponse } from "next/server";
import { isFromAnotherSite } from "@/app/lib/other-sites";

/** Runs before every request to the saved data. The sharing routes have a stricter check of their own. */
export function proxy(request: Request) {
  if (!isFromAnotherSite(request)) return NextResponse.next();
  return NextResponse.json({ ok: false, error: "Only Product Agent's own page can change its data." }, { status: 403 });
}

export const config = { matcher: "/api/store/:path*" };
