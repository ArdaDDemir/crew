import { lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { sanitizeFolderHints } from "../public/workspace-path.js";
import {
  assertBotId,
  assertSlug,
  dispatchChannelPost,
  dispatchDm,
  dmThreadId,
  HISTORY_KEEP,
  lastCompact,
  lastSummary,
  parseDmThreadId,
  humanAuthor,
  humanIdOf,
  isDeniedPath,
  isDmOf,
  isPermissionMode,
  loadAlways,
  matchesAlways,
  rememberAlways,
  removeAlwaysRule,
  saveAlways,
  shortPath,
  shortenChatError,
  summarizeThread,
  writtenSoul,
  parseReviewerVerdict,
  type AskFn,
  type ChatEvent,
  type CrewEvent,
  type PermissionMode,
  type Provider,
  type ReviewFn,
  type ThreadRef,
  visibleArgs,
  type Tool,
  type TurnReceipt,
  type ChangedFile,
} from "@crew/core";
import { JsonlEventStore } from "@crew/store-jsonl";
import { FolderWatch, type FsWorkspace } from "@crew/workspace-fs";
import { OpenAICompatProvider } from "@crew/provider-openai";
import {
  type CrewPermissionMode,
  type HarnessRunner,
} from "@crew/provider-harness";
import { commandSandbox, lazyPlaywrightBrowser, nativeTools, realPlace } from "@crew/tools-native";
import {
  defaultHome,
  maskKey,
  mergeConfig,
  projectConfigPath,
  userConfigPath,
  writeConfigFile,
  type CrewConfig,
} from "./config";
import {
  lastTitled,
  loadJobs,
  resolveJobModel,
  runJob,
  titleThread,
  VISION_PROMPT,
} from "./jobs";
import { dmModeOf, ensureDmMode, loadDmPrefs, saveDmPrefs, setDmMode } from "./dm-prefs";
import { listAccounts, opencodeEnvs } from "./accounts";
import { bindHarness, failing } from "./harness";
import { HttpError } from "./http";
import { loadHumans, maySee, OWNER, type Viewer } from "./humans";
import { loadMcp, parseMcpBody, saveMcp, type McpFile, type McpServer } from "./mcp";
import { collectMcpSessions, type McpRpc } from "./mcp-client";
import { newOfficeKey } from "./office-key";
import { agree, agreedBefore, agreedRules, isAgreed, NOT_AGREED, ownChange, OwnWorkspace, waiting } from "./project-trust";
import {
  healthProviders,
  listAllProviderModels,
  listProviderCards,
  loadProviders,
  parseHarness,
  parseProvidersBody,
  saveProviders,
} from "./providers";
import { browserProfile, hidingTools, maskMcp, secretsAt, ownEnv, unmaskMcp } from "./secrets";
import { asUpdateUrl, checkCrewUpdate, effectiveUpdateFeed, type FetchFn } from "./update";
import { installUpdate } from "./update-install";
import { CREW_VERSION } from "./version";

/** The office opens without a key, because its Settings are where you add one. */
const NO_KEY = "No API key yet. Add one in Settings, under Providers.";

export type Host = {
  cwd: string;
  home: string;
  env: NodeJS.ProcessEnv;
  /** Opens this office over HTTP. New at each start (ADR-0077). */
  key: string;
  workspace: FsWorkspace;
  store: JsonlEventStore;
  /** One for the office, so that turns in different threads know of each other. */
  disk: FolderWatch;
  tools: Tool[];
  /** Commands run in a sandbox. Not every system has one (ADR-0087). */
  sandboxed: boolean;
  model: string;
  fallbackModel?: string;
  cfg: ReturnType<typeof mergeConfig>;
  /** What the owner typed in Settings. Until Crew ends it counts more than the environment and the files. */
  typed: Pick<CrewConfig, "apiKey" | "baseUrl">;
  provider: Provider;
  live: boolean;
  /** False only for an injected provider that did not opt in, so unit tests never wait for a person. */
  asksHuman: boolean;
  grokRun?: HarnessRunner;
  harnessRun?: HarnessRunner;
  mcpConnect?: (server: McpServer) => McpRpc;
  onHumanDm?: (row: { humanId: string; text: string; threadId: string }) => Promise<void>;
  /** The jobs that are going on. You and an invited person can each have one. */
  jobs: Set<Job>;
  /** Asks waiting for a person, by id. People work in parallel, so there can be several. */
  asks: Map<string, PendingAsk>;
};

export type CatalogModel = {
  id: string;
  name: string;
  description: string;
  contextLength: number;
  prompt: string;
  completion: string;
  modality: string;
};

export type AskDecision = "allow" | "deny" | "always";

export type OnAsk = (
  botId: string,
  tool: string,
  args: Record<string, unknown>,
  askId: string,
) => void;

/** A message, and all the turns that it wakes. */
type Job = {
  stop: AbortController;
  /** The invited person who started it. Undefined is the owner. */
  humanId?: string;
};

type PendingAsk = {
  botId: string;
  thread: ThreadRef;
  /** Stop denies only the questions of the job it stops. */
  job: Job;
  tool: string;
  args: Record<string, unknown>;
  resolve: (decision: AskDecision) => void;
};

function providerFor({ apiKey, baseUrl }: Host["cfg"]): Provider {
  return apiKey ? new OpenAICompatProvider({ apiKey, baseUrl }) : failing(NO_KEY);
}

export function createHost(input: {
  cwd: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  provider?: Provider;
  asksHuman?: boolean;
  tools?: Tool[];
  grokRun?: HarnessRunner;
  harnessRun?: HarnessRunner;
  mcpConnect?: (server: McpServer) => McpRpc;
}): Host {
  const cwd = input.cwd;
  const home = input.home ?? defaultHome();
  const env = ownEnv(cwd, input.env);
  const cfg = mergeConfig({ cwd, home, env, agreed: isAgreed({ cwd, home }) });
  const workspace = new OwnWorkspace({ cwd, home });
  const store = new JsonlEventStore(join(cwd, ".crew", "logs"));
  rmSync(join(cwd, ".crew", "harness-mcp.json"), { force: true }); // with secrets, from 0.18 and older
  const sandbox = input.tools ? undefined : commandSandbox({ home });
  const tools = input.tools ?? nativeTools({ browser: lazyPlaywrightBrowser(browserProfile({ cwd, home })), sandbox });
  const model = cfg.model ?? "z-ai/glm-5.3-flash";
  const provider = input.provider ?? providerFor(cfg);
  return {
    cwd,
    home,
    env,
    key: newOfficeKey(),
    workspace,
    store,
    disk: new FolderWatch(cwd),
    tools,
    sandboxed: Boolean(sandbox),
    model,
    fallbackModel: cfg.fallbackModel,
    cfg,
    typed: {},
    provider,
    live: !input.provider,
    asksHuman: input.asksHuman ?? !input.provider,
    jobs: new Set(),
    asks: new Map(),
    grokRun: input.grokRun,
    harnessRun: input.harnessRun ?? input.grokRun,
    mcpConnect: input.mcpConnect,
  };
}

/** What a project decides only once the owner agreed. Read again, because the OK can come from a terminal. */
function takeAgreedConfig(host: Host): void {
  const { baseUrl, apiKey, defaultPermissionMode } = mergeConfig({ ...host, agreed: true });
  Object.assign(host.cfg, { baseUrl, apiKey, defaultPermissionMode }, host.typed);
  if (host.live) host.provider = providerFor(host.cfg);
}

/** Throws while the project asks for something that the owner has not agreed to (ADR-0078). */
export function mustBeAgreed(host: Host): void {
  if (waiting(host).length) throw new HttpError(403, NOT_AGREED);
  takeAgreedConfig(host);
}

/** What the owner has just read and agreed to. */
export function agreeTo(host: Host, ids: string[]) {
  agree(host, ids);
  const powers = waiting(host);
  if (!powers.length) takeAgreedConfig(host);
  return { powers };
}

async function withMcpTools<T>(host: Host, job: Job, fn: (tools: Tool[]) => Promise<T>): Promise<T> {
  const mcp = await collectMcpSessions({
    servers: loadMcp(host.cwd).servers,
    cwd: host.cwd,
    signal: job.stop.signal,
    connect: host.mcpConnect,
  });
  try {
    return await fn(hidingTools([...host.tools, ...mcp.tools], secretsAt(host)));
  } finally {
    await mcp.close();
  }
}

export function getMcp(host: Host): McpFile {
  return maskMcp(loadMcp(host.cwd));
}

export function putMcp(host: Host, body: unknown): McpFile {
  return maskMcp(saveMcp(host.cwd, unmaskMcp(parseMcpBody(body), loadMcp(host.cwd))));
}

export async function listMcpTools(host: Host) {
  mustBeAgreed(host);
  const mcp = await collectMcpSessions({
    servers: loadMcp(host.cwd).servers,
    cwd: host.cwd,
    connect: host.mcpConnect,
  });
  try {
    return {
      tools: mcp.tools.map((t) => ({
        name: t.name,
        description: t.description,
      })),
    };
  } finally {
    await mcp.close();
  }
}

export function clock() {
  return {
    nextId: () => `evt_${crypto.randomUUID()}`,
    now: () => new Date().toISOString(),
  };
}

function party(token: string, humanId?: string) {
  if (token === "human" || token === "you") return humanAuthor(humanId);
  return { kind: "bot" as const, botId: token };
}

export const MODEL_PRESETS = [
  "z-ai/glm-5.3-flash",
  "z-ai/glm-5.2:free",
  "x-ai/grok-4",
  "x-ai/grok-3",
  "anthropic/claude-sonnet-4",
  "anthropic/claude-3.7-sonnet",
  "openai/gpt-4o",
  "openai/gpt-4o-mini",
  "google/gemini-2.5-pro",
  "google/gemini-2.5-flash",
  "google/gemma-4-31b-it:free",
  "deepseek/deepseek-chat",
  "qwen/qwen3-235b-a22b",
];

function allowedList(host: Host): string[] {
  const listed = host.cfg.allowedModels?.filter(Boolean) ?? [];
  if (listed.length) return [...new Set(listed)];
  return [...new Set([host.model, ...MODEL_PRESETS])];
}

/** "you", or the id of the other person. */
function humanName(author: { kind?: string; humanId?: string }, me: Viewer): string {
  const id = humanIdOf(author);
  return id === me.id ? "you" : id;
}

function postedCounts(host: Host, sees: (thread: ThreadRef) => boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const thread of host.store.listThreads().filter(sees)) {
    out[`${thread.kind}:${thread.id}`] = host.store
      .read(thread)
      .filter((e) => e.type === "message.posted").length;
  }
  return out;
}

