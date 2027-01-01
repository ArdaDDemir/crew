import { expect, test } from "bun:test";
import { MemoryEventStore } from "./store";
import { MemoryWorkspace } from "./workspace";
import { ScriptedProvider, type ChatEvent, type Provider } from "./provider";
import type { DiskWatch } from "./disk";
import { buildTurnReceipt, type TurnReceipt } from "./receipt";
import { runBotTurn, type Tool } from "./turn";

const patch = (path: string, old_text: string, new_text: string, output = `patched ${path}`) => ({
  name: "apply_patch",
  args: { path, old_text, new_text },
  output,
});
const shell = (command: string, output: string) => ({ name: "shell", args: { command }, output });

test("no calls: an empty receipt", () => {
  expect(buildTurnReceipt([])).toEqual({ files: [], failed: [], commands: [] });
});

test("reads are not evidence of a change", () => {
  const receipt = buildTurnReceipt([{ name: "read", args: { path: "a.ts" }, output: "x" }]);
  expect(receipt.files).toEqual([]);
});

test("counts only the lines a patch changed", () => {
  const receipt = buildTurnReceipt([patch("a.ts", "one\ntwo\nthree", "one\n2\n2.5\nthree")]);
  expect(receipt.files).toEqual([{ path: "a.ts", created: false, added: 2, removed: 1 }]);
});

test("an empty old_text is a new file, and a final newline is not a line", () => {
  const receipt = buildTurnReceipt([patch("a.md", "", "one\ntwo\n", "created a.md")]);
  expect(receipt.files).toEqual([{ path: "a.md", created: true, added: 2, removed: 0 }]);
});

test("two patches to one file are one row", () => {
  const receipt = buildTurnReceipt([
    patch("a.md", "", "one\n", "created a.md"),
    patch("./a.md", "one", "1"),
  ]);
  expect(receipt.files).toEqual([{ path: "a.md", created: true, added: 2, removed: 1 }]);
});

test("a failed or denied patch is never listed as a change", () => {
  const receipt = buildTurnReceipt([
    patch("a.ts", "x", "y", "tool error (apply_patch): old_text not found"),
    patch(".env", "", "K=1", "permission denied for apply_patch. Do not retry this tool."),
  ]);
  expect(receipt.files).toEqual([]);
  expect(receipt.failed).toEqual(["a.ts", ".env"]);
});

test("a patch that works after a failed try is a change, not a failure", () => {
  const receipt = buildTurnReceipt([
    patch("a.ts", "x", "y", "tool error (apply_patch): old_text not found"),
    patch("a.ts", "z", "y"),
  ]);
  expect(receipt.files.map((f) => f.path)).toEqual(["a.ts"]);
  expect(receipt.failed).toEqual([]);
});

test("commands carry the exit result and the last lines", () => {
  const receipt = buildTurnReceipt([
    shell("bun test", "exit 0\na\nb\nc\n 3 pass\n 0 fail\n"),
    shell("npm run lint", "exit 2\nboom"),
    shell("sleep 99", "timed out after 30000ms: sleep 99"),
    shell("rm -rf /", "permission denied for shell. Do not retry this tool."),
  ]);
  expect(receipt.commands.map((c) => [c.command, c.ok])).toEqual([
    ["bun test", true],
    ["npm run lint", false],
    ["sleep 99", false],
  ]);
  expect(receipt.commands[0]?.tail).toBe("b\nc\n 3 pass\n 0 fail");
  expect(receipt.commands[2]?.tail).toContain("timed out");
});

const patchTool: Tool = {
  name: "apply_patch",
  description: "",
  parameters: {},
  async execute(args) {
    return `created ${String(args.path)}`;
  },
};

async function turn(provider: Provider, extra: { disk?: DiskWatch } = {}) {
  const store = new MemoryEventStore();
  const workspace = new MemoryWorkspace();
  workspace.addBot({ id: "coder", name: "Coder" });
  workspace.addChannel({
    id: "landing",
    leadBotId: "coder",
    memberBotIds: ["coder"],
    permissionMode: "auto-accept",
  });
  const thread = { kind: "channel" as const, id: "landing" };
  const live: (TurnReceipt & { id: string })[] = [];
  let n = 0;
  await runBotTurn({
    ...extra,
    store,
    workspace,
    provider,
    tools: [patchTool],
    nextId: () => `evt_${++n}`,
    now: () => "t",
    thread,
    botId: "coder",
    model: "test",
    workspaceRoot: "/proj",
    ask: async () => "allow",
    hasReviewer: false,
    onReceipt: (receipt) => live.push(receipt),
  });
  const logged = store.read(thread).filter((e) => e.type === "turn.receipt");
  return { live, logged };
}

