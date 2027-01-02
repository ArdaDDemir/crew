import { loadDiscordConfig } from "./config";
import { handleDiscordInbound, type DiscordAsk, type DiscordDm, type DiscordSay } from "./bridge";
import type { DiscordInbound } from "./map";
import { mapInbound } from "./map";
import { executeDiscordWebhook } from "./webhook";
import { askCardPayload, decideAskClick, type AskClick } from "./ask";
import type { DiscordConnect } from "./live";
import type { FetchFn } from "./rest";
import { createDiscordQueue, type DiscordQueue } from "./queue";

export type { DiscordConnect };

/** What goes wrong with one message must not end the office. */
function guarded<T>(handle: (row: T) => Promise<void>): (row: T) => Promise<void> {
  return (row) => handle(row).catch((err) => console.warn(`discord: ${err instanceof Error ? err.message : err}`));
}

export async function attachDiscord(input: {
  cwd: string;
  env?: NodeJS.ProcessEnv;
  say: DiscordSay;
  dm?: DiscordDm;
  botName: (botId: string) => string;
  connect?: DiscordConnect;
  fetchFn?: FetchFn;
  queue?: DiscordQueue;
  /** False when that request is no longer waiting. */
  onAskDecision?: (click: AskClick) => boolean;
}): Promise<{ started: boolean; reason?: string }> {
  const cfg = loadDiscordConfig(input.cwd);
  if (!cfg) return { started: false, reason: "no discord.json" };
  const env = input.env ?? process.env;
  const token = String(env[cfg.tokenEnv] ?? "").trim();
  if (!token) return { started: false, reason: `missing ${cfg.tokenEnv}` };
  const fetchFn = input.fetchFn ?? fetch;
  const queue =
    input.queue ??
    createDiscordQueue({
      onDrop: (dest) => {
        console.warn(`discord outbound dropped after rate limits: ${dest}`);
      },
    });
  const onMessage = async (msg: DiscordInbound) => {
    const mapped = mapInbound(cfg, msg);
    const hook = mapped.crewChannelId ? cfg.webhooks[mapped.crewChannelId] : undefined;
    const onAsk: DiscordAsk = (botId, tool, args, askId) => {
      queue.enqueue(`channel:${msg.channelId}`, () =>
        import("./rest").then(({ postDiscordMessage }) =>
          postDiscordMessage(token, msg.channelId, askCardPayload(botId, tool, args, askId), fetchFn),
        ),
      );
    };
    await handleDiscordInbound({
      cfg,
      msg,
      say: (channelId, text, humanId) => input.say(channelId, text, humanId, onAsk),
      dm: input.dm
        ? (botId, text, humanId) => input.dm!(botId, text, humanId, onAsk)
        : undefined,
      botName: input.botName,
      postWebhook: async (row) => {
        if (hook) queue.enqueue(hook, () => executeDiscordWebhook(hook, row, fetchFn));
      },
      postSystem: async (text) => {
        if (hook) {
          queue.enqueue(hook, () =>
            executeDiscordWebhook(hook, { username: "Crew", content: text }, fetchFn),
          );
        }
      },
      postDm: async (text) => {
        queue.enqueue(`user:${msg.authorId}`, () =>
          import("./rest").then(({ sendDiscordUserDm }) =>
            sendDiscordUserDm(token, msg.authorId, text, fetchFn),
          ),
        );
      },
    });
  };
  const onInteraction = async (row: {
    id: string;
    token: string;
    userId: string;
    customId: string;
    channelId: string;
  }) => {
    const humanId = cfg.humans[row.userId];
    const click = decideAskClick({ customId: row.customId, humanId });
    const { respondDiscordInteraction } = await import("./rest");
    if (!click) {
      const content = humanId ? "Only the owner can allow this." : "Only people of this office can answer.";
      await respondDiscordInteraction(row.id, row.token, { type: 4, data: { content, flags: 64 } }, fetchFn);
      return;
    }
    const settled = input.onAskDecision?.(click) ?? true;
    const content = settled ? `Crew: ${click.decision}.` : "Crew: that request is no longer waiting.";
    await respondDiscordInteraction(
      row.id,
      row.token,
      { type: 7, data: { content, components: [] } },
      fetchFn,
    );
  };
  const connect = input.connect ?? (await import("./live")).startDiscordGateway;
  await connect({ token, onMessage: guarded(onMessage), onInteraction: guarded(onInteraction) });
  return { started: true };
}