/** The questions nobody has answered yet, so any window can show them, also after a reload. */
function pendingAsks(host: Host, sees: (thread: ThreadRef) => boolean) {
  const { humans } = loadHumans(host.cwd);
  const open = [...host.asks].filter(([, ask]) => sees(ask.thread));
  return open.map(([id, { botId, tool, args, thread, job }]) => ({
    id,
    kind: thread.kind,
    threadId: thread.id,
    botId,
    tool,
    args: visibleArgs(args),
    /** The invited person whose job it is. */
    by: humans.find((human) => human.id === job.humanId)?.handle ?? job.humanId,
  }));
}

export function watchPayload(host: Host, me: Viewer = OWNER) {
  const snap = roomView(host, me);
  return {
    ...(me.owner ? { powers: waiting(host).map((power) => power.id) } : {}),
    posted: snap.posted,
    asks: snap.asks.map((ask) => ask.id),
    dms: snap.dms.map((d) => ({ id: d.id, posted: d.posted, lastTs: d.lastTs })),
    botIds: snap.bots.map((b) => b.id),
    channelIds: snap.channels.map((c) => c.id),
  };
}

export async function compactThread(host: Host, kind: "channel" | "dm", id: string) {
  if (!id) throw new Error("id required");
  const jobs = loadJobs(host);
  const model = resolveJobModel(host, "compact", jobs.compact) ?? host.model;
  const botId = jobs.compact.botId;
  const soul = botId ? host.workspace.getBot(botId)?.soul : undefined;
  const event = await summarizeThread({
    store: host.store,
    thread: { kind, id },
    provider: host.provider,
    model,
    clock: clock(),
    botId,
    soul,
  });
  return {
    ok: true as const,
    summary: String(event.payload.text ?? ""),
    keptFrom: String(event.payload.keptFrom ?? ""),
    model: String(event.payload.model ?? ""),
  };
}

export function compactStatus(host: Host, kind: "channel" | "dm", id: string) {
  if (!id) throw new Error("id required");
  const events = host.store.read({ kind, id });
  const summary = lastSummary(events);
  const compacted = lastCompact(events);
  const times = [summary?.ts, compacted?.ts].filter((t): t is string => Boolean(t));
  times.sort();
  return {
    posted: events.filter((e) => e.type === "message.posted").length,
    keep: HISTORY_KEEP,
    hasSummary: Boolean(summary),
    lastCompactAt: times.at(-1) ?? null,
  };
}

