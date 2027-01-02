import { createInterface } from "node:readline/promises";
import { readFileSync } from "node:fs";
import { stdin as stdinStream, stdout as stdoutStream } from "node:process";
import { Writable } from "node:stream";
import { join } from "node:path";
import {
  askText,
  dispatchChannelPost,
  dispatchDm,
  dmThreadId,
  type AskFn,
  type Participant,
  type PermissionMode,
  type ChatEvent,
  type CrewEvent,
  type Provider,
  type Tool,
  isPermissionMode,
  matchesAlways,
  parseReviewerVerdict,
  rememberAlways,
  type ReviewFn,
  type ThreadRef,
  visible,
} from "@crew/core";
import { JsonlEventStore } from "@crew/store-jsonl";
import { FolderWatch } from "@crew/workspace-fs";
import { OpenAICompatProvider } from "@crew/provider-openai";
import {
  type CrewPermissionMode,
  type HarnessRunner,
} from "@crew/provider-harness";
import { commandSandbox, lazyPlaywrightBrowser, nativeTools, NO_SANDBOX } from "@crew/tools-native";
import { bindHarness } from "../../web/src/harness";
import { loadMcp, type McpServer } from "../../web/src/mcp";
import { collectMcpSessions, type McpRpc } from "../../web/src/mcp-client";
import { dmModeOf, ensureDmMode, loadDmPrefs, saveDmPrefs, setDmMode } from "../../web/src/dm-prefs";
import {
  defaultHome,
  maskKey,
  mergeConfig,
  projectConfigPath,
  userConfigPath,
  writeConfigFile,
} from "../../web/src/config";
import { parseServerArgv } from "../../web/src/argv";
import { browserProfile, hidingTools, secretsAt, ownEnv } from "../../web/src/secrets";
import type { Power } from "../../web/src/project-powers";
import {
  agree,
  agreedRules,
  HOW_TO_AGREE,
  ownChange,
  OwnWorkspace,
  waiting,
  type Project,
  isAgreed,
} from "../../web/src/project-trust";

function setThreadMode(at: Project, workspace: OwnWorkspace, id: string, mode: PermissionMode): void {
  if (workspace.getChannel(id)) workspace.setChannelMode(id, mode);
  else ownChange(at, () => saveDmPrefs(at.cwd, setDmMode(loadDmPrefs(at.cwd), id, mode)));
}

/** What waits for the owner, each heading once. */
function powerList(powers: Power[]): string {
  const headings = [...new Set(powers.map((power) => power.heading))];
  return headings
    .map((heading) => [heading, ...powers.filter((p) => p.heading === heading).map((p) => `  ${p.text}`)].join("\n"))
    .join("\n");
}

export type Io = {
  cwd: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  writeOut: (s: string) => void;
  writeErr: (s: string) => void;
  readLine?: () => Promise<string | null>;
};

export type ServeOpts = {
  cwd: string;
  port?: number;
  hostname?: string;
  cors?: string;
  publicDir?: string;
};

export type CliDeps = {
  provider?: Provider;
  tools?: Tool[];
  ask?: AskFn;
  model?: string;
  harnessRun?: HarnessRunner;
  mcpConnect?: (server: McpServer) => McpRpc;
  serve?: (opts: ServeOpts) => Promise<{ url?: string } | void>;
};

function crewRoot(cwd: string): string {
  return join(cwd, ".crew");
}

function parseFlags(args: string[]): {
  flags: Record<string, string>;
  positional: string[];
} {
  const flags: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]!;
    if (token.startsWith("--")) {
      flags[token.slice(2)] = args[i + 1] ?? "";
      i += 1;
    } else {
      positional.push(token);
    }
  }
  return { flags, positional };
}

function party(token: string): Participant {
  return token === "human" ? { kind: "human" } : { kind: "bot", botId: token };
}

function clock() {
  return {
    nextId: () => `evt_${crypto.randomUUID()}`,
    now: () => new Date().toISOString(),
  };
}

