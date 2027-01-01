import {
  addAlways,
  checkHostUpdate,
  checkProviders,
  clearAlways,
  getMcp,
  getProviders,
  listAlways,
  listCatalog,
  listMcpTools,
  listProviderModels,
  putMcp,
  putProviders,
  removeAlways,
  setAllowedModels,
  setApiKey,
  setAutoCompact,
  setAutoUpdate,
  setBaseUrl,
  setDefaultPermissionMode,
  setFallbackModel,
  setModel,
  setReviewerModel,
  setUpdateUrl,
  updateInstall,
} from "../host";
import type { Body, Route } from "../http";
import { loadJobs, parseJobsBody, saveJobs } from "../jobs";

function text(body: Body, key: string): string {
  return String(body[key] ?? "");
}

/** Models, providers, MCP servers, jobs, Always rules, updates. All owner-only writes. */
export const settingsRoutes: Route[] = [
  {
    method: "GET",
    path: "/api/models",
    handler: async ({ host, query }) => ({ models: await listCatalog(host, query.get("q") ?? "") }),
  },
  {
    method: "POST",
    path: "/api/model",
    handler: ({ host, body }) =>
      setModel(host, text(body, "model"), {
        harness: body.harness as string | null | undefined,
        harnessModel: body.harnessModel as string | null | undefined,
      }),
  },
  {
    method: "POST",
    path: "/api/allowed-models",
    handler: ({ host, body }) =>
      setAllowedModels(host, Array.isArray(body.ids) ? body.ids.map(String) : []),
  },
  {
    method: "POST",
    path: "/api/fallback",
    handler: ({ host, body }) => setFallbackModel(host, text(body, "model")),
  },
  {
    method: "POST",
    path: "/api/reviewer",
    handler: ({ host, body }) => setReviewerModel(host, text(body, "model")),
  },
  {
    method: "POST",
    path: "/api/key",
    handler: ({ host, body }) => setApiKey(host, text(body, "apiKey")),
  },
  {
    method: "POST",
    path: "/api/base-url",
    handler: ({ host, body }) => setBaseUrl(host, text(body, "baseUrl")),
  },
  {
    method: "POST",
    path: "/api/default-mode",
    handler: ({ host, body }) => setDefaultPermissionMode(host, text(body, "mode")),
  },
  {
    method: "POST",
    path: "/api/auto-compact",
    handler: ({ host, body }) => setAutoCompact(host, body.on !== false && body.on !== "false"),
  },

  { method: "GET", path: "/api/providers", handler: ({ host }) => getProviders(host) },
  { method: "GET", path: "/api/providers/health", handler: ({ host }) => checkProviders(host) },
  { method: "GET", path: "/api/providers/models", handler: ({ host }) => listProviderModels(host) },
  {
    method: "PUT",
    path: "/api/providers",
    handler: ({ host, body }) => putProviders(host, body),
  },

  { method: "GET", path: "/api/mcp", handler: ({ host }) => getMcp(host) },
  { method: "GET", path: "/api/mcp/tools", handler: ({ host }) => listMcpTools(host) },
  { method: "PUT", path: "/api/mcp", handler: ({ host, body }) => putMcp(host, body) },

  { method: "GET", path: "/api/jobs", handler: ({ host }) => loadJobs(host) },
  {
    method: "PUT",
    path: "/api/jobs",
    handler: ({ host, body }) => saveJobs(host, parseJobsBody(host, body)),
  },

  { method: "GET", path: "/api/permissions", handler: ({ host }) => listAlways(host) },
  {
    method: "POST",
    path: "/api/permissions",
    handler: ({ host, body }) =>
      addAlways(host, text(body, "tool"), { path: body.path, command: body.command }),
  },
  {
    method: "DELETE",
    path: "/api/permissions",
    handler: ({ host, query }) => {
      const tool = query.get("tool") ?? "";
      const key = query.get("key") ?? "";
      return tool || key ? removeAlways(host, tool, key) : clearAlways(host);
    },
  },

  {
    method: "POST",
    path: "/api/update-url",
    handler: ({ host, body }) => setUpdateUrl(host, text(body, "updateUrl")),
  },
  {
    method: "POST",
    path: "/api/update-auto",
    handler: ({ host, body }) => setAutoUpdate(host, body.autoUpdate),
  },
  { method: "POST", path: "/api/update-check", handler: ({ host }) => checkHostUpdate(host) },
  {
    method: "POST",
    path: "/api/update-install",
    handler: ({ body }) => updateInstall({ url: text(body, "url") }),
  },
];