/** What the owner's page starts from: the office, and its settings. */
export function snapshot(host: Host) {
  return {
    ...roomView(host, OWNER),
    powers: waiting(host),
    agreedBefore: agreedBefore(host),
    updateUrl: host.cfg.updateUrl ?? "",
    autoUpdate: host.cfg.autoUpdate !== false,
    model: host.model,
    fallbackModel: host.fallbackModel ?? "",
    models: allowedList(host),
    key: host.cfg.apiKey ? maskKey(host.cfg.apiKey) : "",
    keySet: Boolean(host.cfg.apiKey),
    cwd: host.cwd,
    baseUrl: host.cfg.baseUrl ?? "",
    defaultPermissionMode: host.cfg.defaultPermissionMode ?? "auto-accept",
    autoCompact: host.cfg.autoCompact !== false,
    reviewerModel: host.cfg.reviewerModel ?? "",
    defaultHarness: host.cfg.defaultHarness ?? null,
    defaultHarnessModel: host.cfg.defaultHarnessModel ?? null,
    providers: loadProviders(host.cwd),
    providerCards: listProviderCards(host.cwd),
    accounts: listAccounts(host.home),
    mcp: getMcp(host),
  };
}

/** The rooms, the people, and the threads that this person may see. All that a guest gets. */
export function roomView(host: Host, me: Viewer) {
  const sees = (thread: ThreadRef) => maySee(me, thread);
  return {
    version: CREW_VERSION,
    me,
    keep: HISTORY_KEEP,
    posted: postedCounts(host, sees),
    asks: pendingAsks(host, sees),
    channels: host.workspace.listChannels().map((ch) => ({
      id: ch.id,
      title: ch.title ?? ch.id,
      icon: ch.icon ?? "#",
      leadBotId: ch.leadBotId ?? null,
      memberBotIds: ch.memberBotIds,
      permissionMode: me.owner ? ch.permissionMode : GUEST_MODE,
      brief: firstLine(ch.context),
    })),
    bots: host.workspace.listBots().map((b) => ({
      id: b.id,
      name: b.name,
      model: b.model ?? null,
      fallbackModel: b.fallbackModel ?? null,
      icon: b.icon ?? null,
      harness: b.harness ?? null,
      harnessModel: b.harnessModel ?? null,
      effort: b.effort ?? null,
      role: firstLine(writtenSoul(b)),
    })),
    dms: (() => {
      const prefs = loadDmPrefs(host.cwd);
      const gone = new Set(prefs.deleted);
      const archived = new Set(prefs.archived);
      return host.store
        .listThreads()
        .filter((t) => t.kind === "dm" && !gone.has(t.id) && sees(t))
        .map((t) => {
          const events = host.store.read(t);
          const last = [...events].reverse().find((e) => e.type === "message.posted");
          const first = events.find((e) => e.type === "message.posted");
          const titled = lastTitled(events);
          const author = last?.payload.author as { kind?: string; botId?: string; humanId?: string } | undefined;
          const parsed = parseDmThreadId(t.id);
          const mine = isDmOf(me.id, t.id);
          const raw = String(first?.payload.text ?? "").replace(/\s+/g, " ").trim();
          const gist = raw ? (raw.length > 42 ? `${raw.slice(0, 40)}…` : raw) : "New chat";
          const titledName = String(titled?.payload.title ?? "").trim();
          const title = titledName || gist;
          return {
            id: t.id,
            withHuman: mine,
            a: mine ? "you" : parsed.left,
            b: parsed.right,
            peerId: mine ? parsed.right : parsed.pair,
            conv: parsed.conv,
            title,
            description: String(titled?.payload.description ?? ""),
            lastText: String(last?.payload.text ?? ""),
            lastWho: author?.kind === "human" ? humanName(author, me) : author?.botId ?? null,
            lastTs: last?.ts ?? events[events.length - 1]?.ts ?? "",
            posted: events.filter((e) => e.type === "message.posted").length,
            archived: archived.has(t.id),
            permissionMode: me.owner ? dmModeOf(prefs, t.id, host.cfg.defaultPermissionMode) : GUEST_MODE,
          };
        })
        .sort((x, y) => String(y.lastTs).localeCompare(String(x.lastTs)));
    })(),
  };
}

export function shotPathFromOutput(output: string): string | undefined {
  const m = String(output ?? "").match(/\.crew\/browser\/shots\/[A-Za-z0-9._-]+\.png/);
  return m?.[0];
}

export function shotFile(cwd: string, rel: string): string | undefined {
  const raw = String(rel ?? "").replaceAll("\\", "/").trim();
  if (!/^\.crew\/browser\/shots\/[A-Za-z0-9._-]+\.png$/.test(raw)) return undefined;
  return resolve(cwd, ...raw.split("/"));
}

/** What only a replay needs: when a turn began and ended, and how a question was answered. */
function replayRow(event: CrewEvent, next?: CrewEvent) {
  const { ts, payload } = event;
  const botId = String(payload.botId ?? "");
  if (event.type === "bot.turn.started") return { type: "start" as const, ts, botId };
  if (event.type === "bot.turn.completed") return { type: "end" as const, ts, botId };
  if (event.type !== "permission.asked") return null;
  return {
    type: "ask" as const,
    ts,
    botId,
    tool: String(payload.name ?? ""),
    args: (payload.args ?? {}) as Record<string, unknown>,
    // the engine writes the answer right after the question
    allowed: next?.type === "permission.resolved" && next.payload.decision === "allow",
    reviewer: Boolean(payload.reviewer),
  };
}