function wokeLine(woken: string[]): string {
  return `woke: ${woken.length ? woken.join(", ") : "(none)"}\n`;
}

function printThread(
  io: Io,
  events: CrewEvent[],
  flags: { thinking: boolean; verbose: boolean },
): void {
  if (events.length === 0) {
    io.writeOut("(empty)\n");
    return;
  }
  for (const event of events) {
    if (event.type === "message.posted") {
      const author = event.payload.author as { kind?: string; botId?: string };
      const who = author?.kind === "human" ? "you" : `@${author?.botId ?? "bot"}`;
      io.writeOut(`${who}: ${String(event.payload.text ?? "")}\n\n`);
    } else if (event.type === "assistant.reasoning" && flags.thinking) {
      io.writeOut(
        `  [${event.payload.botId} thinking]\n${String(event.payload.text ?? "")}\n\n`,
      );
    } else if (event.type === "error") {
      io.writeErr(
        `ERROR ${event.payload.botId ?? ""}: ${String(event.payload.message ?? "")}\n`,
      );
    } else if (event.type === "tool.requested" && flags.verbose) {
      io.writeOut(`  [${event.payload.botId} tool] ${event.payload.name}\n`);
    }
  }
}

function printReplies(
  io: Io,
  replies: { botId: string; text: string; error?: string }[],
): void {
  for (const reply of replies) {
    if (reply.error) {
      io.writeErr(`${reply.botId} ERROR: ${reply.error}\n`);
      continue;
    }
    if (!reply.text.trim()) {
      io.writeErr(`${reply.botId} ERROR: empty reply (model returned no text)\n`);
      continue;
    }
    io.writeOut(`${reply.botId}: ${reply.text}\n`);
  }
}

function liveIo(io: Io, flags: { thinking: boolean; verbose: boolean }) {
  const started = new Set<string>();
  const thinking = new Set<string>();
  return {
    onStatus(message: string) {
      io.writeOut(`→ ${message}\n`);
    },
    onEvent(botId: string, event: ChatEvent) {
      if (event.type === "reasoning-delta") {
        if (!flags.thinking) return;
        if (!thinking.has(botId)) {
          io.writeOut(`  [${botId} thinking] `);
          thinking.add(botId);
        }
        io.writeOut(event.text);
        return;
      }
      if (event.type === "text-delta") {
        if (thinking.has(botId)) {
          io.writeOut("\n");
          thinking.delete(botId);
        }
        if (!started.has(botId)) {
          io.writeOut(`${botId}: `);
          started.add(botId);
        }
        io.writeOut(event.text);
        return;
      }
      if (event.type === "tool-call") {
        if (flags.verbose) io.writeOut(`\n  [${botId} tool] ${event.name}\n`);
        return;
      }
      if (event.type === "error") {
        io.writeErr(`\n${botId} ERROR: ${event.message}\n`);
        return;
      }
      if (event.type === "done") {
        if (thinking.has(botId)) io.writeOut("\n");
        if (started.has(botId)) io.writeOut("\n");
        thinking.delete(botId);
      }
    },
  };
}

function resolveProvider(
  deps: CliDeps,
  cfg: { apiKey?: string; baseUrl?: string },
): Provider {
  if (deps.provider) return deps.provider;
  if (!cfg.apiKey) {
    throw new Error(
      "no API key: run  crew config set key  or set OPENROUTER_API_KEY",
    );
  }
  return new OpenAICompatProvider({
    apiKey: cfg.apiKey,
    baseUrl: cfg.baseUrl,
  });
}

