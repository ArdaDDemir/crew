import { join, resolve, sep } from "node:path";
import { NO_SANDBOX, SANDBOX_CALL, sandboxMain } from "@crew/tools-native";
import { flagsFromArgv, parseServerArgv, resolvePublicDir } from "./argv";
import { attachDiscordHost } from "./discord-attach";
import { HOW_TO_AGREE, isAgreed } from "./project-trust";
import { loadDiscordConfig } from "../../discord/src/config";
import { closedToOthers, foreignRequest } from "./guard";
import { createHost, type Host } from "./host";
import { dispatch, json, messageOf, type Route } from "./http";
import { officeLink } from "./office-key";
import { accountRoutes } from "./routes/accounts";
import { chatRoutes } from "./routes/chat";
import { officeRoutes } from "./routes/office";
import { orgRoutes } from "./routes/org";
import { settingsRoutes } from "./routes/settings";

export { ndjsonStream } from "./streams";

export const routes: Route[] = [...officeRoutes, ...orgRoutes, ...chatRoutes, ...settingsRoutes, ...accountRoutes];

export type ServerOpts = {
  cwd?: string;
  /** Where the user config lives. Defaults to the real home directory. */
  home?: string;
  env?: NodeJS.ProcessEnv;
  port?: number;
  hostname?: string;
  provider?: Host["provider"];
  /** Wait for a person on "ask" even with an injected provider. */
  asksHuman?: boolean;
  publicDir?: string;
  cors?: string;
};

function withCors(res: Response, origin: string): Response {
  const headers = new Headers(res.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  headers.append("Vary", "Origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function serveStatic(publicDir: string, path: string): Promise<Response> {
  const root = resolve(publicDir);
  const target = resolve(root, path === "/" ? "index.html" : path.replace(/^\/+/, ""));
  if (!target.startsWith(root + sep)) return json({ error: "forbidden" }, 403);
  const file = Bun.file(target);
  if (!(await file.exists())) return new Response("not found", { status: 404 });
  return new Response(file, {
    // The office is versioned by the executable. A webview must never pin a
    // stale app.js after an update.
    headers: { "Cache-Control": "no-cache" },
  });
}

export function handleRequest(
  host: Host,
  req: Request,
  publicDir: string,
  cors?: string,
): Promise<Response> | Response {
  const refused = foreignRequest(req, cors);
  if (refused) return json({ error: refused }, 403);
  const { pathname } = new URL(req.url);
  if (pathname.startsWith("/api/")) return dispatch(routes, host, req);
  return serveStatic(publicDir, pathname);
}

function isPortBusy(err: unknown): boolean {
  return /EADDRINUSE|port .* in use/i.test(messageOf(err));
}

export function startServer(opts: ServerOpts = {}) {
  const publicDir = opts.publicDir ?? join(import.meta.dir, "..", "public");
  const host = createHost({
    cwd: opts.cwd ?? process.cwd(),
    home: opts.home,
    env: opts.env,
    provider: opts.provider,
    asksHuman: opts.asksHuman,
  });
  const preferred = opts.port ?? Number(process.env.CREW_UI_PORT ?? 7734);
  const hostname = opts.hostname ?? "127.0.0.1";
  const cors = opts.cors?.trim() || undefined;

  const fetch = async (req: Request): Promise<Response> => {
    if (cors && req.method === "OPTIONS") return withCors(new Response(null, { status: 204 }), cors);
    const res = closedToOthers(await handleRequest(host, req, publicDir, cors));
    return cors ? withCors(res, cors) : res;
  };
  const listen = (port: number) =>
    Bun.serve({
      port,
      hostname,
      fetch,
      idleTimeout: 255,
      development: false,
      error: (err) => closedToOthers(json({ error: messageOf(err) }, 500)),
    });

  let server: ReturnType<typeof listen>;
  try {
    server = listen(preferred);
  } catch (err) {
    if (!isPortBusy(err) || preferred === 0) throw err;
    server = listen(0);
  }
  const url = `http://${hostname}:${server.port}`;
  return { server, host, url, link: officeLink(url, host.key) };
}

if (import.meta.main) {
  // crew-server.exe starts itself for this, because Crew.exe brings no other program (ADR-0086)
  const sandboxCall = process.argv.indexOf(SANDBOX_CALL);
  if (sandboxCall > 0) sandboxMain(process.argv[sandboxCall + 1]!);
  const flags = parseServerArgv(flagsFromArgv(process.argv));
  const publicDir =
    flags.publicDir ??
    resolvePublicDir({ execPath: process.execPath, importMetaDir: import.meta.dir });
  const { link, host } = startServer({ ...flags, publicDir });
  // Crew.exe reads this line from stdout to find the office and its key, and then closes the pipe.
  // A later line must not end the office: console.log does not fail then, process.stdout does.
  console.log(`crew ui  ${link}`);
  if (!isAgreed(host)) console.log(HOW_TO_AGREE);
  if (!host.sandboxed) console.log(NO_SANDBOX);
  void attachDiscordHost(host).then((got) => {
    if (got.started) console.log("crew discord  attached");
    else if (loadDiscordConfig(host.cwd)) console.log(`crew discord  off: ${got.reason}`);
  });
}
