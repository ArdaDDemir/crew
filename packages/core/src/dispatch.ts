import { postToChannel, postToDm, type Clock } from "./post";
import type { EventStore } from "./store";
import type { Workspace } from "./workspace";
import type { Provider } from "./provider";
import { runBotTurn, type AskFn, type ReviewFn, type Tool } from "./turn";
import type { ChatEvent } from "./provider";
import { stricterMode } from "./permissions";
import type { Participant } from "./router";
import type { PermissionMode } from "./workspace";
import type { DiskWatch } from "./disk";
import type { TurnReceipt } from "./receipt";
import { parseMentions } from "./mentions";
import { RESERVED_IDS } from "./slug";
import { humanAuthor, humanIdOf, type ThreadRef } from "./events";

export type BotProviderBind = {
  provider?: Provider;
  model?: string;
  fallbackModel?: string;
};

export type DispatchBase = Clock & {
  store: EventStore;
  workspace: Workspace;
  provider: Provider;
  providerForBot?: (botId: string, mode: PermissionMode) => BotProviderBind | undefined;
  tools: Tool[];
  model: string;
  fallbackModel?: string;
  workspaceRoot: string;
  ask: AskFn;
  hasReviewer: boolean;
  review?: ReviewFn;
  sleep?: (ms: number) => Promise<void>;
  turnGapMs?: number;
  rateLimitGapMs?: number;
  onStatus?: (message: string) => void;
  onWoken?: (woken: string[]) => void;
  onEvent?: (botId: string, event: ChatEvent) => void;
  onToolDone?: (row: { botId: string; name: string; output: string }) => void;
  onReceipt?: (row: { id: string; botId: string } & TurnReceipt) => void;
  disk?: DiskWatch;
  shouldStop?: () => boolean;
  permissionModeFor?: (thread: ThreadRef) => PermissionMode | undefined;
  humanId?: string;
  onHumanDm?: (row: { humanId: string; text: string; threadId: string }) => Promise<void>;
};

function modeIn(input: DispatchBase, thread: ThreadRef): PermissionMode {
  const room = thread.kind === "channel" ? input.workspace.getChannel(thread.id) : undefined;
  return input.permissionModeFor?.(thread) ?? room?.permissionMode ?? "auto-accept";
}

function bindTurn(input: DispatchBase, botId: string, permissionMode: PermissionMode) {
  const bind = input.providerForBot?.(botId, permissionMode);
  if (!bind) {
    return {
      permissionMode,
      provider: input.provider,
      bindModel: undefined,
      fallbackModel: input.fallbackModel,
    };
  }
  return {
    permissionMode,
    provider: bind.provider ?? input.provider,
    bindModel: bind.model,
    fallbackModel: bind.fallbackModel,
  };
}

function isRateLimit(error?: string): boolean {
  if (!error) return false;
  return /\b429\b/.test(error) || /rate-limit/i.test(error);
}

