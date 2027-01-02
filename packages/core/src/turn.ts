import { resolve } from "node:path";
import type { Clock } from "./post";
import type { CrewEvent, ThreadRef } from "./events";
import type { EventStore } from "./store";
import type { PermissionMode, Workspace } from "./workspace";
import {
  decidePermission,
  effectiveMode,
  shortPath,
  toolKind,
  type ToolKind,
} from "./permissions";
import type {
  ChatEvent,
  ChatMessage,
  Provider,
  ToolCall,
  ToolSpec,
  Usage,
} from "./provider";
import { maybeCompact } from "./compact";
import { buildHistory, buildSystemPrompt } from "./prompt";
import { buildCrossThreadNote, hasPrivateMessage } from "./orders";
import type { Participant } from "./router";
import { diskReceipt, type DiskVisit, type DiskWatch } from "./disk";
import { buildTurnReceipt, sumUsage, type ToolRun, type TurnReceipt } from "./receipt";
import type { PatchPlace } from "./undo";
import { ORG_TOOL_NAMES, orgNeedsAsk, orgToolSpecs, runOrgTool } from "./org";

export type Tool = ToolSpec & {
  /** The file or folder that a call is about, with links followed. The permission is for that one (ADR-0079). */
  target?: (args: Record<string, unknown>, workspaceRoot: string) => string;
  execute: (
    args: Record<string, unknown>,
    ctx: {
      workspaceRoot: string;
      /** The command may leave the sandbox: the owner allowed this one, or the mode is `full-access` (ADR-0086). */
      outside?: boolean;
      /** The command may use the network, which the owner allowed (ADR-0087). */
      network?: boolean;
      /** What `target` said before the question, so a link that changed since leads nowhere else. */
      target?: string;
      /** A tool that patches a file says where, so the turn can be undone (ADR-0069). */
      onPatched?: (place: PatchPlace) => void;
    },
  ) => Promise<string>;
};

export type AskFn = (input: {
  tool: string;
  args: Record<string, unknown>;
  botId?: string;
}) => Promise<"allow" | "deny" | "always">;

export type ReviewFn = (input: {
  tool: string;
  args: Record<string, unknown>;
  botId: string;
}) => Promise<"allow" | "deny" | "ask">;

export type RunBotTurnInput = Clock & {
  store: EventStore;
  workspace: Workspace;
  provider: Provider;
  tools: Tool[];
  thread: ThreadRef;
  botId: string;
  model: string;
  bindModel?: string;
  fallbackModel?: string;
  workspaceRoot: string;
  ask: AskFn;
  hasReviewer: boolean;
  review?: ReviewFn;
  maxRounds?: number;
  onEvent?: (event: ChatEvent) => void;
  onToolDone?: (row: { name: string; output: string }) => void;
  onStatus?: (message: string) => void;
  onReceipt?: (receipt: TurnReceipt & { id: string }) => void;
  /** Compares the project folder, for a provider that runs its own tools (ADR-0074). */
  disk?: DiskWatch;
  sendDm?: (toBotId: string, text: string) => Promise<string>;
  shouldStop?: () => boolean;
  permissionMode?: PermissionMode;
  humanId?: string;
};

async function settleAsk(
  input: RunBotTurnInput,
  mode: PermissionMode,
  call: { name: string; args: Record<string, unknown> },
): Promise<boolean> {
  if (mode === "auto" && input.review) {
    const judged = await input.review({
      tool: call.name,
      args: call.args,
      botId: input.botId,
    });
    if (judged === "allow" || judged === "deny") {
      append(input, input.thread, "permission.asked", {
        botId: input.botId,
        name: call.name,
        args: call.args,
        reviewer: true,
      });
      append(input, input.thread, "permission.resolved", {
        decision: judged,
        reviewer: true,
      });
      return judged === "allow";
    }
  }
  const answer = await input.ask({ tool: call.name, args: call.args, botId: input.botId });
  const allowed = answer === "allow" || answer === "always";
  append(input, input.thread, "permission.asked", {
    botId: input.botId,
    name: call.name,
    args: call.args,
  });
  append(input, input.thread, "permission.resolved", {
    decision: allowed ? "allow" : "deny",
  });
  return allowed;
}

