import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedProvider } from "@crew/core";
import { createHost, readThread, sayChannel, threadDiff } from "./host";
import { undoTurn } from "./undo";

/** One turn that creates new.txt, edits a.txt, and deletes a line from b.txt. */
async function office() {
  // one level down, so "../" still lands in this test's own folder
  const cwd = join(await mkdtemp(join(tmpdir(), "crew-undo-")), "project");
  mkdirSync(cwd);
  writeFileSync(join(cwd, "a.txt"), "red\r\n");
  writeFileSync(join(cwd, "b.txt"), "one\ntwo\nthree\n");
  const call = (id: string, path: string, old_text: string, new_text: string) => ({
    type: "tool-call" as const,
    id,
    name: "apply_patch",
    arguments: JSON.stringify({ path, old_text, new_text }),
  });
  const provider = new ScriptedProvider([
    [
      call("1", "new.txt", "", "hello\n"),
      call("2", "a.txt", "red", "blue"),
      call("3", "b.txt", "two\n", ""),
      { type: "done" },
    ],
    [{ type: "text-delta", text: "I changed three files." }, { type: "done" }],
  ]);
  const host = createHost({ cwd, home: cwd, provider });
  host.workspace.addBot({ id: "coder", name: "Coder" });
  host.workspace.addChannel({
    id: "landing",
    leadBotId: "coder",
    memberBotIds: ["coder"],
    permissionMode: "auto-accept",
  });
  await sayChannel(host, "landing", "go");
  const receipt = () =>
    readThread(host, "channel", "landing", { thinking: false, verbose: false }).find(
      (row) => row?.type === "receipt",
    ) as { id: string; undone: boolean };
  return { host, receipt, undo: () => undoTurn(host, "channel", "landing", receipt().id), at: (f: string) => join(cwd, f) };
}

test("undo puts every file of the turn back, byte for byte, and says so in the log", async () => {
  const { receipt, undo, at } = await office();
  expect(readFileSync(at("b.txt"), "utf8")).toBe("one\nthree\n");
  expect(receipt().undone).toBe(false);
  expect(undo().files.sort()).toEqual(["a.txt", "b.txt", "new.txt"]);
  expect(existsSync(at("new.txt"))).toBe(false);
  expect(readFileSync(at("a.txt"), "utf8")).toBe("red\r\n");
  expect(readFileSync(at("b.txt"), "utf8")).toBe("one\ntwo\nthree\n");
  expect(receipt().undone).toBe(true);
  expect(undo).toThrow("already undone");
});

test("a file you edited since is named, and nothing is touched", async () => {
  const { receipt, undo, at } = await office();
  writeFileSync(at("new.txt"), "hello\nmy own line\n");
  expect(undo).toThrow("new.txt changed after this turn");
  expect(readFileSync(at("new.txt"), "utf8")).toBe("hello\nmy own line\n");
  expect(readFileSync(at("a.txt"), "utf8")).toBe("blue\r\n");
  expect(receipt().undone).toBe(false);
});

test("the log cannot send undo outside the project or into secrets", async () => {
  const { host, at } = await office();
  symlinkSync(at(".."), at("link"), "junction");
  for (const [i, path] of ["../outside.txt", ".env", "link/behind.txt"].entries()) {
    const base = { v: 1 as const, ts: "t", thread: { kind: "channel" as const, id: "landing" }, parent: null };
    host.store.append({ ...base, id: `s${i}`, type: "bot.turn.started", payload: { botId: "x" } });
    host.store.append({
      ...base,
      id: `q${i}`,
      type: "tool.requested",
      payload: { botId: "x", name: "apply_patch", args: { path, old_text: "", new_text: "keep me" } },
    });
    host.store.append({ ...base, id: `c${i}`, type: "tool.completed", payload: { botId: "x", name: "apply_patch", output: "ok" } });
    host.store.append({ ...base, id: `r${i}`, type: "turn.receipt", payload: { botId: "x", files: [] } });
    writeFileSync(at(path), "keep me");
    expect(() => undoTurn(host, "channel", "landing", `r${i}`)).toThrow("outside what Crew may write");
    expect(readFileSync(at(path), "utf8")).toBe("keep me");
  }
});

test("an unknown receipt or a turn without patches has nothing to undo", async () => {
  const { host } = await office();
  expect(() => undoTurn(host, "channel", "landing", "nope")).toThrow("nothing to undo");
});

test("one file under two spellings is one file", async () => {
  const { host, at } = await office();
  const base = { v: 1 as const, ts: "t", thread: { kind: "channel" as const, id: "landing" }, parent: null };
  host.store.append({ ...base, id: "s", type: "bot.turn.started", payload: { botId: "x" } });
  for (const [path, old_text, new_text] of [
    ["c.txt", "1", "one"],
    ["web/../c.txt", "2", "two"],
  ]) {
    host.store.append({ ...base, id: `q${path}`, type: "tool.requested", payload: { botId: "x", name: "apply_patch", args: { path, old_text, new_text } } });
    host.store.append({ ...base, id: `c${path}`, type: "tool.completed", payload: { botId: "x", name: "apply_patch", output: "ok" } });
  }
  host.store.append({ ...base, id: "r", type: "turn.receipt", payload: { botId: "x", files: [] } });
  writeFileSync(at("c.txt"), "one two");
  expect(undoTurn(host, "channel", "landing", "r").files).toEqual(["c.txt"]);
  expect(readFileSync(at("c.txt"), "utf8")).toBe("1 2");
});

test("the file list says which change was undone", async () => {
  const { host, undo } = await office();
  expect(threadDiff(host, "channel", "landing").map((row) => row.undone)).toEqual([undefined, undefined, undefined]);
  undo();
  expect(threadDiff(host, "channel", "landing").map((row) => row.undone)).toEqual([true, true, true]);
});
