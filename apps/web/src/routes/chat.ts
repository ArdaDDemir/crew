import { parseDmThreadId, type ChatEvent, type TurnReceipt } from "@crew/core";
import { loadDmPrefs, parseDmPrefsBody, saveDmPrefs } from "../dm-prefs";
import {
  attachFiles,
  compactStatus,
  compactThread,
  mustBeAgreed,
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
import { HttpError, requiredId, threadKind, type Route, type RouteContext } from "../http";
import { maySee } from "../humans";
import { ndjsonStream, watchStream } from "../streams";
import { undoTurn } from "../undo";

/** The thread a request names, if this person may see it. */
function threadOf({ me }: RouteContext, kindOf: unknown, idOf: unknown) {
  const thread = { kind: threadKind(kindOf), id: requiredId(idOf) };
  if (!maySee(me, thread)) throw new HttpError(403, "that conversation is not yours");
  return thread;
}

/** Undefined is the owner: their posts carry no id. */
const speakerId = ({ me }: RouteContext) => (me.owner ? undefined : me.id);

/** What runs on this computer is the owner's decision. A guest can only refuse, and only in what they see. */
function answerAsk(ctx: RouteContext) {
  const { host, body, me } = ctx;
  const id = requiredId(body.id);
  const decision = String(body.decision ?? "");
  if (!me.owner) {
    if (decision !== "deny") throw new HttpError(403, "only the owner can allow this");
    const ask = host.asks.get(id);
    if (ask) threadOf(ctx, ask.thread.kind, ask.thread.id);
  }
  return resolveAsk(host, decision, id);
}

function directMessage(ctx: RouteContext) {
  const { host, body, me } = ctx;
  const from = String(body.from ?? "human");
  const threadId = typeof body.threadId === "string" ? body.threadId : undefined;
  if (!me.owner && from !== "human") throw new HttpError(403, "you can only write as yourself");
  if (threadId) threadOf(ctx, "dm", threadId);
  const { to, text } = body;
  return sendDm(host, from, String(to ?? ""), String(text ?? ""), threadId, undefined, undefined, undefined, speakerId(ctx));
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
  const text = String(body.text ?? "").trim();
  const threadId = String(body.channelId ?? body.id ?? "");
  if (threadId) threadOf(ctx, body.kind, threadId);
  mustBeAgreed(host);
  return ndjsonStream(async (push) => {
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
  { method: "POST", path: "/api/say", access: "guest", handler: say },
  { method: "POST", path: "/api/stop", access: "guest", handler: (ctx) => stopRun(ctx.host, speakerId(ctx)) },
  { method: "POST", path: "/api/permission", access: "guest", handler: answerAsk },
  { method: "GET", path: "/api/watch", access: "guest", handler: ({ host, req, me }) => watchStream(host, req, me) },

  {
    method: "GET",
    path: "/api/thread",
    access: "guest",
    handler: (ctx) => {
      const { kind, id } = threadOf(ctx, ctx.query.get("kind"), ctx.query.get("id"));
      const on = (flag: string) => ctx.query.get(flag) === "1";
      const flags = { thinking: on("thinking"), verbose: on("verbose"), replay: on("replay") };
      return readThread(ctx.host, kind, id, flags, ctx.me);
    },
  },
  {
    method: "GET",
    path: "/api/diff",
    access: "guest",
    handler: (ctx) => {
      const { kind, id } = threadOf(ctx, ctx.query.get("kind"), ctx.query.get("id"));
      return threadDiff(ctx.host, kind, id);
    },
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
    access: "guest",
    handler: (ctx) => {
      const { kind, id } = threadOf(ctx, ctx.query.get("kind"), ctx.query.get("id"));
      return compactStatus(ctx.host, kind, id);
    },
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

  { method: "POST", path: "/api/dm", access: "guest", handler: directMessage },
  {
    method: "POST",
    path: "/api/dm/new",
    access: "guest",
    handler: (ctx) => openDmChat(ctx.host, String(ctx.body.to ?? ""), speakerId(ctx)),
  },
  { method: "GET", path: "/api/dm-prefs", handler: ({ host }) => loadDmPrefs(host.cwd) },
  {
    method: "PUT",
    path: "/api/dm-prefs",
    handler: ({ host, body }) => saveDmPrefs(host.cwd, parseDmPrefsBody(body)),
  },
];
