import { expect, test } from "bun:test";
import type { CrewEvent } from "./events";
import { buildHistory } from "./prompt";
import { planUndo, turnPatches, type Patch } from "./undo";

let n = 0;
const event = (type: string, payload: Record<string, unknown>): CrewEvent => ({
  v: 1,
  id: `e${++n}`,
  ts: "t",
  thread: { kind: "channel", id: "landing" },
  type,
  parent: null,
  payload,
});
const patch = (botId: string, path: string, old_text: string, new_text: string, output = `patched ${path}`) => [
  event("tool.requested", { botId, name: "apply_patch", args: { path, old_text, new_text } }),
  event("tool.completed", { botId, name: "apply_patch", output }),
];
const plan = (patches: Patch[], files: Record<string, string | null>) =>
  planUndo(patches, (path) => files[path] ?? null);

test("only the patches that this turn of this person applied are undone", () => {
  const receipt = event("turn.receipt", { botId: "coder" });
  const events = [
    event("bot.turn.started", { botId: "coder" }),
    ...patch("coder", "old.ts", "", "earlier turn"),
    event("turn.receipt", { botId: "coder" }),
    event("bot.turn.started", { botId: "coder" }),
    event("bot.turn.started", { botId: "designer" }),
    ...patch("coder", "a.ts", "1", "2"),
    ...patch("designer", "b.md", "x", "y"),
    ...patch("coder", "c.ts", "1", "2", "tool error (apply_patch): old_text not found"),
    ...patch("coder", "d.ts", "1", "2", "permission denied for apply_patch. Do not retry"),
    receipt,
  ];
  expect(turnPatches(events, receipt.id).map((p) => p.path)).toEqual(["a.ts"]);
  expect(turnPatches(events, "nope")).toEqual([]);
});

test("patches come off in reverse, and a file the turn created goes away", () => {
  const patches: Patch[] = [
    { path: "new.ts", oldText: "", newText: "one\n" },
    { path: "new.ts", oldText: "one", newText: "two" },
    { path: "a.ts", oldText: "red", newText: "blue" },
  ];
  expect(plan(patches, { "new.ts": "two\n", "a.ts": "color: blue;\r\n" })).toEqual({
    files: [
      { path: "a.ts", text: "color: red;\r\n" },
      { path: "new.ts", text: null },
    ],
    conflicts: [],
  });
});

test("deleted text goes back where it was", () => {
  const cut: Patch = { path: "a.ts", oldText: "b();\n", newText: "", place: { before: "a();\n", after: "c();\n" } };
  expect(plan([cut], { "a.ts": "a();\nc();\n" }).files).toEqual([{ path: "a.ts", text: "a();\nb();\nc();\n" }]);
  // the lines around it moved on one side: still clear
  expect(plan([cut], { "a.ts": "a();\nd();\n" }).files).toEqual([{ path: "a.ts", text: "a();\nb();\nd();\n" }]);
});

test("the place decides when the new text appears twice", () => {
  const p: Patch = { path: "a.ts", oldText: "1", newText: "2", place: { before: "y=", after: ";" } };
  expect(plan([p], { "a.ts": "x=2;y=2;" }).files).toEqual([{ path: "a.ts", text: "x=2;y=1;" }]);
});

test("one file that changed since stops the whole undo", () => {
  const patches: Patch[] = [
    { path: "a.ts", oldText: "1", newText: "2" },
    { path: "b.ts", oldText: "", newText: "made by the bot" },
    { path: "c.ts", oldText: "1", newText: "2" },
  ];
  const got = plan(patches, { "a.ts": "2", "b.ts": "made by the bot, edited by you", "c.ts": null });
  expect(got).toEqual({ files: [], conflicts: ["c.ts", "b.ts"] });
});

test("text that also stands somewhere else is not mistaken for the patch", () => {
  const p: Patch = { path: "a.ts", oldText: "old", newText: "}", place: { before: "first {", after: "\nsecond" } };
  expect(plan([p], { "a.ts": "rewritten }" }).conflicts).toEqual(["a.ts"]);
});

test("the person reads in their history that the human undid the work", () => {
  const posted = (text: string, author: object) => event("message.posted", { text, author });
  const history = buildHistory(
    [
      posted("make it blue", { kind: "human" }),
      posted("I made it blue.", { kind: "bot", botId: "coder" }),
      event("turn.undone", { botId: "coder", receiptId: "r", files: ["a.css", "b.css"] }),
      posted("make it green", { kind: "human" }),
    ],
    "coder",
  ).map((m) => m.content);
  expect(history.slice(-3)).toEqual([
    "I made it blue.",
    "[engine] The human undid @coder's changes to a.css, b.css. Those files are as they were before that turn.",
    "human: make it green",
  ]);
});
