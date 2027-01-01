import { isPermissionMode, type BotPatch, type ChannelPatch, type PermissionMode } from "@crew/core";
import { sanitizeFolderHints } from "../../public/workspace-path.js";
import {
  botDetail,
  channelDetail,
  createBot,
  createChannel,
  removeBot,
  removeChannel,
  setMode,
  skillDetail,
  type Host,
} from "../host";
import { optionalString, orNotFound, type Body, type Route } from "../http";
import { parseHarness } from "../providers";

function modeFrom(raw: unknown): PermissionMode | undefined {
  if (!raw) return undefined;
  if (!isPermissionMode(raw)) throw new Error("unknown mode");
  return raw;
}

function channelPatch(host: Host, body: Body): ChannelPatch {
  const { folders, memberBotIds } = body;
  return {
    title: optionalString(body.title),
    icon: optionalString(body.icon),
    leadBotId: optionalString(body.leadBotId),
    memberBotIds: Array.isArray(memberBotIds) ? memberBotIds.map(String) : undefined,
    rules: optionalString(body.rules),
    context: optionalString(body.context),
    folders:
      typeof folders === "string" || Array.isArray(folders)
        ? sanitizeFolderHints(folders, host.cwd)
        : undefined,
    permissionMode: modeFrom(body.permissionMode),
  };
}

function botPatch(body: Body): BotPatch {
  return {
    name: optionalString(body.name),
    icon: optionalString(body.icon),
    model: optionalString(body.model),
    soul: optionalString(body.soul),
    standingOrders: optionalString(body.standingOrders),
    fallbackModel: optionalString(body.fallbackModel),
    titleModel: optionalString(body.titleModel),
    harness: body.harness === undefined ? undefined : parseHarness(body.harness),
    harnessModel: body.harnessModel === null ? null : optionalString(body.harnessModel),
    harnessAccount: body.harnessAccount === null ? null : optionalString(body.harnessAccount),
    effort: optionalString(body.effort),
  };
}

/** Channels, people, and their skills. */
export const orgRoutes: Route[] = [
  {
    method: "POST",
    path: "/api/channels",
    handler: ({ host, body }) =>
      createChannel(host, { ...channelPatch(host, body), id: String(body.id ?? "") }),
  },
  {
    method: "GET",
    path: "/api/channel/:id",
    handler: ({ host, params }) => orNotFound(() => channelDetail(host, params.id!)),
  },
  {
    method: "PATCH",
    path: "/api/channel/:id",
    handler: ({ host, params, body }) =>
      host.workspace.updateChannel(params.id!, channelPatch(host, body)),
  },
  {
    method: "DELETE",
    path: "/api/channel/:id",
    handler: ({ host, params }) => orNotFound(() => removeChannel(host, params.id!)),
  },
  {
    method: "POST",
    path: "/api/mode",
    handler: ({ host, body }) =>
      setMode(host, String(body.channelId ?? ""), String(body.mode ?? "")),
  },

  {
    method: "POST",
    path: "/api/bots",
    handler: ({ host, body }) =>
      createBot(host, {
        id: String(body.id ?? ""),
        name: String(body.name ?? ""),
        soul: optionalString(body.soul),
        icon: optionalString(body.icon),
        channelId: optionalString(body.channelId),
      }),
  },
  {
    method: "GET",
    path: "/api/bot/:id",
    handler: ({ host, params }) => orNotFound(() => botDetail(host, params.id!)),
  },
  {
    method: "PATCH",
    path: "/api/bot/:id",
    handler: ({ host, params, body }) => host.workspace.updateBot(params.id!, botPatch(body)),
  },
  {
    method: "DELETE",
    path: "/api/bot/:id",
    handler: ({ host, params }) => orNotFound(() => removeBot(host, params.id!)),
  },

  {
    method: "POST",
    path: "/api/bot/:id/skills",
    handler: ({ host, params, body }) => {
      host.workspace.addSkill(params.id!, {
        name: String(body.name ?? ""),
        description: String(body.description ?? ""),
        body: String(body.body ?? ""),
      });
      return botDetail(host, params.id!);
    },
  },
  {
    method: "GET",
    path: "/api/bot/:id/skills/:skill",
    handler: ({ host, params }) => orNotFound(() => skillDetail(host, params.id!, params.skill!)),
  },
  {
    method: "DELETE",
    path: "/api/bot/:id/skills/:skill",
    handler: ({ host, params }) =>
      orNotFound(() => {
        host.workspace.removeSkill(params.id!, params.skill!);
        return botDetail(host, params.id!);
      }),
  },
];