export function readThread(
  host: Host,
  kind: "channel" | "dm",
  id: string,
  flags: { thinking: boolean; verbose: boolean; replay?: boolean },
  me: Viewer = OWNER,
) {
  const events = host.store.read({ kind, id });
  const undone = new Set(events.filter((e) => e.type === "turn.undone").map((e) => e.payload.receiptId));
  return events
    .map((event, i) => {
      if (flags.replay) {
        const row = replayRow(event, events[i + 1]);
        if (row) return row;
      }
      if (event.type === "message.posted") {
        const author = event.payload.author as { kind?: string; botId?: string; humanId?: string };
        const human = author?.kind === "human" ? humanName(author, me) : undefined;
        return {
          type: "message" as const,
          ts: event.ts,
          who: human === "you" ? human : `@${human ?? author?.botId ?? "bot"}`,
          botId: author?.botId ?? null,
          text: String(event.payload.text ?? ""),
        };
      }
      if (event.type === "assistant.reasoning" && flags.thinking) {
        return {
          type: "thinking" as const,
          ts: event.ts,
          botId: String(event.payload.botId ?? ""),
          text: String(event.payload.text ?? ""),
        };
      }
      if (event.type === "tool.requested" && flags.verbose) {
        return {
          type: "tool" as const,
          ts: event.ts,
          botId: String(event.payload.botId ?? ""),
          name: String(event.payload.name ?? ""),
          args: (event.payload.args as Record<string, unknown>) ?? {},
        };
      }
      if (event.type === "tool.completed" && flags.verbose) {
        const name = String(event.payload.name ?? "");
        const output = String(event.payload.output ?? "");
        const shot = /browser_screenshot/i.test(name) ? shotPathFromOutput(output) : undefined;
        if (!shot) return null;
        return {
          type: "tool" as const,
          ts: event.ts,
          botId: String(event.payload.botId ?? ""),
          name: String(event.payload.name ?? ""),
          args: {},
          output,
          shot,
        };
      }
      if (event.type === "turn.receipt") {
        const { botId, files, failed, commands } = event.payload as { botId: string } & TurnReceipt;
        const { usage, disk, privateMessage } = event.payload as TurnReceipt;
        return {
          type: "receipt" as const,
          id: event.id,
          ts: event.ts,
          botId,
          files,
          failed,
          commands,
          ...(usage ? { usage } : {}),
          ...(disk ? { disk } : {}),
          ...(privateMessage ? { privateMessage } : {}),
          undone: undone.has(event.id),
        };
      }
      if (event.type === "error") {
        return {
          type: "error" as const,
          ts: event.ts,
          botId: String(event.payload.botId ?? ""),
          text: shortenChatError(String(event.payload.message ?? "")),
        };
      }
      if (event.type === "handoff.held") {
        return {
          type: "held" as const,
          ts: event.ts,
          text: String(event.payload.text ?? ""),
          waiting: Array.isArray(event.payload.waiting)
            ? event.payload.waiting.map((id) => String(id))
            : [],
        };
      }
      if (event.type === "mention.ignored") {
        return {
          type: "ignored" as const,
          ts: event.ts,
          text: String(event.payload.text ?? ""),
          ignored: Array.isArray(event.payload.ignored)
            ? event.payload.ignored.map((id) => String(id))
            : [],
        };
      }
      return null;
    })
    .filter(Boolean);
}

function harnessBind(host: Host, job: Job, botId: string, mode: CrewPermissionMode) {
  const bot = host.workspace.getBot(botId);
  const own = Boolean(bot?.harness);
  return bindHarness({
    cwd: host.cwd,
    home: host.home,
    env: host.env,
    harness: own ? bot?.harness : host.cfg.defaultHarness,
    harnessModel: own ? bot?.harnessModel : host.cfg.defaultHarnessModel,
    account: own ? bot?.harnessAccount : null,
    mode,
    run: host.harnessRun ?? host.grokRun,
    signal: job.stop.signal,
  });
}

function waitForHuman(
  host: Host,
  job: Job,
  thread: ThreadRef,
  botId: string,
  tool: string,
  args: Record<string, unknown>,
  onAsk?: OnAsk,
): Promise<AskDecision> {
  const askId = crypto.randomUUID();
  return new Promise((resolve) => {
    host.asks.set(askId, { botId, tool, args, thread, job, resolve });
    onAsk?.(botId, tool, visibleArgs(args), askId);
  });
}

function askIn(host: Host, job: Job, thread: ThreadRef, onAsk?: OnAsk): AskFn {
  return async ({ tool, args, botId }) => {
    if (job.stop.signal.aborted) return "deny";
    if (!host.asksHuman) return "allow";
    if (matchesAlways(agreedRules(host), tool, args)) return "allow";
    return await waitForHuman(host, job, thread, botId ?? "", tool, args, onAsk);
  };
}

/** What an invited person starts asks the owner first, whatever the mode of the room (ADR-0082). */
const GUEST_MODE: PermissionMode = "supervised";

/** Does one job. What happens to it leaves the other jobs alone. */
async function doJob<T>(host: Host, humanId: string | undefined, work: (job: Job) => Promise<T>): Promise<T> {
  mustBeAgreed(host);
  const job: Job = { stop: new AbortController(), humanId };
  host.jobs.add(job);
  try {
    return await work(job);
  } finally {
    host.jobs.delete(job);
  }
}

/** What the turns of a job get, in a room and in a private chat. */
function turnsOf(host: Host, job: Job, thread: ThreadRef, tools: Tool[], onAsk?: OnAsk) {
  return {
    store: host.store,
    workspace: host.workspace,
    provider: host.provider,
    providerForBot: (botId: string, mode: CrewPermissionMode) => harnessBind(host, job, botId, mode),
    permissionModeFor: ({ kind, id }: ThreadRef) => (job.humanId ? GUEST_MODE : resolveThreadMode(host, kind, id)),
    tools,
    model: host.model,
    fallbackModel: host.fallbackModel,
    workspaceRoot: host.cwd,
    ask: askIn(host, job, thread, onAsk),
    ...bindReview(host),
    turnGapMs: 0,
    rateLimitGapMs: host.live ? 8000 : 0,
    shouldStop: () => job.stop.signal.aborted,
    disk: host.disk,
    ...clock(),
  };
}

export async function sayChannel(
  host: Host,
  channelId: string,
  text: string,
  onEvent?: (botId: string, event: ChatEvent) => void,
  onStatus?: (message: string) => void,
  onAsk?: OnAsk,
  humanId?: string,
  onToolDone?: (row: { botId: string; name: string; output: string }) => void,
  onReceipt?: (row: { id: string; botId: string } & TurnReceipt) => void,
) {
  const channel = host.workspace.getChannel(channelId);
  if (!channel) throw new Error(`unknown channel: ${channelId}`);
  const thread: ThreadRef = { kind: "channel", id: channelId };
  return await doJob(host, humanId, (job) =>
    withMcpTools(host, job, (tools) =>
      dispatchChannelPost({
        ...turnsOf(host, job, thread, tools, onAsk),
        onEvent,
        onStatus,
        onToolDone,
        onReceipt,
        channelId,
        text,
        humanId,
        onHumanDm: host.onHumanDm,
      }),
    ),
  );
}

