import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatEvent, PermissionMode, Provider } from "@crew/core";
import { attachDiscordHost } from "./discord-attach";
import { createHost, resolveAsk, roomView, sayChannel, sendDm, setMode, stopRun, type Host } from "./host";
import { inviteHuman, loadHumans, OWNER, saveHumans } from "./humans";
import { agreeToAll, ownChange, waiting } from "./project-trust";
import { defaultProviders, saveProviders } from "./providers";

const ADA = "ada";

/** Writes the file that the last line of the message names. */
function writer(): Provider {
  return {
    async *complete({ messages }): AsyncIterable<ChatEvent> {
      const file = /write ([\w-]+\.txt)/.exec(messages.map((m) => String(m.content ?? "")).reverse().join("\n"))?.[1];
      const wrote = messages.some((m) => m.role === "tool");
      if (file && !wrote) {
        yield { type: "tool-call", id: "1", name: "apply_patch", arguments: JSON.stringify({ path: file, old_text: "", new_text: "x\u202e" }) };
      } else yield { type: "text-delta", text: "done" };
      yield { type: "done" };
    },
  };
}

function office(mode: PermissionMode, opts: Partial<Parameters<typeof createHost>[0]> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "crew-guest-"));
  const host = createHost({ cwd, home: cwd, provider: writer(), asksHuman: true, ...opts });
  host.workspace.addBot({ id: "coder", name: "Coder" });
  for (const id of ["landing", "ops"]) {
    host.workspace.addChannel({ id, leadBotId: "coder", memberBotIds: ["coder"], permissionMode: mode });
  }
  agreeToAll(host);
  return { cwd, host, has: (file: string) => existsSync(join(cwd, file)) };
}

const say = (host: Host, room: string, text: string, humanId?: string) =>
  sayChannel(host, room, text, undefined, undefined, undefined, humanId);

/** The id of the question that waits in this thread. */
async function question(host: Host, thread: string): Promise<string> {
  for (let i = 0; i < 200; i++) {
    const found = [...host.asks].find(([, ask]) => ask.thread.id === thread);
    if (found) return found[0];
    await Bun.sleep(10);
  }
  throw new Error(`no question in ${thread}`);
}

test("a job of an invited person asks the owner, whatever the mode of the room", async () => {
  for (const mode of ["auto-accept", "full-access"] as const) {
    const { host, has } = office(mode);
    const job = say(host, "landing", "write hers.txt", ADA);
    const id = await question(host, "landing");
    expect(has("hers.txt")).toBe(false);
    resolveAsk(host, "allow", id);
    await job;
    expect(has("hers.txt")).toBe(true);

    await say(host, "landing", "write mine.txt"); // the owner's own job does not ask
    expect(has("mine.txt")).toBe(true);
  }
});

test("her private chats ask too", async () => {
  const { host, has } = office("auto-accept");
  const job = sendDm(host, "human", "coder", "write hers.txt", undefined, undefined, undefined, undefined, ADA);
  const thread = "user__ada__coder";
  ownChange(host, () => setMode(host, thread, "full-access"));
  const id = await question(host, thread);
  expect(has("hers.txt")).toBe(false);
  resolveAsk(host, "deny", id);
  await job;
  expect(has("hers.txt")).toBe(false);
});

test("the page of an invited person shows the mode that counts for them", async () => {
  const { host } = office("full-access");
  await sendDm(host, "human", "coder", "hello", undefined, undefined, undefined, undefined, ADA);
  ownChange(host, () => setMode(host, "user__ada__coder", "auto-accept"));
  const modes = (me: Parameters<typeof roomView>[1]) => {
    const { channels, dms } = roomView(host, me);
    return [...channels, ...dms].map((thread) => thread.permissionMode);
  };
  expect(modes(OWNER)).toEqual(["full-access", "full-access", "auto-accept"]);
  expect(modes({ id: ADA, handle: "Ada", owner: false })).toEqual(["supervised", "supervised", "supervised"]);
});

