import { OWNER_HUMAN_ID } from "@crew/core";
import { loadFloor, saveFloor } from "../floor";
import { listPaths, shotFile, snapshot, type Host } from "../host";
import {
  HttpError,
  optionalString,
  requiredId,
  type Route,
  type RouteContext,
} from "../http";
import {
  humanForToken,
  inviteHuman,
  inviteTokenFrom,
  loadHumans,
  publicHumans,
  revokeInvite,
  saveHumans,
} from "../humans";
import { loadLooks, saveLook } from "../looks";
import { CREW_VERSION } from "../version";

function knownChannel(host: Host, value: unknown): string {
  const id = requiredId(value);
  if (!host.workspace.getChannel(id)) throw new HttpError(400, "unknown channel");
  return id;
}

function guestRow({ host, req, body }: RouteContext) {
  return humanForToken(loadHumans(host.cwd), inviteTokenFrom(req, body));
}

function whoAmI(ctx: RouteContext) {
  if (ctx.actor === "invalid") throw new HttpError(401, "invalid invite");
  if (ctx.actor === "owner") return { id: OWNER_HUMAN_ID, handle: "owner", owner: true };
  const row = guestRow(ctx);
  return { id: row?.id ?? "", handle: row?.handle ?? "", owner: false };
}

/** The owner dresses anyone. A guest dresses only themself. */
function lookTarget(ctx: RouteContext): { botId?: string; humanId?: string } {
  const botId = String(ctx.body.botId ?? "").trim();
  const humanId = String(ctx.body.humanId ?? "").trim();
  if (ctx.actor === "guest") {
    const self = guestRow(ctx)?.id;
    if (botId || !self || (humanId && humanId !== self)) throw new HttpError(403, "owner only");
    return { humanId: self };
  }
  if (!botId) return { humanId: humanId || OWNER_HUMAN_ID };
  if (!ctx.host.workspace.getBot(botId)) throw new HttpError(400, "unknown bot");
  return { botId };
}

async function screenshot({ host, query }: RouteContext): Promise<Response> {
  const path = shotFile(host.cwd, query.get("path") ?? "");
  if (!path) throw new HttpError(403, "forbidden");
  const file = Bun.file(path);
  if (!(await file.exists())) throw new HttpError(404, "not found");
  return new Response(file, {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}

/** The room itself: who is here, how it looks, and what the page boots from. */
export const officeRoutes: Route[] = [
  { method: "GET", path: "/api/health", handler: () => ({ ok: true, version: CREW_VERSION }) },
  { method: "GET", path: "/api/bootstrap", handler: ({ host }) => snapshot(host) },
  {
    method: "GET",
    path: "/api/paths",
    handler: ({ host, query }) => listPaths(host, query.get("q") ?? ""),
  },
  { method: "GET", path: "/api/shot", handler: screenshot },

  { method: "GET", path: "/api/who", handler: whoAmI },
  {
    method: "GET",
    path: "/api/humans",
    handler: ({ host }) => publicHumans(loadHumans(host.cwd)),
  },
  {
    method: "POST",
    path: "/api/humans",
    handler: ({ host, body }) => {
      const id = String(body.id ?? "").trim();
      const invited = inviteHuman(loadHumans(host.cwd), { id, handle: String(body.handle ?? "") });
      saveHumans(host.cwd, invited.file);
      const handle = invited.file.humans.find((h) => h.id === id)?.handle ?? id;
      return { id, handle, token: invited.token };
    },
  },
  {
    method: "POST",
    path: "/api/humans/revoke",
    handler: ({ host, body }) => {
      const id = requiredId(body.id);
      return publicHumans(saveHumans(host.cwd, revokeInvite(loadHumans(host.cwd), id)));
    },
  },

  {
    method: "GET",
    path: "/api/floor",
    handler: ({ host, query }) => loadFloor(host.cwd, knownChannel(host, query.get("id"))),
  },
  {
    method: "PUT",
    path: "/api/floor",
    handler: ({ host, body }) =>
      saveFloor(host.cwd, knownChannel(host, body.id), { furniture: body.furniture }),
  },
  { method: "GET", path: "/api/looks", handler: ({ host }) => loadLooks(host.cwd) },
  {
    method: "PUT",
    path: "/api/looks",
    guest: true,
    handler: (ctx) =>
      saveLook(ctx.host.cwd, {
        ...lookTarget(ctx),
        skin: optionalString(ctx.body.skin),
        hair: optionalString(ctx.body.hair),
        top: optionalString(ctx.body.top),
      }),
  },
];
