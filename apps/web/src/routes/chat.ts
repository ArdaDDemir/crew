import { parseDmThreadId, type ChatEvent, type TurnReceipt } from "@crew/core";
import { loadDmPrefs, parseDmPrefsBody, saveDmPrefs } from "../dm-prefs";
import {
  attachFiles,
  compactStatus,
  compactThread,
  openDmChat,
  readThread,
  regenerateTitle,
  resolveAsk,
  sayChannel,
  sendDm,
  shotPathFromOutput,
  stopRun,
  threadDiff,
  type OnAsk,
} from "../host";
import { requiredId, threadKind, type Route, type RouteContext } from "../http";
import { humanForToken, inviteTokenFrom, loadHumans } from "../humans";
import { ndjsonStream, watchStream } from "../streams";
import { undoTurn } from "../undo";

/** The invited guest who is speaking, or undefined for the owner. */
function speakerId({ host, req, body, actor }: RouteContext): string | undefined {
  if (actor !== "guest") return undefined;
  return humanForToken(loadHumans(host.cwd), inviteTokenFrom(req, body))?.id;
}

function parseToolArgs(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return { _raw: raw };
  }
}

/** Streams one turn. Row shapes are the contract in docs/specs/web-ui.md. */
function say(ctx: RouteContext): Response {
  const { host, body } = ctx;
  const humanId = speakerId(ctx);
  return ndjsonStream(async (push) => {
    const text = String(body.text ?? "").trim();
    const threadId = String(body.channelId ?? body.id ?? "");
    if (!threadId || !text) {
      push({ type: "error", message: "channelId and text required" });
      return;
    }

    const onEvent = (botId: string, event: ChatEvent) => {
      if (event.type === "text-delta") {
        push({ type: "text", botId, text: event.text });
      } else if (event.type === "error") {
        push({ type: "error", botId, message: event.message });
      } else if (event.type === "reasoning-delta" && body.thinking) {
        push({ type: "thinking", botId, text: event.text });
      } else if (event.type === "done") {
        push({ type: "settled", botId });
      } else if (event.type === "tool-call" && body.verbose) {
        push({ type: "tool", botId, name: event.name, args: parseToolArgs(event.arguments) });
      }
    };
    const onToolDone = (row: { botId: string; name: string; output: string }) => {
      if (!body.verbose) return;
      const shot = /browser_screenshot/i.test(row.name)
        ? shotPathFromOutput(row.output)
        : undefined;
      push({ type: "tool", ...row, args: {}, ...(shot ? { shot } : {}) });
    };
    const onReceipt = (row: { id: string; botId: string } & TurnReceipt) => push({ type: "receipt", ...row });
    const onStatus = (message: string) => push({ type: "status", message });
    const onAsk: OnAsk = (botId, tool, args, id) => push({ type: "ask", id, botId, tool, args });

    if (threadKind(body.kind) === "dm") {
      const to = parseDmThreadId(threadId).right;
      const result = await sendDm(
        host,
        "human",
        to,
        text,
        threadId,
        onEvent,
        onStatus,
        onAsk,
        humanId,
        onToolDone,
        onReceipt,
      );
      push({
        type: "done",
        woken: result.woken,
        dms: [{ threadId: result.threadId, botId: result.replies[0]?.botId }],
      });
      return;
    }

    const result = await sayChannel(
      host,
      threadId,
      text,
      onEvent,
      onStatus,
      onAsk,
      humanId,
      onToolDone,
      onReceipt,
    );
    push({
      type: "done",
      woken: result.woken,
      dms: result.dms.map(({ threadId, botId }) => ({ threadId, botId })),
      held: result.held ?? null,
      ignored: result.ignored ?? null,
    });
  });
}

/** Threads and turns: say, stop, permission asks, compaction, DMs. */
export const chatRoutes: Route[] = [
  { method: "POST", path: "/api/say", guest: true, handler: say },
  { method: "POST", path: "/api/stop", guest: true, handler: ({ host }) => stopRun(host) },
  {
    method: "POST",
    path: "/api/permission",
    guest: true,
    handler: ({ host, body }) =>
      resolveAsk(host, String(body.decision ?? ""), requiredId(body.id)),
  },
  { method: "GET", path: "/api/watch", handler: ({ host, req }) => watchStream(host, req) },

  {
    method: "GET",
    path: "/api/thread",
    handler: ({ host, query }) =>
      readThread(host, threadKind(query.get("kind")), requiredId(query.get("id")), {
        thinking: query.get("thinking") === "1",
        verbose: query.get("verbose") === "1",
        replay: query.get("replay") === "1",
      }),
  },
  {
    method: "GET",
    path: "/api/diff",
    handler: ({ host, query }) =>
      threadDiff(host, threadKind(query.get("kind")), requiredId(query.get("id"))),
  },
  {
    method: "POST",
    path: "/api/undo",
    handler: ({ host, body }) =>
      undoTurn(host, threadKind(body.kind), requiredId(body.id), requiredId(body.receiptId)),
  },
  {
    method: "GET",
    path: "/api/compact-status",
    handler: ({ host, query }) =>
      compactStatus(host, threadKind(query.get("kind")), requiredId(query.get("id"))),
  },
  {
    method: "POST",
    path: "/api/compact",
    handler: ({ host, body }) => compactThread(host, threadKind(body.kind), requiredId(body.id)),
  },
  {
    method: "POST",
    path: "/api/thread-title",
    handler: ({ host, body }) => regenerateTitle(host, threadKind(body.kind), requiredId(body.id)),
  },
  {
    method: "POST",
    path: "/api/attach",
    handler: ({ host, body }) =>
      attachFiles(
        host,
        Array.isArray(body.files) ? (body.files as { path: string; content: string }[]) : [],
      ),
  },

  {
    method: "POST",
    path: "/api/dm",
    guest: true,
    handler: (ctx) => {
      const { host, body } = ctx;
      return sendDm(
        host,
        String(body.from ?? "human"),
        String(body.to ?? ""),
        String(body.text ?? ""),
        typeof body.threadId === "string" ? body.threadId : undefined,
        undefined,
        undefined,
        undefined,
        speakerId(ctx),
      );
    },
  },
  {
    method: "POST",
    path: "/api/dm/new",
    handler: ({ host, body }) => openDmChat(host, String(body.to ?? "")),
  },
  { method: "GET", path: "/api/dm-prefs", handler: ({ host }) => loadDmPrefs(host.cwd) },
  {
    method: "PUT",
    path: "/api/dm-prefs",
    handler: ({ host, body }) => saveDmPrefs(host.cwd, parseDmPrefsBody(body)),
  },
];