const CLAIM: ChatEvent = { type: "text-delta", text: "I patched index.html and the tests pass." };

test("a bot that only claims a patch gets an empty receipt", async () => {
  const { live, logged } = await turn(new ScriptedProvider([[CLAIM]]));
  expect(logged.length).toBe(1);
  expect(logged[0]?.payload).toEqual({ botId: "coder", files: [], failed: [], commands: [] });
  expect(live).toEqual([{ id: logged[0]!.id, files: [], failed: [], commands: [] }]);
});

test("files written before the model failed are still on the receipt", async () => {
  const { logged } = await turn(
    new ScriptedProvider([
      [
        {
          type: "tool-call",
          id: "c1",
          name: "apply_patch",
          arguments: JSON.stringify({ path: "index.html", old_text: "", new_text: "<p>hi</p>" }),
        },
      ],
      [{ type: "error", message: "502" }],
    ]),
  );
  expect(logged[0]?.payload.files).toEqual([
    { path: "index.html", created: true, added: 1, removed: 0 },
  ]);
});

test("a harness runs its own tools, so the engine gives no receipt", async () => {
  const provider: Provider = {
    runsOwnTools: true,
    async *complete() {
      yield CLAIM;
    },
  };
  const { live, logged } = await turn(provider);
  expect(logged).toEqual([]);
  expect(live).toEqual([]);
});

test("the receipt adds up the tokens and the cost of every model call in the turn", async () => {
  const read: ChatEvent = { type: "tool-call", id: "r", name: "nope", arguments: "{}" };
  const { logged } = await turn(
    new ScriptedProvider([
      [read, { type: "usage", input: 100, output: 10, cost: 0.002 }],
      [CLAIM, { type: "usage", input: 120, output: 30, cost: 0.003 }],
    ]),
  );
  expect(logged[0]?.payload.usage).toEqual({ input: 220, output: 40, cost: 0.005 });
});

test("a cost that is known for only some calls is not shown as the total", async () => {
  const read: ChatEvent = { type: "tool-call", id: "r", name: "nope", arguments: "{}" };
  const { logged } = await turn(
    new ScriptedProvider([
      [read, { type: "usage", input: 100, output: 10, cost: 0.002 }],
      [CLAIM, { type: "usage", input: 120, output: 30 }],
    ]),
  );
  expect(logged[0]?.payload.usage).toEqual({ input: 220, output: 40 });
});

test("a harness with a disk watch gets a receipt from the disk, whatever it claims", async () => {
  const steps: string[] = [];
  const disk: DiskWatch = {
    enter: (botId) => ({
      look: async () => void steps.push(`look ${botId}`),
      report: async () => {
        steps.push("report");
        return { checked: true, alongside: [], changes: [{ path: "real.txt", before: "a\n", after: "b\n" }] };
      },
      leave: () => void steps.push("leave"),
    }),
  };
  const provider: Provider = {
    runsOwnTools: true,
    async *complete() {
      steps.push("work");
      yield CLAIM;
    },
  };
  const { live, logged } = await turn(provider, { disk });
  expect(steps).toEqual(["look coder", "work", "report", "leave"]);
  expect(live[0]).toMatchObject({
    files: [{ path: "real.txt", created: false, added: 1, removed: 1 }],
    disk: { checked: true, alongside: [], undo: true },
  });
  expect(logged[0]?.payload.files).toEqual(live[0]!.files);
});

test("a person whose tools the engine runs is in the folder only from the first tool that can write", async () => {
  const entered: string[] = [];
  const disk: DiskWatch = {
    enter: (botId) => {
      entered.push(botId);
      return { look: async () => {}, report: async () => ({ checked: false }), leave: () => void entered.push("left") };
    },
  };
  await turn(new ScriptedProvider([[CLAIM]]), { disk });
  expect(entered).toEqual([]);
  const patch = { path: "index.html", old_text: "", new_text: "<p>hi</p>" };
  const { logged } = await turn(
    new ScriptedProvider([
      [{ type: "tool-call", id: "c1", name: "apply_patch", arguments: JSON.stringify(patch) }],
      [CLAIM],
    ]),
    { disk },
  );
  expect(entered).toEqual(["coder", "left"]);
  expect(logged[0]?.payload.disk).toBeUndefined();
});