/** A guest stops only what they started. Without `guestId` it is the owner who asks, and everything stops. */
export function stopRun(host: Host, guestId?: string) {
  const jobs = [...host.jobs].filter((job) => !guestId || job.humanId === guestId);
  for (const job of jobs) job.stop.abort();
  for (const [id, ask] of host.asks) {
    if (!jobs.includes(ask.job)) continue;
    host.asks.delete(id);
    ask.resolve("deny");
  }
  return { stopped: jobs.length > 0 };
}

export function resolveAsk(host: Host, decision: string, askId: string) {
  if (decision !== "allow" && decision !== "deny" && decision !== "always") {
    throw new Error("decision must be allow, deny, or always");
  }
  const ask = host.asks.get(askId);
  if (!ask) throw new Error("that request is no longer waiting");
  // What gets remembered is what was asked, not what the client sends back.
  if (decision === "always") rememberAlways(join(host.cwd, ".crew"), ask.tool, ask.args);
  host.asks.delete(askId);
  ask.resolve(decision);
  return { decision };
}

export function listAlways(host: Host) {
  return { rules: loadAlways(join(host.cwd, ".crew")) };
}

export function clearAlways(host: Host) {
  saveAlways(join(host.cwd, ".crew"), []);
  return { rules: [] };
}

export function addAlways(host: Host, tool: string, args: Record<string, unknown>) {
  const kind = tool.trim();
  if (kind !== "apply_patch" && kind !== "shell") {
    throw new Error("tool must be apply_patch or shell");
  }
  if (kind === "apply_patch" && !String(args.path ?? "").trim()) {
    throw new Error("path required");
  }
  if (kind === "shell" && !String(args.command ?? "").trim()) {
    throw new Error("command required");
  }
  const pick =
    kind === "apply_patch"
      ? { path: shortPath(host.cwd, realPlace(host.cwd, String(args.path).trim())) }
      : { command: String(args.command).trim() };
  return { rules: rememberAlways(join(host.cwd, ".crew"), kind, pick) };
}

export function removeAlways(host: Host, tool: string, key: string) {
  if (!tool.trim() || !key.trim()) throw new Error("tool and key required");
  return { rules: removeAlwaysRule(join(host.cwd, ".crew"), tool.trim(), key) };
}

export function createBot(
  host: Host,
  input: { id: string; name: string; soul?: string; icon?: string; channelId?: string },
) {
  const id = input.id.trim();
  assertBotId(id);
  host.workspace.addBot({
    id,
    name: input.name.trim() || id,
    soul: input.soul,
    icon: input.icon,
  });
  const channelId = input.channelId;
  if (channelId) {
    const ch = host.workspace.getChannel(channelId);
    if (ch && !ch.memberBotIds.includes(id)) {
      host.workspace.updateChannel(channelId, {
        memberBotIds: [...ch.memberBotIds, id],
      });
    }
  }
  return botDetail(host, id);
}

export function createChannel(
  host: Host,
  input: {
    id: string;
    title?: string;
    leadBotId?: string;
    memberBotIds?: string[];
    icon?: string;
    permissionMode?: PermissionMode;
    context?: string;
    rules?: string;
    folders?: string[];
  },
) {
  const id = input.id.trim();
  assertSlug(id);
  const bots = host.workspace.listBots().map((b) => b.id);
  const members = input.memberBotIds?.length ? input.memberBotIds : bots;
  const lead = input.leadBotId && members.includes(input.leadBotId) ? input.leadBotId : members[0];
  host.workspace.addChannel({
    id,
    title: input.title?.trim() || id,
    leadBotId: lead,
    memberBotIds: members,
    permissionMode: input.permissionMode ?? host.cfg.defaultPermissionMode ?? "auto-accept",
    icon: input.icon,
    context: input.context,
    rules: input.rules,
    folders: input.folders !== undefined ? sanitizeFolderHints(input.folders, host.cwd) : undefined,
  });
  return channelDetail(host, id);
}

export function removeBot(host: Host, id: string) {
  host.workspace.removeBot(id);
  return { ok: true, id };
}

export function removeChannel(host: Host, id: string) {
  host.workspace.removeChannel(id);
  return { ok: true, id };
}

export function skillDetail(host: Host, botId: string, name: string) {
  const skill = host.workspace.getSkill(botId, name);
  if (!skill) throw new Error(`unknown skill: ${botId}/${name}`);
  return skill;
}