function append(
  input: Clock & { store: EventStore },
  thread: ThreadRef,
  type: string,
  payload: Record<string, unknown>,
): CrewEvent {
  const event: CrewEvent = {
    v: 1,
    id: input.nextId(),
    ts: input.now(),
    thread,
    type,
    parent: null,
    payload,
  };
  input.store.append(event);
  return event;
}

function dmParticipants(store: EventStore, thread: ThreadRef): Participant[] | undefined {
  if (thread.kind !== "dm") return undefined;
  const opened = store.read(thread).find((e) => e.type === "dm.opened");
  const raw = opened?.payload.participants;
  if (!Array.isArray(raw)) return undefined;
  return raw as Participant[];
}

function targetOf(tool: Tool, args: Record<string, unknown>, root: string): string | undefined {
  if (tool.target) return tool.target(args, root);
  if (typeof args.path !== "string" || !args.path) return undefined;
  // nobody knows if this `path` is a file. An address is fine, and `.env::$DATA` is still `.env`
  return resolve(root, args.path.replace(/(?<=..):[^/\\]*/g, ""));
}

/** Tools that can change a file in the project. */
const WRITERS = new Set<ToolKind>(["apply_patch", "shell", "mcp"]);

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw) as unknown;
    if (value && typeof value === "object") return value as Record<string, unknown>;
  } catch {
    return { _raw: raw };
  }
  return { _raw: raw };
}

const ACCOUNT_NUDGE =
  "Desk work for this pass is done. Give an account in English, first person: what you actually did, files touched, what's missing, what failed. Do not narrate tools. No more tool calls unless a patch is still required to finish this pass.";

async function collect(
  stream: AsyncIterable<ChatEvent>,
  onEvent?: (event: ChatEvent) => void,
  onUsage?: (usage: Usage) => void,
): Promise<{
  text: string;
  toolCalls: ToolCall[];
  error?: string;
}> {
  let text = "";
  const toolCalls: ToolCall[] = [];
  for await (const event of stream) {
    if (event.type === "text-delta") {
      text += event.text;
      continue;
    }
    if (event.type === "done") continue;
    if (event.type === "usage") {
      const { type: _, ...usage } = event;
      onUsage?.(usage);
      continue;
    }
    onEvent?.(event);
    if (event.type === "tool-call") {
      toolCalls.push({
        id: event.id,
        name: event.name,
        arguments: event.arguments,
      });
    }
    if (event.type === "error") return { text, toolCalls, error: event.message };
  }
  return { text, toolCalls };
}

type TurnResult = { text: string; toolNames: string[]; error?: string };

export async function runBotTurn(input: RunBotTurnInput): Promise<TurnResult> {
  let visit: DiskVisit | undefined;
  // whoever is in the folder can write there, and the receipts of others have to say so
  const enter = () => (visit ??= input.disk?.enter(input.botId));
  try {
    return await playTurn(input, enter);
  } finally {
    visit?.leave();
  }
}

