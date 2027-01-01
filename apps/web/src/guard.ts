/**
 * Loopback stops other machines. It does not stop a web page open in the
 * owner's own browser, so that is checked here, before the key (ADR-0064).
 * What the office's own page may load is in the headers at the end (ADR-0081).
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

/**
 * The page is complete in itself: no script, picture, or address from elsewhere, no script inside the HTML,
 * and no place in a frame of another page. So a text that is shown as HTML by mistake stays a text.
 */
const PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' blob: data:", // screenshots, and the faces that the page paints
  "connect-src 'self' ipc: http://ipc.localhost", // the last two are Crew.exe itself
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const HEADERS = {
  "Content-Security-Policy": PAGE_POLICY,
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

/** Every answer gets these, errors too. */
export function closedToOthers(res: Response): Response {
  for (const [name, value] of Object.entries(HEADERS)) res.headers.set(name, value);
  return res;
}