const USAGE = `crew — local multi-bot CLI
  crew bot create <id> [--name TEXT] [--model ID] [--soul FILE] [--icon TEXT]
  crew bot update <id> [--name TEXT] [--model ID] [--fallback ID] [--soul FILE] [--orders FILE] [--icon TEXT]
  crew bot show <id>
  crew bot list
  crew skill list [bot]
  crew skill show <bot> <name>
  crew skill add <bot> --name N --desc D [--body FILE]
  crew skill rm <bot> <name>
  crew skill copy <fromBot> <name> <toBot>
  crew channel create <id> --bots a,b [--lead id]
  crew channel list|show <id>
  crew mode <channel|dmId> <supervised|auto-accept|auto|full-access>
  crew say <channel> <text> [--thinking] [--verbose]
  crew dm <from> <to> <text>
  crew dms
  crew dms show <a> <b>
  crew open <channel>     (/thinking /verbose /mode /stop /quit)
  crew log <channel> [--thinking] [--verbose]
  crew config set model|fallback|key|base-url|allowed <value>
  crew config show
  crew trust              what this project wants to do, and your OK to it (--yes: without the question)
  crew serve [--port N] [--cwd DIR] [--hostname 127.0.0.1] [--cors ORIGIN]
  --yes   allow asked tools this process
  --thinking   stream thoughts (desk). default: crew log --thinking
  --verbose    stream tool names (desk). default: crew log --verbose
Env (overrides file): OPENROUTER_API_KEY  CREW_MODEL  CREW_BASE_URL
`;

function readOptionalFile(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return readFileSync(path, "utf8");
}

function defaultAsk(io: Io, at: Project, yes: boolean): AskFn {
  return async ({ tool, args, botId }) => {
    if (yes) return "allow";
    if (matchesAlways(agreedRules(at), tool, args)) return "allow";
    if (!io.readLine) return "deny";
    io.writeOut(`@${botId} wants to use ${tool}.\n${askText(tool, args).replace(/^/gm, "  ")}\nAllow? [y/N/always] `);
    const answer = (await io.readLine())?.trim().toLowerCase() ?? "n";
    if (answer === "always") {
      ownChange(at, () => rememberAlways(crewRoot(at.cwd), tool, args));
      return "always";
    }
    if (answer === "y" || answer === "yes") return "allow";
    return "deny";
  };
}

/** With `hidden`, what you type or paste does not show. */
async function defaultReadLine(hidden = false): Promise<string | null> {
  const output = hidden ? new Writable({ write: (_text, _encoding, done) => done() }) : stdoutStream;
  const rl = createInterface({ input: stdinStream, output, terminal: hidden && stdinStream.isTTY ? true : undefined });
  const ended = new Promise<null>((resolve) => rl.once("close", () => resolve(null)));
  try {
    return await Promise.race([rl.question("> "), ended]);
  } finally {
    rl.close();
  }
}