export function fileTouchLabel(args: Record<string, unknown>): string {
  if (typeof args.path === "string" && args.path.trim()) return args.path.trim();
  if (typeof args.command === "string") {
    const cmd = args.command.replace(/\s+/g, " ").trim();
    const file = cmd.match(/(?:^|[\s'"=])([A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,12})\b/);
    if (file?.[1]) return file[1];
    return cmd.length > 64 ? `${cmd.slice(0, 64)}…` : cmd;
  }
  return "";
}

const SNIPPET_MAX_LINES = 20;
/** Tools whose rows are changes. `disk` is a change that a CLI made (ADR-0074). */
const CHANGES = new Set(["apply_patch", "disk"]);

export type DiffRow = {
  path: string;
  botId: string;
  ts: string;
  tool: string;
  snippet?: string;
  /** The human took this change back (ADR-0069). */
  undone?: true;
};

function diffLines(sign: string, text: string): string[] {
  return text === "" ? [] : text.replace(/\n$/, "").split("\n").map((line) => sign + line);
}

function patchSnippet(path: string, patches: { oldText: string; newText: string }[]): string | undefined {
  const body = patches.flatMap(({ oldText, newText }) => {
    if (oldText === newText) return [];
    const lines = [...diffLines("-", oldText), ...diffLines("+", newText)];
    return lines.length ? ["@@", ...lines] : [];
  });
  if (!body.length) return undefined;
  const lines = [`--- a/${path}`, `+++ b/${path}`, ...body];
  if (lines.length > SNIPPET_MAX_LINES) return [...lines.slice(0, SNIPPET_MAX_LINES - 1), "…"].join("\n");
  return lines.join("\n");
}

/** The file that an event read or changed, if it is about one. */
function fileTouch(event: CrewEvent): { path: string; tool: string; snippet?: string } | undefined {
  if (event.type === "file.changed") {
    const { path, patches } = event.payload as ChangedFile;
    return { path, tool: "disk", snippet: patchSnippet(path, patches ?? []) };
  }
  if (event.type !== "tool.requested") return undefined;
  const tool = String(event.payload.name ?? "");
  const args = (event.payload.args ?? {}) as Record<string, unknown>;
  const path = fileTouchLabel(args);
  if (!path) return undefined;
  const { old_text, new_text } = args;
  if (tool !== "apply_patch" || typeof old_text !== "string" || typeof new_text !== "string") return { path, tool };
  return { path, tool, snippet: patchSnippet(path, [{ oldText: old_text, newText: new_text }]) };
}

export function threadDiff(host: Host, kind: "channel" | "dm", id: string): DiffRow[] {
  const events = host.store.read({ kind, id });
  const out: DiffRow[] = [];
  const index = new Map<string, number>();
  /** The receipt of the turn that made each row, once the turn is over. */
  const turnOf = new Map<DiffRow, string>();
  for (const event of events) {
    if (event.type === "turn.receipt") {
      for (const row of out) {
        if (row.botId === event.payload.botId && !turnOf.has(row)) turnOf.set(row, event.id);
      }
    }
    if (event.type === "turn.undone") {
      for (const row of out) {
        if (CHANGES.has(row.tool) && turnOf.get(row) === event.payload.receiptId) row.undone = true;
      }
    }
    const touch = fileTouch(event);
    if (!touch) continue;
    const { path, tool, snippet } = touch;
    const at = index.get(path);
    if (at !== undefined) {
      if (snippet === undefined && tool !== "disk") continue;
      const row = out[at]!;
      row.tool = tool;
      row.botId = String(event.payload.botId ?? "");
      row.ts = event.ts;
      if (snippet === undefined) delete row.snippet;
      else row.snippet = snippet;
      delete row.undone;
      turnOf.delete(row);
      continue;
    }
    index.set(path, out.length);
    const row: DiffRow = {
      path,
      botId: String(event.payload.botId ?? ""),
      ts: event.ts,
      tool,
    };
    if (snippet !== undefined) row.snippet = snippet;
    out.push(row);
  }
  return out;
}

export async function sendDm(
  host: Host,
  from: string,
  to: string,
  text: string,
  threadId?: string,
  onEvent?: (botId: string, event: ChatEvent) => void,
  onStatus?: (message: string) => void,
  onAsk?: OnAsk,
  humanId?: string,
  onToolDone?: (row: { botId: string; name: string; output: string }) => void,
  onReceipt?: (row: { id: string; botId: string } & TurnReceipt) => void,
) {
  const fromParty = party(from, from === "human" || from === "you" ? humanId : undefined);
  const toParty = party(to, to === "human" || to === "you" ? humanId : undefined);
  const tid = threadId?.trim() || dmThreadId(fromParty, toParty);
  const thread: ThreadRef = { kind: "dm", id: tid };
  const result = await doJob(host, humanId, (job) => {
    if (!host.store.read(thread).length) rememberDmMode(host, tid);
    return withMcpTools(host, job, (tools) =>
      dispatchDm({
        ...turnsOf(host, job, thread, tools, onAsk),
        onEvent,
        onStatus,
        onToolDone,
        onReceipt,
        from: fromParty,
        to: toParty,
        text,
        threadId: threadId || undefined,
      }),
    );
  });
  if (from === "human") {
    try {
      const parsed = parseDmThreadId(result.threadId);
      if (parsed.withHuman) {
        await titleThread(host, { kind: "dm", id: result.threadId }, { botId: parsed.right });
      }
    } catch {
      /* title is best-effort; the DM already posted */
    }
  }
  return result;
}

export async function regenerateTitle(host: Host, kind: "channel" | "dm", id: string) {
  if (!id) throw new Error("id required");
  const parsed = kind === "dm" ? parseDmThreadId(id) : null;
  const event = await titleThread(
    host,
    { kind, id },
    { force: true, botId: parsed?.withHuman ? parsed.right : undefined },
  );
  return {
    ok: true as const,
    title: String(event.payload.title ?? ""),
    description: String(event.payload.description ?? ""),
    model: String(event.payload.model ?? ""),
  };
}

export function openDmChat(host: Host, to: string, humanId?: string) {
  assertBotId(to);
  if (!host.workspace.getBot(to)) throw new Error(`unknown bot: ${to}`);
  const human = humanAuthor(humanId);
  const conv = `t${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  assertSlug(conv);
  const id = `${dmThreadId(human, { kind: "bot", botId: to })}__${conv}`;
  rememberDmMode(host, id);
  const { nextId, now } = clock();
  host.store.append({
    v: 1,
    id: nextId(),
    ts: now(),
    thread: { kind: "dm", id },
    type: "dm.opened",
    parent: null,
    payload: {
      participants: [human, { kind: "bot", botId: to }],
    },
  });
  return { id };
}

export function setMode(host: Host, channelId: string, mode: string) {
  if (!isPermissionMode(mode)) throw new Error("unknown mode");
  const id = channelId.trim();
  if (host.workspace.getChannel(id)) {
    host.workspace.setChannelMode(id, mode);
    return { mode, kind: "channel" as const, id };
  }
  saveDmPrefs(host.cwd, setDmMode(loadDmPrefs(host.cwd), id, mode));
  return { mode, kind: "dm" as const, id };
}

export function resolveThreadMode(host: Host, kind: "channel" | "dm", id: string): PermissionMode {
  if (kind === "channel") {
    return (host.workspace.getChannel(id)?.permissionMode as PermissionMode) || "auto-accept";
  }
  return dmModeOf(loadDmPrefs(host.cwd), id, host.cfg.defaultPermissionMode);
}

async function collectReviewText(
  provider: Provider,
  model: string,
  tool: string,
  args: Record<string, unknown>,
): Promise<string> {
  let text = "";
  for await (const ev of provider.complete({
    model,
    messages: [
      {
        role: "system",
        content:
          "You are Crew's permission reviewer. Reply with one word: ALLOW, DENY, or ASK. ALLOW only if the tool is in-workspace, reversible, and on-task. DENY secrets or destructive. ASK if unsure. Never reply YES.",
      },
      { role: "user", content: `tool=${tool}\n${JSON.stringify(args)}` },
    ],
  })) {
    if (ev.type === "text-delta") text += ev.text;
  }
  return text;
}

function bindReview(host: Host): { hasReviewer: boolean; review?: ReviewFn } {
  const model = (host.cfg.reviewerModel ?? "").trim();
  if (!model) return { hasReviewer: false };
  return {
    hasReviewer: true,
    review: async ({ tool, args }) => {
      try {
        return parseReviewerVerdict(await collectReviewText(host.provider, model, tool, args));
      } catch {
        return "ask";
      }
    },
  };
}

/** A new chat keeps the mode that new chats had when it began. */
function rememberDmMode(host: Host, id: string): void {
  const mode = host.cfg.defaultPermissionMode ?? "auto-accept";
  ownChange(host, () => saveDmPrefs(host.cwd, ensureDmMode(loadDmPrefs(host.cwd), id, mode)));
}

export function firstLine(context?: string): string {
  const line =
    (context ?? "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean) ?? "";
  if (line.length <= 80) return line;
  return `${line.slice(0, 77)}…`;
}

export function channelDetail(host: Host, id: string) {
  const ch = host.workspace.getChannel(id);
  if (!ch) throw new Error(`unknown channel: ${id}`);
  return {
    id: ch.id,
    title: ch.title ?? ch.id,
    icon: ch.icon ?? "#",
    leadBotId: ch.leadBotId ?? null,
    memberBotIds: ch.memberBotIds,
    permissionMode: ch.permissionMode,
    rules: ch.rules ?? "",
    context: ch.context ?? "",
    folders: ch.folders ?? [],
  };
}

export function botDetail(host: Host, id: string) {
  const bot = host.workspace.getBot(id);
  if (!bot) throw new Error(`unknown bot: ${id}`);
  return {
    id: bot.id,
    name: bot.name,
    icon: bot.icon ?? "",
    model: bot.model ?? "",
    soul: bot.soul ?? "",
    standingOrders: bot.standingOrders ?? "",
    skills: bot.skills ?? [],
    fallbackModel: bot.fallbackModel ?? "",
    titleModel: bot.titleModel ?? "",
    harness: bot.harness ?? null,
    harnessModel: bot.harnessModel ?? null,
    harnessAccount: bot.harnessAccount ?? null,
    effort: bot.effort ?? "",
  };
}

function priceLabel(raw: string | undefined): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return "free";
  const perM = n * 1e6;
  if (perM < 0.01) return `$${perM.toFixed(4)}/M`;
  return `$${perM.toFixed(2)}/M`;
}

let catalogCache: { at: number; models: CatalogModel[] } = { at: 0, models: [] };

export function resetCatalogCache() {
  catalogCache = { at: 0, models: [] };
}

export async function listCatalog(
  host: Host,
  query = "",
  fetchImpl: FetchFn = fetch,
): Promise<CatalogModel[]> {
  const now = Date.now();
  if (!catalogCache.models.length || now - catalogCache.at > 10 * 60 * 1000) {
    const key = host.cfg.apiKey;
    if (!key) throw new Error("no API key");
    const base = (host.cfg.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/models`, {
      headers: {
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": "https://crew.local",
        "X-Title": "Crew",
      },
    });
    if (!res.ok) throw new Error(`openrouter models: ${res.status}`);
    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        description?: string;
        context_length?: number;
        pricing?: { prompt?: string; completion?: string };
        architecture?: { modality?: string };
      }>;
    };
    catalogCache = {
      at: now,
      models: (json.data ?? [])
        .filter((row) => row.id)
        .map((row) => ({
          id: String(row.id),
          name: String(row.name ?? row.id),
          description: String(row.description ?? ""),
          contextLength: Number(row.context_length ?? 0),
          prompt: priceLabel(row.pricing?.prompt),
          completion: priceLabel(row.pricing?.completion),
          modality: String(row.architecture?.modality ?? "text"),
        })),
    };
  }
  const q = query.trim().toLowerCase();
  const list = q
    ? catalogCache.models.filter(
        (m) =>
          m.id.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q),
      )
    : catalogCache.models;
  return list.slice(0, 80);
}

