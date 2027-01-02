import { afterEach, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedProvider } from "@crew/core";
import { createChannel, sayChannel } from "./host";
import { ownerFetch } from "./office-key";
import { agreeToAll } from "./project-trust";
import { defaultProviders, saveProviders } from "./providers";
import { startServer } from "./server";

let stop = () => {};
afterEach(() => stop());

async function office() {
  const cwd = await mkdtemp(join(tmpdir(), "crew-accounts-"));
  const envs: (Record<string, string> | undefined)[] = [];
  const { server, url, host } = startServer({
    cwd,
    home: cwd,
    port: 0,
    publicDir: join(import.meta.dir, "..", "public"),
    provider: new ScriptedProvider([]),
  });
  // never the real CLI
  host.harnessRun = async function* (_argv, opts) {
    envs.push(opts.env);
    yield '{"type":"result","subtype":"success","result":"Done."}';
  };
  stop = () => server.stop(true);
  saveProviders(cwd, { ...defaultProviders(), claude: { enabled: true, binary: "claude" } });
  host.workspace.addBot({ id: "coder", name: "Coder", harness: "claude" });
  createChannel(host, { id: "landing", memberBotIds: ["coder"], leadBotId: "coder" });
  agreeToAll(host);
  const send = async (method: string, path: string, body?: unknown) => {
    const headers = { "Content-Type": "application/json" };
    const res = await ownerFetch(host.key)(`${url}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, text: await res.text() };
  };
  return { envs, host, send };
}

test("a person works with the default account, or with their own", async () => {
  const { envs, host, send } = await office();
  await sayChannel(host, "landing", "@coder go");
  await send("POST", "/api/accounts/claude", { name: "Work", kind: "key", key: "sample-key-work" });
  await send("POST", "/api/accounts/claude", { name: "Home", kind: "key", key: "sample-key-home" });
  await send("PATCH", "/api/accounts/claude/work", { default: true });
  await sayChannel(host, "landing", "@coder go");
  await send("PATCH", "/api/bot/coder", { harnessAccount: "home" });
  await sayChannel(host, "landing", "@coder go");
  await send("PATCH", "/api/bot/coder", { harnessAccount: "computer" });
  await sayChannel(host, "landing", "@coder go");
  expect(envs.map((env) => env?.ANTHROPIC_API_KEY)).toEqual([undefined, "sample-key-work", "sample-key-home", undefined]);
  // without an account the CLI works as it does in your terminal
  expect(envs[0]).toEqual({ ...process.env } as Record<string, string>);
});

test("no answer of the server holds a key", async () => {
  const { send } = await office();
  const added = await send("POST", "/api/accounts/claude", { name: "Work", kind: "key", key: "sample-key-work" });
  const answers = [added, await send("GET", "/api/bootstrap"), await send("GET", "/api/accounts")];
  for (const { status, text } of answers) {
    expect(status).toBe(200);
    expect(text).toContain("Work");
    expect(text).not.toContain("sample-key-work");
  }
});

test("an account that someone works with cannot be removed", async () => {
  const { host, send } = await office();
  await send("POST", "/api/accounts/claude", { name: "Work", kind: "login" });
  await send("PATCH", "/api/bot/coder", { harnessAccount: "work" });
  expect(await send("DELETE", "/api/accounts/claude/work")).toMatchObject({ status: 409, text: expect.stringContaining("Coder") });
  await send("PATCH", "/api/bot/coder", { harnessAccount: null });
  expect((await send("DELETE", "/api/accounts/claude/work")).status).toBe(200);
  // another office on this computer may still name it: say so, and run nothing
  host.workspace.updateBot("coder", { harnessAccount: "work" });
  const { replies } = await sayChannel(host, "landing", "@coder go");
  expect(JSON.stringify(replies)).toContain("gone");
});

test("an unknown CLI is not found", async () => {
  const { send } = await office();
  expect((await send("POST", "/api/accounts/cursor", { name: "x" })).status).toBe(404);
});
