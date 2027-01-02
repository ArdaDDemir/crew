import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachDiscord, type DiscordConnect } from "./attach";
import type { DiscordInbound } from "./map";
import { createDiscordQueue } from "./queue";

test("attachDiscord noops without discord.json", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "crew-discord-attach-"));
  const got = await attachDiscord({
    cwd,
    say: async () => ({ replies: [] }),
    botName: (id) => id,
  });
  expect(got).toEqual({ started: false, reason: "no discord.json" });
});

test("attachDiscord noops without token", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "crew-discord-attach-"));
  mkdirSync(join(cwd, ".crew"), { recursive: true });
  writeFileSync(
    join(cwd, ".crew", "discord.json"),
    `${JSON.stringify({ guildId: "g1", channels: { "111": "landing" }, humans: { "222": "arda" } })}\n`,
  );
  const got = await attachDiscord({
    cwd,
    env: {},
    say: async () => ({ replies: [] }),
    botName: (id) => id,
  });
  expect(got.started).toBe(false);
  expect(got.reason).toMatch(/token/i);
});

test("attachDiscord connects when token and mapping exist", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "crew-discord-attach-"));
  mkdirSync(join(cwd, ".crew"), { recursive: true });
  writeFileSync(
    join(cwd, ".crew", "discord.json"),
    `${JSON.stringify({
      guildId: "g1",
      tokenEnv: "DISCORD_BOT_TOKEN",
      channels: { "111": "landing" },
      humans: { "222": "arda" },
      webhooks: { landing: "https://discord.com/api/webhooks/1/tok" },
    })}\n`,
  );
  let connected = "";
  const got = await attachDiscord({
    cwd,
    env: { DISCORD_BOT_TOKEN: "secret" },
    say: async () => ({ replies: [] }),
    botName: (id) => id,
    connect: async ({ token }) => {
      connected = token;
    },
  });
  expect(got).toEqual({ started: true });
  expect(connected).toBe("secret");
});

test("attach webhook 429 retries without blocking the Crew say", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "crew-discord-attach-"));
  mkdirSync(join(cwd, ".crew"), { recursive: true });
  writeFileSync(
    join(cwd, ".crew", "discord.json"),
    `${JSON.stringify({
      guildId: "g1",
      tokenEnv: "DISCORD_BOT_TOKEN",
      channels: { "111": "landing" },
      humans: { "222": "arda" },
      webhooks: { landing: "https://discord.com/api/webhooks/1/tok" },
    })}\n`,
  );
  const sleeps: number[] = [];
  const queue = createDiscordQueue({
    sleep: async (ms) => {
      sleeps.push(ms);
      await new Promise((r) => setTimeout(r, 40));
    },
  });
  let fetches = 0;
  const fetchFn = async () => {
    fetches += 1;
    if (fetches === 1) {
      return new Response(JSON.stringify({ retry_after: 1 }), {
        status: 429,
        headers: { "Retry-After": "1" },
      });
    }
    return new Response(null, { status: 204 });
  };
  let onMessage: ((msg: DiscordInbound) => Promise<void>) | undefined;
  const got = await attachDiscord({
    cwd,
    env: { DISCORD_BOT_TOKEN: "secret" },
    say: async () => ({ replies: [{ botId: "coder", text: "hero" }] }),
    botName: (id) => (id === "coder" ? "Coder" : id),
    fetchFn,
    queue,
    connect: async ({ onMessage: om }) => {
      onMessage = om;
    },
  });
  expect(got).toEqual({ started: true });
  const t0 = Date.now();
  await onMessage!({
    guildId: "g1",
    channelId: "111",
    authorId: "222",
    content: "@coder hi",
  });
  expect(Date.now() - t0).toBeLessThan(30);
  await queue.idle();
  expect(fetches).toBe(2);
  expect(sleeps[0]).toBe(1000);
});

/** An office on Discord where account 1 is the owner and account 2 is Ada. */
async function attached(opts: Partial<Parameters<typeof attachDiscord>[0]> = {}) {
  const cwd = await mkdtemp(join(tmpdir(), "crew-discord-ask-"));
  mkdirSync(join(cwd, ".crew"), { recursive: true });
  const map = { guildId: "9", channels: { "8": "landing" }, humans: { "1": "human", "2": "ada" } };
  writeFileSync(join(cwd, ".crew", "discord.json"), JSON.stringify(map));
  const sent: string[] = [];
  let gateway: Parameters<DiscordConnect>[0];
  await attachDiscord({
    cwd,
    env: { DISCORD_BOT_TOKEN: "sample-token" },
    say: async () => ({ replies: [] }),
    botName: (id) => id,
    fetchFn: async (_url, init) => {
      sent.push(String(init?.body ?? ""));
      return new Response(null, { status: 204 });
    },
    connect: async (input) => void (gateway = input),
    ...opts,
  });
  return {
    sent,
    write: (authorId: string, content: string) => gateway.onMessage({ guildId: "9", channelId: "8", authorId, content }),
    /** What Discord shows after this account pressed the button. */
    press: async (userId: string, decision: string) => {
      sent.length = 0;
      await gateway.onInteraction!({ id: "i", token: "t", userId, customId: `crew:${decision}:a1`, channelId: "8" });
      return (JSON.parse(sent.join()) as { data: { content: string } }).data.content;
    },
  };
}

test("only the owner says yes on Discord, whoever wrote last", async () => {
  const counted: string[] = [];
  const { write, press } = await attached({
    onAskDecision: ({ decision, askId }) => {
      counted.push(`${decision} ${askId}`);
      return true;
    },
  });
  await write("2", "@coder write the page");
  await write("3", "hello"); // nobody that the office knows
  for (const decision of ["allow", "always", "deny"]) {
    expect(await press("3", decision)).toBe("Only people of this office can answer.");
  }
  for (const decision of ["allow", "always"]) expect(await press("2", decision)).toBe("Only the owner can allow this.");
  expect(counted).toEqual([]);

  expect(await press("2", "deny")).toBe("Crew: deny.");
  expect(await press("1", "allow")).toBe("Crew: allow.");
  expect(await press("1", "always")).toBe("Crew: always.");
  expect(counted).toEqual(["deny a1", "allow a1", "always a1"]);
});

test("a job that the office refuses does not end it", async () => {
  const { write } = await attached({
    say: async () => {
      throw new Error("nobody works here");
    },
  });
  await write("1", "@coder hi");
});