export function setApiKey(host: Host, key: string) {
  const id = key.trim();
  if (!id) throw new Error("key required");
  host.cfg.apiKey = host.typed.apiKey = id;
  writeConfigFile(userConfigPath(host.home), { apiKey: id });
  if (host.live) host.provider = providerFor(host.cfg);
  catalogCache = { at: 0, models: [] };
  return { key: maskKey(id), keySet: true };
}

export function setAllowedModels(host: Host, ids: string[]) {
  const allowed = [...new Set(ids.map((s) => s.trim()).filter(Boolean))];
  host.cfg.allowedModels = allowed;
  writeConfigFile(projectConfigPath(host.cwd), { allowedModels: allowed });
  return { models: allowedList(host) };
}

export function setFallbackModel(host: Host, model: string) {
  const id = model.trim();
  host.fallbackModel = id || undefined;
  host.cfg.fallbackModel = id || undefined;
  writeConfigFile(projectConfigPath(host.cwd), { fallbackModel: id || undefined });
  return { fallbackModel: host.fallbackModel ?? "" };
}

export function setModel(
  host: Host,
  model: string,
  extra?: { harness?: string | null; harnessModel?: string | null },
) {
  if (extra?.harness) {
    const harness = parseHarness(extra.harness);
    if (!harness) throw new Error("unknown harness");
    const harnessModel = String(extra.harnessModel ?? "").trim();
    host.cfg.defaultHarness = harness;
    host.cfg.defaultHarnessModel = harnessModel;
    writeConfigFile(projectConfigPath(host.cwd), {
      defaultHarness: harness,
      defaultHarnessModel: harnessModel,
    });
    return { model: host.model, harness, harnessModel };
  }
  const id = model.trim();
  if (!id) throw new Error("model required");
  host.model = id;
  host.cfg.model = id;
  host.cfg.defaultHarness = null;
  host.cfg.defaultHarnessModel = null;
  writeConfigFile(projectConfigPath(host.cwd), {
    model: id,
    defaultHarness: null,
    defaultHarnessModel: null,
  });
  return { model: id, harness: null, harnessModel: "" };
}

export function setBaseUrl(host: Host, baseUrl: string) {
  const id = baseUrl.trim();
  host.cfg.baseUrl = host.typed.baseUrl = id || undefined;
  writeConfigFile(projectConfigPath(host.cwd), { baseUrl: id || undefined });
  if (host.live) host.provider = providerFor(host.cfg);
  catalogCache = { at: 0, models: [] };
  return { baseUrl: host.cfg.baseUrl ?? "" };
}

export function setDefaultPermissionMode(host: Host, mode: string) {
  if (!isPermissionMode(mode)) throw new Error("unknown mode");
  host.cfg.defaultPermissionMode = mode;
  writeConfigFile(projectConfigPath(host.cwd), { defaultPermissionMode: mode });
  return { defaultPermissionMode: mode };
}