test("the owner reads the whole question, and whose job it is", async () => {
  const { cwd, host } = office("auto-accept");
  saveHumans(cwd, inviteHuman(loadHumans(cwd), { id: ADA, handle: "Ada" }).file);
  agreeToAll(host);
  const job = say(host, "landing", "write hers.txt", ADA);
  const id = await question(host, "landing");
  expect(roomView(host, OWNER).asks).toEqual([
    {
      id,
      kind: "channel",
      threadId: "landing",
      botId: "coder",
      tool: "apply_patch",
      args: { path: "hers.txt", old_text: "", new_text: "x\\u202e" },
      by: "Ada",
    },
  ]);
  stopRun(host);
  await job;
});

test("her job does not go to a CLI, which could not ask", async () => {
  let started = 0;
  const { cwd, host, has } = office("auto-accept", {
    harnessRun: async function* () {
      started++;
      yield JSON.stringify({ type: "result", subtype: "success", result: "done" });
    },
  });
  saveProviders(cwd, { ...defaultProviders(), claude: { enabled: true, binary: process.execPath } });
  host.workspace.updateBot("coder", { harness: "claude" });
  agreeToAll(host);
  await say(host, "landing", "hello");
  expect(started).toBe(1);
  const job = say(host, "landing", "write hers.txt", ADA);
  resolveAsk(host, "allow", await question(host, "landing"));
  await job;
  expect(started).toBe(1);
  expect(has("hers.txt")).toBe(true);
});

test("two jobs at once: what happens to one leaves the other alone", async () => {
  const { host, has } = office("supervised");
  const mine = say(host, "landing", "write mine.txt");
  const own = await question(host, "landing");
  const hers = say(host, "ops", "write hers.txt", ADA);
  await question(host, "ops");

  expect(stopRun(host, ADA)).toEqual({ stopped: true });
  await hers;
  expect([...host.asks.keys()]).toEqual([own]);
  expect(stopRun(host, ADA)).toEqual({ stopped: false }); // the other one is not hers

  resolveAsk(host, "allow", own);
  await mine;
  expect(has("mine.txt")).toBe(true);
  expect(has("hers.txt")).toBe(false);

  const again = [say(host, "landing", "write mine-2.txt"), say(host, "ops", "write hers-2.txt", ADA)];
  await question(host, "landing");
  await question(host, "ops");
  expect(stopRun(host)).toEqual({ stopped: true }); // the owner stops everything
  await Promise.all(again);
  expect(has("mine-2.txt") || has("hers-2.txt")).toBe(false);
});

test("Always from Discord is an answer of the owner, so the project does not wait for it again", async () => {
  const { cwd, host, has } = office("supervised");
  const humans = { "1": "human", "2": ADA };
  writeFileSync(join(cwd, ".crew", "discord.json"), JSON.stringify({ guildId: "9", channels: { "8": "landing" }, humans }));
  agreeToAll(host);
  const said: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    said.push(String(init?.body ?? ""));
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
  try {
    let gateway: Parameters<NonNullable<Parameters<typeof attachDiscordHost>[2]>>[0];
    await attachDiscordHost(host, { DISCORD_BOT_TOKEN: "sample-token" }, async (input) => void (gateway = input));
    const click = (userId: string, decision: string, askId: string) =>
      gateway.onInteraction!({ id: "i", token: "t", userId, customId: `crew:${decision}:${askId}`, channelId: "8" });
    const job = gateway!.onMessage({ guildId: "9", channelId: "8", authorId: "2", content: "write hers.txt" });
    const id = await question(host, "landing");
    await click("2", "always", id);
    await click("3", "allow", id);
    expect(host.asks.size).toBe(1);
    await click("1", "always", id);
    await job;
    expect(has("hers.txt")).toBe(true);
    expect(waiting(host)).toEqual([]);
  } finally {
    globalThis.fetch = real;
  }
  expect(said.join("\n")).toContain("owner");
});
