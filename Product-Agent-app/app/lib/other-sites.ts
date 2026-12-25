/**
 * True for a change that a page of another website asks for. The browser sends
 * such a request with no question asked, so without this check any site that is
 * open next to Product Agent could write over the saved data. Coding agents and
 * scripts aren't pages: they send neither header, and are let through.
 */
export function isFromAnotherSite(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  const host = request.headers.get("host");
  return origin !== `http://${host}` && origin !== `https://${host}`;
}
