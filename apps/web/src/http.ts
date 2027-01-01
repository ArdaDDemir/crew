import type { Host } from "./host";
import { inviteActor, loadHumans, type InviteActor } from "./humans";

export type Body = Record<string, unknown>;

export type RouteContext = {
  host: Host;
  req: Request;
  query: URLSearchParams;
  params: Record<string, string>;
  /** Parsed JSON. Empty on GET. */
  body: Body;
  actor: InviteActor;
};

/** Return data for a 200 JSON reply, or a Response to take over. */
export type Handler = (ctx: RouteContext) => unknown;

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type Route = {
  method: Method;
  /** `:name` matches one path segment. */
  path: string;
  handler: Handler;
  /** Writes are owner-only unless a route opts in (ADR-0055). Reads are open. */
  guest?: boolean;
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
    headers: { "Content-Type": "application/json; charset=utf-8" },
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

    const body = isRead || !hit ? {} : await readBody(req);
    const actor = inviteActor(req, body, loadHumans(host.cwd));
    if (!isRead) {
      if (actor === "invalid") throw new HttpError(401, "invalid invite");
      if (actor === "guest" && !hit?.route.guest) throw new HttpError(403, "owner only");
    }
    if (!hit) throw new HttpError(404, "not found");

    const result = await hit.route.handler({
      host,
      req,
      query: url.searchParams,
      params: hit.params,
      body,
      actor,
    });
    return result instanceof Response ? result : json(result);
  } catch (err) {
    return json({ error: messageOf(err) }, err instanceof HttpError ? err.status : 400);
  }
}