export async function dispatchChannelPost(
  input: DispatchBase & { channelId: string; text: string },
): Promise<{
  woken: string[];
  replies: { botId: string; text: string; error?: string }[];
  dms: { threadId: string; botId: string; text: string; error?: string }[];
  held?: { waiting: string[]; text: string };
  ignored?: { names: string[]; text: string };
}> {
  const author = humanAuthor(input.humanId);
  const posted = await postToChannel({
    store: input.store,
    workspace: input.workspace,
    nextId: input.nextId,
    now: input.now,
    channelId: input.channelId,
    post: { author, text: input.text },
  });

  input.onWoken?.(posted.woken);
  const replies: { botId: string; text: string; error?: string }[] = [];
  const pendingDms: { threadId: string; botId: string }[] = [];
  const queue = [...posted.woken];
  const spoken = new Set<string>();
  const channel = input.workspace.getChannel(input.channelId);
  const mentioned = parseMentions(input.text);
  const ignoredNames = mentioned.filter(
    (id) => id !== "everyone" && !RESERVED_IDS.has(id) && !channel?.memberBotIds.includes(id),
  );
  let ignored: { names: string[]; text: string } | undefined;
  if (ignoredNames.length) {
    const names = ignoredNames.map((id) => `@${id}`).join(", ");
    const text =
      ignoredNames.length === 1
        ? `Unknown ${names} is not a member of this channel.`
        : `Unknown ${names} are not members of this channel.`;
    ignored = { names: ignoredNames, text };
    input.store.append({
      v: 1,
      id: input.nextId(),
      ts: input.now(),
      thread: { kind: "channel", id: input.channelId },
      type: "mention.ignored",
      parent: null,
      payload: { ignored: ignoredNames, text },
    });
  }
  const humanPicked =
    mentioned.includes("everyone") ||
    Boolean(
      channel &&
        mentioned.some((id) => channel.memberBotIds.includes(id)),
    );
  let allowHandoff = !humanPicked;
  const sleep = input.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const rateGap = input.rateLimitGapMs ?? 0;
  let safety = 0;
  let previousWaveHadRateLimit = false;
  while (queue.length > 0 && safety < 8) {
    if (input.shouldStop?.()) break;
    safety += 1;
    const wave: string[] = [];
    for (const botId of queue.splice(0, queue.length)) {
      if (spoken.has(botId) || wave.includes(botId)) continue;
      spoken.add(botId);
      wave.push(botId);
    }
    if (wave.length === 0) break;
    if (previousWaveHadRateLimit && rateGap > 0) {
      await sleep(rateGap);
    }
    previousWaveHadRateLimit = false;
    const waveResults = await Promise.all(
      wave.map(async (botId) => {
        const turn = await runBotTurn({
          ...input,
          ...bindTurn(input, botId, modeIn(input, { kind: "channel", id: input.channelId })),
          thread: { kind: "channel", id: input.channelId },
          botId,
          humanId: humanIdOf(author),
          onStatus: input.onStatus,
          onEvent: input.onEvent
            ? (event) => input.onEvent!(botId, event)
            : undefined,
          onToolDone: input.onToolDone
            ? (row) => input.onToolDone!({ botId, name: row.name, output: row.output })
            : undefined,
          onReceipt: (receipt) => input.onReceipt?.({ botId, ...receipt }),
          sendDm: async (toId, text) => {
            if (!text.trim()) return "text is required";
            const toHuman = toId === "human" || toId === "you";
            if (toHuman) {
              const dm = await postToDm({
                store: input.store,
                nextId: input.nextId,
                now: input.now,
                from: { kind: "bot", botId },
                to: author,
                text,
              });
              await input.onHumanDm?.({
                humanId: humanIdOf(author),
                text,
                threadId: dm.threadId,
              });
              return `dm sent to human (${dm.threadId})`;
            }
            const ch = input.workspace.getChannel(input.channelId);
            if (!ch?.memberBotIds.includes(toId)) {
              return `unknown or non-member bot: ${toId}`;
            }
            if (toId === botId) return "cannot DM yourself";
            const dm = await postToDm({
              store: input.store,
              nextId: input.nextId,
              now: input.now,
              from: { kind: "bot", botId },
              to: { kind: "bot", botId: toId },
              text,
            });
            for (const wokenId of dm.woken) {
              pendingDms.push({ threadId: dm.threadId, botId: wokenId });
            }
            return `dm sent to @${toId} (${dm.threadId})`;
          },
        });
        return { botId, turn };
      }),
    );
    for (const { botId, turn } of waveResults) {
      replies.push({ botId, text: turn.text, error: turn.error });
      if (isRateLimit(turn.error)) previousWaveHadRateLimit = true;
      if (turn.error || !turn.text.trim()) continue;
      const fan = await postToChannel({
        store: input.store,
        workspace: input.workspace,
        nextId: input.nextId,
        now: input.now,
        channelId: input.channelId,
        post: { author: { kind: "bot", botId }, text: turn.text },
      });
      if (allowHandoff) {
        queue.push(...fan.woken.filter((id) => !spoken.has(id)));
      }
    }
    allowHandoff = false;
  }

  const waiting: string[] = [];
  const seenWait = new Set<string>();
  const members = channel?.memberBotIds ?? [];
  for (const reply of replies) {
    if (!reply.text.trim()) continue;
    for (const id of parseMentions(reply.text)) {
      const ids = id === "everyone" ? members : [id];
      for (const mid of ids) {
        if (!members.includes(mid) || spoken.has(mid) || seenWait.has(mid)) continue;
        seenWait.add(mid);
        waiting.push(mid);
      }
    }
  }
  let held: { waiting: string[]; text: string } | undefined;
  if (waiting.length) {
    const names = waiting.map((id) => `@${id}`).join(", ");
    const text =
      waiting.length === 1
        ? `${names} was mentioned and will wait for your next message.`
        : `${names} were mentioned and will wait for your next message.`;
    held = { waiting, text };
    input.store.append({
      v: 1,
      id: input.nextId(),
      ts: input.now(),
      thread: { kind: "channel", id: input.channelId },
      type: "handoff.held",
      parent: null,
      payload: { waiting, text },
    });
  }

  const dms: { threadId: string; botId: string; text: string; error?: string }[] = [];
  const dmSeen = new Set<string>();
  for (const item of pendingDms) {
    const key = `${item.threadId}:${item.botId}`;
    if (dmSeen.has(key) || spoken.has(item.botId)) continue;
    dmSeen.add(key);
    const thread: ThreadRef = { kind: "dm", id: item.threadId };
    // a note is not a way out of a stricter room (ADR-0079)
    const mode = stricterMode(modeIn(input, { kind: "channel", id: input.channelId }), modeIn(input, thread));
    const turn = await runBotTurn({
      ...input,
      ...bindTurn(input, item.botId, mode),
      thread,
      botId: item.botId,
      humanId: humanIdOf(author),
      onStatus: input.onStatus,
      onEvent: input.onEvent
        ? (event) => input.onEvent!(item.botId, event)
        : undefined,
      onToolDone: input.onToolDone
        ? (row) =>
            input.onToolDone!({ botId: item.botId, name: row.name, output: row.output })
        : undefined,
      onReceipt: (receipt) => input.onReceipt?.({ botId: item.botId, ...receipt }),
    });
    dms.push({
      threadId: item.threadId,
      botId: item.botId,
      text: turn.text,
      error: turn.error,
    });
    if (turn.error || !turn.text.trim()) continue;
    const other = item.threadId.split("__").find((id) => id !== item.botId);
    if (!other || other === "human") continue;
    await postToDm({
      store: input.store,
      nextId: input.nextId,
      now: input.now,
      from: { kind: "bot", botId: item.botId },
      to: { kind: "bot", botId: other },
      text: turn.text,
    });
  }

  return { woken: posted.woken, replies, dms, held, ignored };
}