export function setAutoCompact(host: Host, on: boolean) {
  host.cfg.autoCompact = on;
  writeConfigFile(projectConfigPath(host.cwd), { autoCompact: on });
  return { autoCompact: on };
}

export function setReviewerModel(host: Host, model: string) {
  const id = model.trim();
  host.cfg.reviewerModel = id;
  writeConfigFile(projectConfigPath(host.cwd), { reviewerModel: id || undefined });
  return { reviewerModel: id };
}

export function setUpdateUrl(host: Host, raw: string) {
  const trimmed = String(raw ?? "").trim();
  const url = asUpdateUrl(trimmed);
  if (trimmed && !url) throw new Error("update url must be https (http only on localhost)");
  host.cfg.updateUrl = url || undefined;
  writeConfigFile(userConfigPath(host.home), { updateUrl: url });
  return { updateUrl: url };
}

export function setAutoUpdate(host: Host, raw: unknown) {
  const on = raw !== false;
  host.cfg.autoUpdate = on;
  writeConfigFile(userConfigPath(host.home), { autoUpdate: on });
  return { autoUpdate: on };
}

export function checkHostUpdate(host: Host, fetchImpl: FetchFn = fetch) {
  return checkCrewUpdate({
    current: CREW_VERSION,
    updateUrl: effectiveUpdateFeed(host.cfg.autoUpdate, host.cfg.updateUrl),
    fetchImpl,
  });
}

export async function installHostUpdate(host: Host) {
  return installUpdate(await checkHostUpdate(host));
}

export function getProviders(host: Host) {
  return loadProviders(host.cwd);
}

export function putProviders(host: Host, body: Record<string, unknown>) {
  return saveProviders(host.cwd, parseProvidersBody(body));
}

export async function checkProviders(host: Host) {
  mustBeAgreed(host);
  return { cards: await healthProviders(host.cwd) };
}

export async function listProviderModels(host: Host) {
  mustBeAgreed(host);
  return listAllProviderModels(host.cwd, allowedList(host), opencodeEnvs(host.home, host.env));
}

export { parseHarness };

const ATTACH_MAX = 8 * 1024 * 1024;
const ATTACH_COUNT = 32;

function inboxRel(raw: string): string {
  const n = raw.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!n) throw new Error("path required");
  const parts = n.split("/").filter(Boolean);
  if (!parts.length || parts.some((p) => p === "." || p === "..")) {
    throw new Error("bad path");
  }
  const rel = ["inbox", ...parts.map((p) => p.replace(/[^\w.\-]+/g, "_"))].join("/");
  if (isDeniedPath(`/${rel}`)) throw new Error("that path is blocked");
  return rel.replaceAll("/.", "/_"); // a `.git` in there could start programs
}

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

export async function attachFiles(
  host: Host,
  files: { path: string; content: string }[],
): Promise<{ paths: string[]; captions: Record<string, string> }> {
  if (!Array.isArray(files) || !files.length) throw new Error("files required");
  if (files.length > ATTACH_COUNT) throw new Error(`max ${ATTACH_COUNT} files`);
  const root = resolve(host.cwd);
  const paths: string[] = [];
  for (const f of files) {
    const rel = inboxRel(String(f.path ?? ""));
    const buf = Buffer.from(String(f.content ?? ""), "base64");
    if (buf.length > ATTACH_MAX) throw new Error(`${rel} is too large`);
    const place = realPlace(root, rel);
    const name = relative(root, place).replaceAll("\\", "/");
    if (name.toLowerCase() !== rel.toLowerCase()) throw new Error(`${rel} is a link`);
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, buf);
    paths.push(rel);
  }
  const captions: Record<string, string> = {};
  const jobs = loadJobs(host);
  const visionModel = resolveJobModel(host, "vision", jobs.vision);
  if (visionModel) {
    const job = { model: visionModel, botId: jobs.vision.botId };
    for (const rel of paths) {
      if (!IMAGE_EXT.has(extname(rel).toLowerCase())) continue;
      try {
        const caption = await runJob(host, job, VISION_PROMPT, { image: rel });
        if (caption) captions[rel] = caption.replace(/\s+/g, " ").trim();
      } catch {
        /* path-only on vision failure */
      }
    }
  }
  return { paths, captions };
}

const PATH_SKIP_DIR = new Set([
  ".git",
  "node_modules",
  ".crew",
  "dist",
  "build",
  ".superpowers",
]);
const PATH_SKIP_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".exe",
  ".dll",
  ".bin",
  ".woff",
  ".woff2",
  ".zip",
]);

function posixInside(root: string, abs: string): string | null {
  const rel = relative(root, abs);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  return rel.replace(/\\/g, "/");
}

function blockedRel(rel: string): boolean {
  const parts = rel.split("/").filter(Boolean);
  for (const part of parts) {
    if (part === ".ssh" || part === ".env") return true;
    if (PATH_SKIP_DIR.has(part)) return true;
  }
  const base = parts[parts.length - 1] ?? "";
  return base === ".env" || base.startsWith(".env.");
}

export function listPaths(host: Host, q: string): { paths: string[] } {
  const query = String(q ?? "").trim();
  if (!query) return { paths: [] };
  const needle = query.toLowerCase();
  const root = resolve(host.cwd);
  const found: string[] = [];
  const seen = new Set<string>();

  const walk = (dir: string, depth: number) => {
    if (depth > 4) return;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const abs = join(dir, name);
      const listed = posixInside(root, abs);
      if (!listed) continue;
      if (blockedRel(listed)) continue;

      let st;
      try {
        st = lstatSync(abs);
      } catch {
        continue;
      }
      let target = abs;
      if (st.isSymbolicLink()) {
        try {
          target = realpathSync(abs);
        } catch {
          continue;
        }
        try {
          st = lstatSync(target);
        } catch {
          continue;
        }
      }
      const targetRel = posixInside(root, target);
      if (!targetRel || blockedRel(targetRel)) continue;
      if (seen.has(target)) continue;
      if (st.isDirectory()) {
        seen.add(target);
        walk(abs, depth + 1);
        continue;
      }
      if (!st.isFile()) continue;
      seen.add(target);
      const dot = name.lastIndexOf(".");
      if (dot >= 0 && PATH_SKIP_EXT.has(name.slice(dot).toLowerCase())) continue;
      if (listed.toLowerCase().includes(needle)) found.push(listed);
    }
  };

  walk(root, 0);
  found.sort((a, b) => a.length - b.length || a.localeCompare(b));
  return { paths: found.slice(0, 50) };
}

export { dmThreadId };