export async function runCli(
  argv: string[],
  terminal: Io,
  deps: CliDeps = {},
): Promise<number> {
  // what people write can have codes in it that hide or rewrite what the terminal shows
  const io: Io = {
    ...terminal,
    writeOut: (text) => terminal.writeOut(visible(text)),
    writeErr: (text) => terminal.writeErr(visible(text)),
  };
  const yes = argv.includes("--yes");
  const globalFlag = argv.includes("--global");
  const showThinking = argv.includes("--thinking");
  const verbose = argv.includes("--verbose");
  argv = argv.filter(
    (a) =>
      a !== "--yes" &&
      a !== "--global" &&
      a !== "--thinking" &&
      a !== "--verbose",
  );
  const [cmd, sub, ...rest] = argv;
  const root = crewRoot(io.cwd);
  const home = io.home ?? defaultHome();
  const at = { cwd: io.cwd, home };
  const workspace = new OwnWorkspace(at);
  const store = new JsonlEventStore(join(root, "logs"));
  const tools =
    deps.tools ??
    nativeTools({ browser: lazyPlaywrightBrowser(browserProfile(at)), sandbox: commandSandbox({ home }) });
  const env = ownEnv(io.cwd, io.env);
  const withMcp = (more: Tool[]) => hidingTools([...tools, ...more], secretsAt({ ...at, env }));
  const bindCli = (botId: string, mode: CrewPermissionMode) => {
    const bot = workspace.getBot(botId);
    return bindHarness({
      cwd: io.cwd,
      home,
      harness: bot?.harness,
      harnessModel: bot?.harnessModel,
      account: bot?.harnessAccount,
      mode,
      env,
      run: deps.harnessRun,
    });
  };
  const cfg = mergeConfig({ ...at, env, agreed: isAgreed(at) });
  const model = deps.model ?? cfg.model ?? "z-ai/glm-5.3-flash";
  const ask = deps.ask ?? defaultAsk(io, at, yes);
  const liveFlags = { thinking: showThinking, verbose };

  /** Nobody works, and no program of the project starts, before the owner agreed to its settings (ADR-0078). */
  const mustBeAgreed = () => {
    const powers = waiting(at);
    if (powers.length) throw new Error(`${powerList(powers)}\nNobody works here until you agree to this. Run  crew trust`);
  };

  const halt = { stopped: false };
  const disk = new FolderWatch(io.cwd);
  const dispatchBase = () => ({
    store,
    workspace,
    provider: resolveProvider(deps, cfg),
    tools: withMcp([]),
    model,
    workspaceRoot: io.cwd,
    disk,
    ask,
    providerForBot: bindCli,
    permissionModeFor: (thread: ThreadRef) =>
      thread.kind === "dm" ? dmModeOf(loadDmPrefs(io.cwd), thread.id, cfg.defaultPermissionMode) : undefined,
    hasReviewer: Boolean((cfg.reviewerModel ?? "").trim()),
    review: (cfg.reviewerModel ?? "").trim()
      ? (async ({ tool, args }) => {
          try {
            const provider = resolveProvider(deps, cfg);
            let text = "";
            for await (const ev of provider.complete({
              model: cfg.reviewerModel!.trim(),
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
            return parseReviewerVerdict(text);
          } catch {
            return "ask";
          }
        }) satisfies ReviewFn
      : undefined,
    shouldStop: () => halt.stopped,
    turnGapMs: deps.provider ? 0 : Number(process.env.CREW_TURN_GAP_MS ?? 0),
    rateLimitGapMs: deps.provider ? 0 : Number(process.env.CREW_RATE_LIMIT_GAP_MS ?? 8000),
    onWoken: (woken: string[]) => io.writeOut(wokeLine(woken)),
    ...liveIo(io, liveFlags),
    ...clock(),
  });

  try {
    if (cmd === "bot" && sub === "create") {
      const { flags, positional } = parseFlags(rest);
      const id = positional[0];
      if (!id) throw new Error("usage: crew bot create <id> [--name TEXT] [--model ID] [--soul FILE]");
      workspace.addBot({
        id,
        name: flags.name || id,
        model: flags.model || undefined,
        soul: readOptionalFile(flags.soul),
        icon: flags.icon || undefined,
      });
      io.writeOut(
        `bot created: ${id}${flags.model ? ` model=${flags.model}` : ""}\n`,
      );
      return 0;
    }

    if (cmd === "bot" && sub === "update") {
      const { flags, positional } = parseFlags(rest);
      const id = positional[0];
      if (!id) throw new Error("usage: crew bot update <id> [--name TEXT] [--soul FILE]");
      const patch: {
        name?: string;
        model?: string;
        fallbackModel?: string;
        soul?: string;
        standingOrders?: string;
        icon?: string;
      } = {};
      if (flags.name) patch.name = flags.name;
      if (flags.model) patch.model = flags.model;
      if (flags.fallback) patch.fallbackModel = flags.fallback;
      if (flags.soul) patch.soul = readOptionalFile(flags.soul);
      if (flags.orders) patch.standingOrders = readOptionalFile(flags.orders);
      if (flags.icon) patch.icon = flags.icon;
      workspace.updateBot(id, patch);
      io.writeOut(`bot updated: ${id}\n`);
      return 0;
    }

    if (cmd === "bot" && sub === "show") {
      const id = rest[0];
      if (!id) throw new Error("usage: crew bot show <id>");
      const bot = workspace.getBot(id);
      if (!bot) throw new Error(`unknown bot: ${id}`);
      io.writeOut(`id: ${bot.id}\n`);
      io.writeOut(`name: ${bot.name}\n`);
      io.writeOut(`model: ${bot.model ?? "-"}\n`);
      io.writeOut(`fallback: ${bot.fallbackModel ?? "-"}\n`);
      io.writeOut(`skills: ${(bot.skills ?? []).map((s) => s.name).join(",") || "-"}\n`);
      return 0;
    }

    if (cmd === "bot" && sub === "list") {
      for (const bot of workspace.listBots()) {
        io.writeOut(`${bot.id}\t${bot.name}\n`);
      }
      return 0;
    }

    if (cmd === "skill" && sub === "list") {
      const only = rest[0];
      for (const bot of workspace.listBots()) {
        if (only && bot.id !== only) continue;
        for (const s of bot.skills ?? []) {
          io.writeOut(`${bot.id}/${s.name}\t${s.description}\n`);
        }
      }
      return 0;
    }

    if (cmd === "skill" && sub === "show") {
      const botId = rest[0];
      const name = rest[1];
      if (!botId || !name) throw new Error("usage: crew skill show <bot> <name>");
      const skill = workspace.getSkill(botId, name);
      if (!skill) throw new Error(`unknown skill: ${botId}/${name}`);
      io.writeOut(skill.markdown ?? `${skill.name}\n${skill.description}\n\n${skill.body}\n`);
      return 0;
    }

    if (cmd === "skill" && sub === "add") {
      const { flags, positional } = parseFlags(rest);
      const botId = positional[0];
      if (!botId || !flags.name || !flags.desc) {
        throw new Error("usage: crew skill add <bot> --name N --desc D [--body FILE]");
      }
      workspace.addSkill(botId, {
        name: flags.name,
        description: flags.desc,
        body: readOptionalFile(flags.body) ?? "",
      });
      io.writeOut(`skill added: ${botId}/${flags.name}\n`);
      return 0;
    }

    if (cmd === "skill" && sub === "rm") {
      const botId = rest[0];
      const name = rest[1];
      if (!botId || !name) throw new Error("usage: crew skill rm <bot> <name>");
      workspace.removeSkill(botId, name);
      io.writeOut(`skill removed: ${botId}/${name}\n`);
      return 0;
    }

    if (cmd === "skill" && sub === "copy") {
      const fromBot = rest[0];
      const name = rest[1];
      const toBot = rest[2];
      if (!fromBot || !name || !toBot) {
        throw new Error("usage: crew skill copy <fromBot> <name> <toBot>");
      }
      const skill = workspace.getSkill(fromBot, name);
      if (!skill) throw new Error(`unknown skill: ${fromBot}/${name}`);
      workspace.addSkill(toBot, skill);
      io.writeOut(`skill copied: ${fromBot}/${name} -> ${toBot}\n`);
      return 0;
    }

    if (cmd === "channel" && sub === "create") {
      const { flags, positional } = parseFlags(rest);
      const id = positional[0];
      if (!id || !flags.bots) {
        throw new Error("usage: crew channel create <id> --bots a,b [--lead id]");
      }
      const memberBotIds = flags.bots
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      workspace.addChannel({
        id,
        leadBotId: flags.lead || undefined,
        memberBotIds,
        permissionMode: "auto-accept",
      });
      io.writeOut(`channel created: ${id}\n`);
      return 0;
    }

    if (cmd === "channel" && sub === "list") {
      for (const ch of workspace.listChannels()) {
        io.writeOut(`${ch.id}\n`);
      }
      return 0;
    }

    if (cmd === "channel" && sub === "show") {
      const id = rest[0] ?? sub;
      const ch = workspace.getChannel(id);
      if (!ch) throw new Error(`unknown channel: ${id}`);
      io.writeOut(
        `${ch.id} lead=${ch.leadBotId ?? "-"} mode=${ch.permissionMode} bots=${ch.memberBotIds.join(",")}\n`,
      );
      return 0;
    }

    if (cmd === "config" && sub === "show") {
      io.writeOut(`model: ${cfg.model ?? "(default z-ai/glm-5.3-flash)"}\n`);
      io.writeOut(`fallback: ${cfg.fallbackModel ?? "-"}\n`);
      io.writeOut(`allowed: ${(cfg.allowedModels ?? []).join(",") || "-"}\n`);
      io.writeOut(`key:   ${maskKey(cfg.apiKey)}\n`);
      io.writeOut(`base:  ${cfg.baseUrl ?? "(default https://openrouter.ai/api/v1)"}\n`);
      io.writeOut(`user:  ${userConfigPath(home)}\n`);
      io.writeOut(`proj:  ${projectConfigPath(io.cwd)}\n`);
      return 0;
    }

    if (cmd === "config" && sub === "set") {
      const field = rest[0];
      const isKey = field === "key" || field === "api-key";
      let value = rest.slice(1).join(" ");
      if (isKey && !value) {
        // as an argument it would stay in the history of the terminal
        io.writeOut("Paste the key and press Enter. It does not show: ");
        value = (await (io.readLine?.() ?? defaultReadLine(true)))?.trim() ?? "";
        io.writeOut("\n");
        if (!value) throw new Error("no key was given");
      }
      if (!field || !value) {
        throw new Error(
          "usage: crew config set <model|fallback|key|base-url|allowed> <value> [--global]",
        );
      }
      const global = globalFlag || isKey;
      const path = global ? userConfigPath(home) : projectConfigPath(io.cwd);
      const patch =
        field === "model"
          ? { model: value }
          : field === "fallback"
            ? { fallbackModel: value }
            : field === "allowed"
              ? { allowedModels: value.split(",").map((s) => s.trim()).filter(Boolean) }
              : isKey
                ? { apiKey: value }
                : field === "base-url"
                  ? { baseUrl: value }
                  : undefined;
      if (!patch) throw new Error("unknown config field (model|fallback|key|base-url|allowed)");
      ownChange(at, () => writeConfigFile(path, patch));
      if (isKey) {
        io.writeOut(`key saved to ${path} (${maskKey(value)})\n`);
      } else {
        io.writeOut(`${field} = ${value}\n`);
        io.writeOut(`saved ${path}\n`);
      }
      return 0;
    }

    if (cmd === "mode") {
      const channelId = sub;
      const mode = rest[0] as PermissionMode | undefined;
      if (!channelId || !isPermissionMode(mode)) {
        throw new Error(
          "usage: crew mode <channel|dmId> <supervised|auto-accept|auto|full-access>",
        );
      }
      if (mode === "auto" && !(cfg.reviewerModel ?? "").trim()) {
        io.writeErr("auto has no reviewer model; behaving as supervised\n");
      }
      setThreadMode(at, workspace, channelId, mode);
      io.writeOut(`mode: ${mode}\n`);
      return 0;
    }

    if (cmd === "trust") {
      const powers = waiting(at);
      if (!powers.length) {
        io.writeOut("nothing waits for your OK\n");
        return 0;
      }
      io.writeOut(`${powerList(powers)}\n`);
      if (!yes) {
        io.writeOut("Agree to all of this? [y/N]\n");
        const answer = await (io.readLine ?? defaultReadLine)();
        if (!/^y(es)?$/i.test(answer?.trim() ?? "")) {
          io.writeOut("not agreed\n");
          return 1;
        }
      }
      agree(at, powers.map((power) => power.id));
      io.writeOut("agreed\n");
      return 0;
    }

    if (cmd === "say") {
      const channelId = sub;
      const text = rest.join(" ");
      if (!channelId || !text) throw new Error("usage: crew say <channel> <text>");
      mustBeAgreed();
      const channel = workspace.getChannel(channelId);
      if (channel?.permissionMode === "auto" && !(cfg.reviewerModel ?? "").trim()) {
        io.writeErr("auto has no reviewer model; behaving as supervised\n");
      }
      const mcp = await collectMcpSessions({
        servers: loadMcp(io.cwd).servers,
        cwd: io.cwd,
        connect: deps.mcpConnect,
      });
      try {
      const result = await dispatchChannelPost({
        ...dispatchBase(),
        tools: withMcp(mcp.tools),
        channelId,
        text,
      });
      printReplies(io, result.replies.filter((r) => !r.text && !r.error));
      if (result.ignored?.text) io.writeOut(`${result.ignored.text}\n`);
      if (result.held?.text) io.writeOut(`${result.held.text}\n`);
      for (const dm of result.dms) {
        io.writeOut(`dm: ${dm.threadId}\n`);
        if (dm.error) io.writeErr(`${dm.botId} ERROR: ${dm.error}\n`);
        else if (dm.text.trim()) io.writeOut(`${dm.botId}: ${dm.text}\n`);
      }
      return 0;
      } finally {
        await mcp.close();
      }
    }

    if (cmd === "dms") {
      const dms = store.listThreads().filter((t) => t.kind === "dm");
      if (!sub || sub === "list") {
        if (dms.length === 0) {
          io.writeOut("(no dms)\n");
          return 0;
        }
        for (const thread of dms) io.writeOut(`${thread.id}\n`);
        return 0;
      }
      if (sub === "show") {
        const a = rest[0];
        const b = rest[1];
        if (!a) throw new Error("usage: crew dms show <a> <b>");
        const id = b ? dmThreadId(party(a), party(b)) : a;
        const known = store.listThreads().some((t) => t.kind === "dm" && t.id === id);
        if (!known) throw new Error(`unknown dm: ${id}`);
        printThread(io, store.read({ kind: "dm", id }), {
          thinking: showThinking,
          verbose,
        });
        return 0;
      }
      throw new Error("usage: crew dms | crew dms show <a> <b>");
    }

    if (cmd === "dm") {
      const a = sub;
      const b = rest[0];
      const text = rest.slice(1).join(" ");
      if (!a || !b || !text) throw new Error("usage: crew dm <from> <to> <text>");
      mustBeAgreed();
      const mcp = await collectMcpSessions({
        servers: loadMcp(io.cwd).servers,
        cwd: io.cwd,
        connect: deps.mcpConnect,
      });
      try {
      const dmId = dmThreadId(party(a), party(b));
      const existed = store.read({ kind: "dm", id: dmId }).length > 0;
      if (!existed) {
        const mode = cfg.defaultPermissionMode ?? "auto-accept";
        ownChange(at, () => saveDmPrefs(io.cwd, ensureDmMode(loadDmPrefs(io.cwd), dmId, mode)));
      }
      const result = await dispatchDm({
        ...dispatchBase(),
        tools: withMcp(mcp.tools),
        from: party(a),
        to: party(b),
        text,
      });
      io.writeOut(`dm: ${result.threadId}\n`);
      printReplies(io, result.replies.filter((r) => !r.text && !r.error));
      return 0;
      } finally {
        await mcp.close();
      }
    }

    if (cmd === "open") {
      const channelId = sub;
      if (!channelId) throw new Error("usage: crew open <channel>");
      if (!workspace.getChannel(channelId)) {
        throw new Error(`unknown channel: ${channelId}`);
      }
      mustBeAgreed();
      io.writeOut(
        `opened #${channelId}  (/thinking on|off | /verbose on|off | /mode ... | /stop | /quit)\n`,
      );
      const read = io.readLine ?? defaultReadLine;
      while (true) {
        const line = await read();
        if (line === null) break;
        const trimmed = line.trim();
        if (!trimmed || trimmed === "/quit") break;
        if (trimmed.startsWith("/dm ")) {
          const body = trimmed.slice(4).trim();
          const space = body.indexOf(" ");
          const botId = space === -1 ? body : body.slice(0, space);
          const text = space === -1 ? "" : body.slice(space + 1);
          if (!botId || !text) {
            io.writeErr("usage: /dm <bot> <text>\n");
            continue;
          }
          const dm = await dispatchDm({
            ...dispatchBase(),
            from: { kind: "human" },
            to: { kind: "bot", botId },
            text,
          });
          io.writeOut(`dm: ${dm.threadId}\n`);
          printReplies(io, dm.replies.filter((r) => !r.text && !r.error));
          continue;
        }
        if (trimmed === "/thinking on") {
          liveFlags.thinking = true;
          io.writeOut("thinking: on\n");
          continue;
        }
        if (trimmed === "/thinking off") {
          liveFlags.thinking = false;
          io.writeOut("thinking: off\n");
          continue;
        }
        if (trimmed === "/verbose on") {
          liveFlags.verbose = true;
          io.writeOut("verbose: on\n");
          continue;
        }
        if (trimmed === "/verbose off") {
          liveFlags.verbose = false;
          io.writeOut("verbose: off\n");
          continue;
        }
        if (trimmed === "/stop") {
          if (!halt.stopped) io.writeOut("nothing running\n");
          halt.stopped = true;
          continue;
        }
        if (trimmed.startsWith("/mode ")) {
          const mode = trimmed.slice(6).trim() as PermissionMode;
          if (!isPermissionMode(mode)) {
            io.writeErr("unknown mode\n");
            continue;
          }
          if (mode === "auto" && !(cfg.reviewerModel ?? "").trim()) {
            io.writeErr("auto has no reviewer model; behaving as supervised\n");
          }
          setThreadMode(at, workspace, channelId, mode);
          io.writeOut(`mode: ${mode}\n`);
          continue;
        }
        halt.stopped = false;
        const result = await dispatchChannelPost({
          ...dispatchBase(),
          channelId,
          text: trimmed,
        });
        printReplies(io, result.replies.filter((r) => !r.text && !r.error));
        if (result.ignored?.text) io.writeOut(`${result.ignored.text}\n`);
        if (result.held?.text) io.writeOut(`${result.held.text}\n`);
      }
      return 0;
    }

    if (cmd === "log") {
      const channelId = sub;
      if (!channelId) throw new Error("usage: crew log <channel> [--thinking] [--verbose]");
      printThread(io, store.read({ kind: "channel", id: channelId }), {
        thinking: showThinking,
        verbose,
      });
      return 0;
    }

    if (cmd === "serve") {
      const flags = parseServerArgv(argv.slice(1));
      const opts: ServeOpts = {
        cwd: flags.cwd ?? io.cwd,
        port: flags.port,
        hostname: flags.hostname,
        cors: flags.cors,
      };
      if (flags.publicDir) opts.publicDir = flags.publicDir;
      if (deps.serve) {
        const result = await deps.serve(opts);
        if (result?.url) io.writeOut(`crew ui  ${result.url}\n`);
        return 0;
      }
      const { startServer } = await import("../../web/src/server.ts");
      const { attachDiscordHost } = await import("../../web/src/discord-attach.ts");
      const { link, server, host } = startServer({ ...opts, env });
      io.writeOut(`crew ui  ${link}\n`);
      if (!isAgreed(host)) io.writeOut(`${HOW_TO_AGREE}\n`);
      if (!host.sandboxed) io.writeOut(`${NO_SANDBOX}\n`);
      void attachDiscordHost(host).then(({ started }) => {
        if (started) io.writeOut("crew discord  attached\n");
      });
      await new Promise<void>((resolve) => {
        const stop = () => {
          server.stop(true);
          resolve();
        };
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
      });
      return 0;
    }

    if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
      io.writeOut(USAGE);
      return cmd ? 0 : 1;
    }
    io.writeErr("unknown command\n");
    io.writeOut(USAGE);
    return 1;
  } catch (err) {
    io.writeErr(`${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
}
