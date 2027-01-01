import { expect, test } from "bun:test";
import { dispatchChannelPost, dispatchDm } from "./dispatch";
import type { ChatMessage } from "./provider";
import { MemoryEventStore } from "./store";
import { MemoryWorkspace } from "./workspace";

function office() {
  const store = new MemoryEventStore();
  const workspace = new MemoryWorkspace();
  for (const [id, name] of [["coder", "Coder"], ["designer", "Designer"]] as const) workspace.addBot({ id, name });
  workspace.addChannel({
    id: "landing",
    leadBotId: "coder",
    memberBotIds: ["coder", "designer"],
    permissionMode: "auto-accept",
  });
  const prompts: ChatMessage[][] = [];
  let n = 0;
  const base = {
    store,
    workspace,
    provider: {
      async *complete({ messages }: { messages: ChatMessage[] }) {
        prompts.push(messages);
        yield { type: "text-delta" as const, text: "The button is blue." };
      },
    },
    tools: [],
    model: "test",
    workspaceRoot: "/proj",
    nextId: () => `evt_${++n}`,
    now: () => new Date(Date.UTC(2027, 0, 1) + ++n * 1000).toISOString(),
    ask: async () => "allow" as const,
    hasReviewer: false,
  };
  const room = { kind: "channel" as const, id: "landing" };
  return {
    prompts,
    log: () => JSON.stringify(store.read(room)),
    notes: () => store.read(room).filter((e) => e.type === "turn.receipt").map((e) => e.payload.privateMessage ?? false),
    dm: (text: string, humanId?: string) =>
      dispatchDm({ ...base, humanId, from: { kind: "human", humanId }, to: { kind: "bot", botId: "coder" }, text }),
    say: (text: string, humanId?: string) => dispatchChannelPost({ ...base, humanId, channelId: "landing", text }),
  };
}

test("a private message before a job in the room is mentioned on the receipt, once, and never quoted", async () => {
  const { dm, say, notes, log } = office();
  await dm("Use red for the button");
  await say("@coder make the button blue");
  await say("@coder thanks, now make it bigger");
  expect(notes()).toEqual([true, false]);
  expect(log()).not.toContain("red for");

  await dm("Actually keep it red");
  await say("@coder ship it");
  expect(notes()).toEqual([true, false, true]);
});

test("the others in the room learn that there was a private message, not what it said", async () => {
  const { dm, say, prompts } = office();
  await dm("Use red for the button");
  await say("@coder make the button blue");
  await say("@designer match the button");
  const seen = prompts.at(-1)!.map((m) => m.content).join("\n");
  expect(seen).toContain("[engine] @coder also had a private message from the human");
  expect(seen).not.toContain("Use red");
});

test("without a private message there is no note", async () => {
  const { say, notes } = office();
  await say("@coder make the button blue");
  expect(notes()).toEqual([false]);
});

test("a private message to someone else, or from someone else, is not mentioned", async () => {
  const { dm, say, notes } = office();
  await dm("Use red for the button", "guest");
  await say("@coder make the button blue");
  await dm("Use red for the button");
  await say("@designer make the button blue");
  expect(notes()).toEqual([false, false]);
});