async function playTurn(input: RunBotTurnInput, enter: () => DiskVisit | undefined): Promise<TurnResult> {
  const bot = input.workspace.getBot(input.botId);
  if (!bot) throw new Error(`unknown bot: ${input.botId}`);
  let model = input.bindModel || bot.model || input.model;
  const fallback = bot.fallbackModel || input.fallbackModel;

  const privateMessage = hasPrivateMessage(input.store, input.botId, input.thread, input.humanId);
  append(input, input.thread, "bot.turn.started", { botId: input.botId, model });
  input.onStatus?.(`${input.botId} → ${model}`);

  const modeRaw =
    input.permissionMode ??
    (input.thread.kind === "channel"
      ? input.workspace.getChannel(input.thread.id)?.permissionMode
      : "auto-accept");
  const { mode } = effectiveMode(modeRaw ?? "auto-accept", input.hasReviewer);

  const tools: Tool[] = [...input.tools];
  if (input.thread.kind === "channel") {
    for (const spec of orgToolSpecs) {
      tools.push({
        ...spec,
        async execute() {
          return "use org";
        },
      });
    }
  }
  if (input.sendDm && input.thread.kind === "channel") {
    tools.push({
      name: "dm_send",
      description:
        "Private 1:1 note. `to` is a channel member bot id, or `human` to message the operator. The human can read every DM. Not a channel mention.",
      parameters: {
        type: "object",
        properties: {
          to: {
            type: "string",
            description: 'bot id, or "human"',
          },
          text: { type: "string" },
        },
        required: ["to", "text"],
      },
      async execute() {
        return "use sendDm";
      },
    });
  }
  const toolsByName = new Map(tools.map((t) => [t.name, t]));
  const toolSpecs: ToolSpec[] = tools.map(({ name, description, parameters }) => ({
    name,
    description,
    parameters,
  }));

  maybeCompact(input.store, input.thread, input);
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: buildSystemPrompt({
        workspace: input.workspace,
        botId: input.botId,
        thread: input.thread,
        toolNames: tools.map((t) => t.name),
        dmParticipants: dmParticipants(input.store, input.thread),
      }),
    },
    ...buildHistory(input.store.read(input.thread), input.botId),
  ];
  const cross = buildCrossThreadNote({
    store: input.store,
    workspace: input.workspace,
    botId: input.botId,
    thread: input.thread,
    humanId: input.humanId,
  });
  if (cross) messages.push({ role: "user", content: cross });

  const toolNames: string[] = [];
  const toolRuns: ToolRun[] = [];
  const usages: Usage[] = [];
  let finalText = "";
  let error: string | undefined;
  const maxRounds = input.maxRounds ?? 4;
  let denials = 0;
  let accountNudged = false;

  const visit = input.provider.runsOwnTools ? enter() : undefined;
  await visit?.look();

  for (let round = 0; round < maxRounds; round += 1) {
    if (input.shouldStop?.()) {
      error = "stopped";
      append(input, input.thread, "error", { message: "stopped", botId: input.botId });
      break;
    }
    let collected: { text: string; toolCalls: ToolCall[]; error?: string };
    const reasoning: string[] = [];
    const onDelta = (event: ChatEvent) => {
      if (event.type === "reasoning-delta") reasoning.push(event.text);
      input.onEvent?.(event);
    };
    const onUsage = (usage: Usage) => void usages.push(usage);
    const runModel = async (id: string) => {
      let next = await collect(
        input.provider.complete({
          model: id,
          messages,
          tools: denials >= 2 ? undefined : toolSpecs,
          effort: bot.effort || undefined,
        }),
        onDelta,
        onUsage,
      );
      if (next.error && /inference processing failed/i.test(next.error)) {
        next = await collect(
          input.provider.complete({
            model: id,
            messages: [
              ...messages,
              {
                role: "user",
                content:
                  "The previous model call failed. You cannot use tools this reply. Give an honest English account of what you actually completed. Do not claim patches or file writes you did not apply.",
              },
            ],
            tools: undefined,
            effort: bot.effort || undefined,
          }),
          onDelta,
          onUsage,
        );
      }
      return next;
    };
    try {
      collected = await runModel(model);
      if (collected.error && fallback && fallback !== model) {
        input.onStatus?.(`${input.botId} → fallback ${fallback}`);
        model = fallback;
        collected = await runModel(model);
      }
    } catch (err) {
      collected = {
        text: "",
        toolCalls: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
    if (collected.error) {
      error = collected.error;
      append(input, input.thread, "error", { message: collected.error, botId: input.botId });
      break;
    }
    if (reasoning.length) {
      append(input, input.thread, "assistant.reasoning", {
        botId: input.botId,
        text: reasoning.join(""),
      });
    }
    if (collected.text) {
      append(input, input.thread, "assistant.delta", {
        botId: input.botId,
        text: collected.text,
      });
    }
    if (collected.toolCalls.length === 0) {
      if (collected.text) {
        input.onEvent?.({ type: "text-delta", text: collected.text });
      }
      finalText = collected.text;
      break;
    }

    messages.push({
      role: "assistant",
      content: collected.text,
      tool_calls: collected.toolCalls,
    });

    for (const call of collected.toolCalls) {
      toolNames.push(call.name);
      const args = parseArgs(call.arguments);
      append(input, input.thread, "tool.requested", {
        botId: input.botId,
        callId: call.id,
        name: call.name,
        args,
      });

      const tool = toolsByName.get(call.name);
      let output: string;
      let place: PatchPlace | undefined;
      if (call.name === "dm_send") {
        if (!input.sendDm) {
          output = "dm_send is not available in this thread";
        } else {
          try {
            output = await input.sendDm(
              String(args.to ?? ""),
              String(args.text ?? ""),
            );
          } catch (err) {
            output = `tool error (dm_send): ${err instanceof Error ? err.message : String(err)}`;
          }
        }
      } else if (ORG_TOOL_NAMES.has(call.name)) {
        let allowed = !orgNeedsAsk(mode, call.name);
        if (!allowed) {
          allowed = await settleAsk(input, mode, { name: call.name, args });
        }
        if (!allowed) {
          denials += 1;
          output = `permission denied for ${call.name}. Do not retry this turn.`;
        } else {
          try {
            output = runOrgTool(call.name, args, {
              workspace: input.workspace,
              botId: input.botId,
              channelId: input.thread.kind === "channel" ? input.thread.id : undefined,
              mode,
            });
          } catch (err) {
            output = `tool error (${call.name}): ${err instanceof Error ? err.message : String(err)}`;
          }
        }
      } else if (!tool) {
        output = `unknown tool: ${call.name}`;
      } else {
        const kind = toolKind(call.name);
        try {
          const target = targetOf(tool, args, input.workspaceRoot);
          const verdict = decidePermission({
            mode,
            tool: kind,
            absPath: target,
            command: String(args.command ?? ""),
            url: String(args.url ?? ""),
            outside: args.outside === true,
            network: args.network === true,
            workspaceRoot: input.workspaceRoot,
          });
          // the question, and the rule that an answer can become, name the real place
          const asked = tool.target && target ? { ...args, path: shortPath(input.workspaceRoot, target) } : args;
          if (verdict === "allow" || (verdict === "ask" && (await settleAsk(input, mode, { name: call.name, args: asked })))) {
            if (WRITERS.has(kind)) enter();
            output = await tool.execute(args, {
              workspaceRoot: input.workspaceRoot,
              target,
              outside: mode === "full-access" || args.outside === true,
              network: args.network === true,
              onPatched: (at) => {
                place = at;
              },
            });
          } else {
            denials += 1;
            output = `permission denied for ${call.name}. Do not retry this tool. Use read, list_dir, or apply_patch. Then post your final short channel message now.`;
          }
        } catch (err) {
          output = `tool error (${call.name}): ${err instanceof Error ? err.message : String(err)}`;
        }
      }

      append(input, input.thread, "tool.completed", {
        botId: input.botId,
        callId: call.id,
        name: call.name,
        output: output.slice(0, 8000),
        ...(place ? { place } : {}),
      });
      input.onToolDone?.({ name: call.name, output: output.slice(0, 8000) });
      toolRuns.push({ name: call.name, args, output });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: output,
      });
    }
    if (denials >= 2) {
      messages.push({
        role: "user",
        content:
          "Tools keep getting denied. Stop calling tools. Reply with a short final channel message only.",
      });
    } else if (!accountNudged) {
      messages.push({ role: "user", content: ACCOUNT_NUDGE });
      accountNudged = true;
    }
  }

  if (!finalText && toolNames.length > 0 && !error) {
    finalText = `I stopped after ${toolNames.length} tool call(s) without a channel account.`;
    append(input, input.thread, "assistant.delta", {
      botId: input.botId,
      text: finalText,
    });
    input.onEvent?.({ type: "text-delta", text: finalText });
  }

  const seen = visit && diskReceipt(await visit.report());
  for (const row of seen?.changed ?? []) append(input, input.thread, "file.changed", { botId: input.botId, ...row });
  if (seen || !input.provider.runsOwnTools) {
    const usage = sumUsage(usages);
    const receipt: TurnReceipt = {
      ...(seen?.receipt ?? buildTurnReceipt(toolRuns)),
      ...(usage ? { usage } : {}),
      ...(privateMessage ? { privateMessage } : {}),
    };
    const { id } = append(input, input.thread, "turn.receipt", { botId: input.botId, ...receipt });
    input.onReceipt?.({ id, ...receipt });
  }
  append(input, input.thread, "bot.turn.completed", {
    botId: input.botId,
    text: finalText,
    error: error ?? null,
  });
  input.onEvent?.({ type: "done" });
  return { text: finalText, toolNames, error };
}
