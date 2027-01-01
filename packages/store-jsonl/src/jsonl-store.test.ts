import { expect, test } from "bun:test";
import { readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CrewEvent } from "@crew/core";
import { JsonlEventStore } from "./jsonl-store";

function evt(id: string, thread: CrewEvent["thread"], type: string): CrewEvent {
  return {
    v: 1,
    id,
    ts: "2026-08-27T12:00:00.000Z",
    thread,
    type,
    parent: null,
    payload: { id },
  };
}

test("appends JSONL and reads it back without rewriting earlier lines", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-jsonl-"));
  const store = new JsonlEventStore(dir);
  const thread = { kind: "channel" as const, id: "landing" };

  store.append(evt("evt_1", thread, "message.posted"));
  const first = await readFile(join(dir, "channel-landing.jsonl"), "utf8");
  store.append(evt("evt_2", thread, "bot.woken"));
  const second = await readFile(join(dir, "channel-landing.jsonl"), "utf8");

  expect(second.startsWith(first)).toBe(true);
  expect(store.read(thread).map((e) => e.id)).toEqual(["evt_1", "evt_2"]);
});

test("DM logs use dm-<threadId>.jsonl", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-jsonl-"));
  const store = new JsonlEventStore(dir);
  const thread = { kind: "dm" as const, id: "designer__lead" };
  store.append(evt("evt_1", thread, "dm.opened"));
  const text = await readFile(join(dir, "dm-designer__lead.jsonl"), "utf8");
  expect(JSON.parse(text.trim()).id).toEqual("evt_1");
});

test("listThreads finds channel and dm logs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-jsonl-"));
  const store = new JsonlEventStore(dir);
  store.append(evt("e1", { kind: "channel", id: "landing" }, "message.posted"));
  store.append(evt("e2", { kind: "dm", id: "coder__designer" }, "dm.opened"));
  const ids = store.listThreads().map((t) => `${t.kind}:${t.id}`).sort();
  expect(ids).toEqual(["channel:landing", "dm:coder__designer"]);
});

test("unknown thread reads as empty", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-jsonl-"));
  const store = new JsonlEventStore(dir);
  expect(store.read({ kind: "channel", id: "missing" })).toEqual([]);
});

test("a thread id is a name, not a path to another log", async () => {
  const dir = join(await mkdtemp(join(tmpdir(), "crew-jsonl-")), "logs");
  const store = new JsonlEventStore(dir);
  store.append(evt("evt_1", { kind: "dm", id: "human__coder" }, "message.posted"));
  for (const id of ["../logs/dm-human__coder", "x/../../logs/dm-human__coder", "x\\..\\dm-human__coder", "human__coder.jsonl:x"]) {
    expect(() => store.read({ kind: "dm", id })).toThrow("invalid thread");
    expect(() => store.append(evt("evt_2", { kind: "channel", id }, "message.posted"))).toThrow("invalid thread");
  }
});

// links to files need a right on Windows that most people there do not have
test.skipIf(process.platform === "win32")("a log is for you alone, and a link in its place is not followed", async () => {
  const base = await mkdtemp(join(tmpdir(), "crew-jsonl-"));
  const logs = join(base, "logs");
  const store = new JsonlEventStore(logs);
  const landing = { kind: "channel" as const, id: "landing" };
  store.append(evt("evt_1", landing, "message.posted"));
  expect(statSync(logs).mode & 0o777).toBe(0o700);
  expect(statSync(join(logs, "channel-landing.jsonl")).mode & 0o777).toBe(0o600);

  // a shell would run a "$(command)" that somebody says
  const bashrc = join(base, ".bashrc");
  writeFileSync(bashrc, "mine");
  symlinkSync(bashrc, join(logs, "channel-trap.jsonl"));
  const trap = { kind: "channel" as const, id: "trap" };
  expect(() => store.append(evt("evt_2", trap, "message.posted"))).toThrow("is a link");
  expect(readFileSync(bashrc, "utf8")).toBe("mine");
  expect(store.read(trap)).toEqual([]);
  expect(store.listThreads()).toEqual([landing]);
});