export async function dispatchDm(
  input: DispatchBase & {
    from: Participant;
    to: Participant;
    text: string;
    threadId?: string;
  },
): Promise<{
  threadId: string;
  woken: string[];
  replies: { botId: string; text: string; error?: string }[];
}> {
  const posted = await postToDm({
    store: input.store,
    nextId: input.nextId,
    now: input.now,
    from: input.from,
    to: input.to,
    text: input.text,
    threadId: input.threadId,
  });
  input.onWoken?.(posted.woken);
  const replies: { botId: string; text: string; error?: string }[] = [];
  const dmHuman =
    input.from.kind === "human"
      ? input.from
      : input.to.kind === "human"
        ? input.to
        : undefined;
  for (const botId of posted.woken) {
    const turn = await runBotTurn({
      ...input,
      ...bindTurn(input, botId, modeIn(input, { kind: "dm", id: posted.threadId })),
      thread: { kind: "dm", id: posted.threadId },
      botId,
      humanId: dmHuman ? humanIdOf(dmHuman) : undefined,
      onStatus: input.onStatus,
      onEvent: input.onEvent
        ? (event) => input.onEvent!(botId, event)
        : undefined,
      onToolDone: input.onToolDone
        ? (row) => input.onToolDone!({ botId, name: row.name, output: row.output })
        : undefined,
      onReceipt: (receipt) => input.onReceipt?.({ botId, ...receipt }),
    });
    replies.push({ botId, text: turn.text, error: turn.error });
    if (!turn.error && turn.text.trim()) {
      await postToDm({
        store: input.store,
        nextId: input.nextId,
        now: input.now,
        from: { kind: "bot", botId },
        to: input.from.kind === "bot" && input.from.botId === botId ? input.to : input.from,
        text: turn.text,
        threadId: posted.threadId,
      });
    }
  }
  return { threadId: posted.threadId, woken: posted.woken, replies };
}
