/**
 * The office listens on loopback and trusts whoever reaches it: no token means
 * owner, and the owner's bots can run shell. Loopback stops other machines. It
 * does not stop a web page open in the owner's own browser, so that is checked
 * here (ADR-0064).
 */

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostnameOf(host: string): string {
  return host.replace(/:\d+$/, "").toLowerCase();
}

/** Returns why the request must be refused, or undefined when it may proceed. */
export function foreignRequest(req: Request, corsOrigin?: string): string | undefined {
  const url = new URL(req.url);

  // DNS rebinding: evil.example resolves to 127.0.0.1, so the page is "same
  // origin" with us. The Host header still carries the name the browser typed.
  const host = req.headers.get("host") ?? url.host;
  if (!LOOPBACK.has(hostnameOf(host))) return "host is not loopback";

  if (!url.pathname.startsWith("/api/")) return undefined;

  const origin = req.headers.get("origin");
  if (origin !== null) {
    if (origin === `http://${host}` || origin === corsOrigin) return undefined;
    return "origin not allowed";
  }

  // `<img src>` and friends send no Origin. Non-browser clients send neither.
  const site = req.headers.get("sec-fetch-site");
  if (site === null || site === "same-origin" || site === "none") return undefined;
  return "cross-site request";
}
