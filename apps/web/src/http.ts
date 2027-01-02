import type { Host } from "./host";
import { humanForToken, loadHumans, OWNER, type Viewer } from "./humans";
import { isKey } from "./office-key";
import { ownChange } from "./project-trust";

export type Body = Record<string, unknown>;

export type RouteContext = {
  host: Host;
  req: Request;
  query: URLSearchParams;
  params: Record<string, string>;
  /** Parsed JSON. Empty on GET. */
  body: Body;
  /** Who asks: the owner, or an invited person. */
  me: Viewer;
};

/** Return data for a 200 JSON reply, or a Response to take over. */
export type Handler = (ctx: RouteContext) => unknown;

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type Route = {
  method: Method;
  /** `:name` matches one path segment. */
  path: string;
  handler: Handler;
  /** Who may ask besides the owner. A route without this is the owner's alone, reads too (ADR-0077). */
  access?: "guest" | "anyone";
};

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Domain lookups throw on an unknown id; over HTTP that is a 404, not a 400. */
export function orNotFound<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    throw new HttpError(404, messageOf(err));
  }
}

export function optionalString(value: unknown): string | undefined {
  return value === undefined ? undefined : String(value);
}

export function requiredId(value: unknown): string {
  const id = String(value ?? "").trim();
  if (!id) throw new HttpError(400, "id required");
  return id;
}

export function threadKind(value: unknown): "channel" | "dm" {
  return value === "dm" ? "dm" : "channel";
}

function bearer(req: Request): string {
  return /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
}

const NOBODY: Viewer = { id: "", handle: "", owner: false };

/** Who asks. Throws unless they may use this route. */
function admit(host: Host, req: Request, route: Route | undefined): Viewer {
  if (route?.access === "anyone") return NOBODY;
  const credential = bearer(req);
  if (isKey(credential, host.key)) return OWNER;
  const guest = humanForToken(loadHumans(host.cwd), credential);
  if (!guest) {
    const why = credential ? "this key or invite is not valid" : "this office needs its key";
    throw new HttpError(401, `${why}: open the link that Crew printed when it started`);
  }
  if (route && route.access !== "guest") throw new HttpError(403, "owner only");
  return { id: guest.id, handle: guest.handle, owner: false };
}

async function readBody(req: Request): Promise<Body> {
  const text = await req.text();
  if (!text) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid json body");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "json body must be an object");
  }
  return value as Body;
}

export function matchPath(pattern: string, path: string): Record<string, string> | undefined {
  const want = pattern.split("/");
  const got = path.split("/");
  if (want.length !== got.length) return undefined;
  const params: Record<string, string> = {};
  for (const [i, segment] of want.entries()) {
    const value = got[i] ?? "";
    if (segment.startsWith(":")) {
      if (!value) return undefined;
      try {
        params[segment.slice(1)] = decodeURIComponent(value);
      } catch {
        return undefined;
      }
    } else if (segment !== value) {
      return undefined;
    }
  }
  return params;
}

/** One place for auth, body parsing, and error mapping. Handlers only do the work. */
export async function dispatch(routes: Route[], host: Host, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const isRead = req.method === "GET" || req.method === "HEAD";
  try {
    let hit: { route: Route; params: Record<string, string> } | undefined;
    for (const route of routes) {
      if (route.method !== req.method) continue;
      const params = matchPath(route.path, url.pathname);
      if (params) {
        hit = { route, params };
        break;
      }
    }

    // before the body is read: a stranger must not make the office do any work
    const me = admit(host, req, hit?.route);
    if (!hit) throw new HttpError(404, "not found");
    const body = isRead ? {} : await readBody(req);

    const { route, params } = hit;
    const handle = () => route.handler({ host, req, query: url.searchParams, params, body, me });
    // a handler writes its settings before it waits for anything, so nobody else's change is in between
    const result = await (me.owner && !isRead ? ownChange(host, handle) : handle());
    return result instanceof Response ? result : json(result);
  } catch (err) {
    return json({ error: messageOf(err) }, err instanceof HttpError ? err.status : 400);
  }
}
