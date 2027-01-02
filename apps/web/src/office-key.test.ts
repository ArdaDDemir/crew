import { afterEach, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedProvider, type ChatEvent, type PermissionMode, type Provider } from "@crew/core";
import { FsWorkspace } from "@crew/workspace-fs";
import type { Route } from "./http";
import { newOfficeKey } from "./office-key";
import { agreeToAll } from "./project-trust";
import { routes, startServer } from "./server";

let stop = () => {};
afterEach(() => stop());

const done = { type: "done" } as const;
const say = (words: string): ChatEvent[] => [{ type: "text-delta", text: words }, done];

type Call = (method: string, path: string, body?: unknown) => Promise<Response>;

function office(provider: Provider = new ScriptedProvider([]), permissionMode: PermissionMode = "auto-accept") {
  const cwd = mkdtempSync(join(tmpdir(), "crew-key-"));
  const workspace = new FsWorkspace(join(cwd, ".crew"));
  workspace.addBot({ id: "lead", name: "Lead" });
  workspace.addBot({ id: "coder", name: "Coder" });
  workspace.addChannel({ id: "landing", leadBotId: "lead", memberBotIds: ["lead", "coder"], permissionMode });
  const { server, url, link, host } = startServer({ cwd, home: mkdtempSync(join(tmpdir(), "crew-key-home-")), port: 0, provider });
  agreeToAll(host);
  stop = () => server.stop(true);
  const as = (credential: string): Call => (method, path, body) =>
    fetch(url + path, {
      method,
      headers: credential ? { Authorization: `Bearer ${credential}` } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  const mode = () => workspace.getChannel("landing")?.permissionMode;
  return { url, link, host, mode, as, owner: as(host.key), nobody: as("") };
}

async function invite({ owner, as }: ReturnType<typeof office>, id: string): Promise<Call> {
  const { token } = (await (await owner("POST", "/api/humans", { id, handle: "Dana" })).json()) as { token: string };
  return as(token);
}

/** The routes that answer with anything but this refusal. */
async function answered(call: Call, refusal: number): Promise<string[]> {
  const open: string[] = [];
  for (const route of routes as Route[]) {
    const res = await call(route.method, route.path.replace(/:\w+/g, "x"));
    await res.body?.cancel(); // one of them never ends
    if (res.status !== refusal) open.push(`${route.method} ${route.path}`);
  }
  return open.sort();
}

const FULL_ACCESS = { channelId: "landing", mode: "full-access" };

test("without the key every door is closed, also the ones added later", async () => {
  const { nobody, as, mode } = office();
  for (const call of [nobody, as(newOfficeKey())]) {
    expect(await answered(call, 401)).toEqual(["GET /api/health"]);
    expect((await call("POST", "/api/mode", FULL_ACCESS)).status).toBe(401);
    expect((await call("GET", "/api/nothing-here")).status).toBe(401);
  }
  expect(mode()).toBe("auto-accept");
});

test("the link has the key where a browser does not send it, and the page does not have it", async () => {
  const { url, link, host, owner } = office();
  expect(link).toBe(`${url}/#key=${host.key}`);
  expect(host.key.length).toBeGreaterThanOrEqual(43); // 32 random bytes
  expect(await (await fetch(url)).text()).not.toContain(host.key);
  expect(await (await owner("GET", "/api/who")).json()).toEqual({ id: "human", handle: "owner", owner: true });
  expect(await (await owner("GET", "/api/bootstrap")).text()).not.toContain(host.key);
});

test("a bot cannot give itself full access with a command", async () => {
  let asked = 0;
  let address = "";
  const provider: Provider = {
    async *complete() {
      if (asked++ > 0) return yield* say("done");
      const body = '{\\"channelId\\":\\"landing\\",\\"mode\\":\\"full-access\\"}';
      const command = `curl -s -X POST -d "${body}" ${address}/api/mode`;
      yield { type: "tool-call", id: "1", name: "shell", arguments: JSON.stringify({ command }) };
      yield done;
    },
  };
  const room = office(provider);
  address = room.url;
  const answer = await (await room.owner("POST", "/api/say", { channelId: "landing", text: "go", verbose: true })).text();
  // what curl printed, or its code for no connection: in the sandbox of Linux it does not even reach the office
  expect(answer).toMatch(/needs its key|exit 7/);
  expect(room.mode()).toBe("auto-accept");
});

test("an invited person reaches what this list says, and nothing else", async () => {
  const room = office();
  expect(await answered(await invite(room, "dana"), 403)).toEqual([
    "GET /api/bootstrap",
    "GET /api/compact-status",
    "GET /api/diff",
    "GET /api/floor",
    "GET /api/health",
    "GET /api/looks",
    "GET /api/paths",
    "GET /api/thread",
    "GET /api/watch",
    "GET /api/who",
    "POST /api/dm",
    "POST /api/dm/new",
    "POST /api/permission",
    "POST /api/say",
    "POST /api/stop",
    "PUT /api/looks",
  ]);
});

test("an invited person without their invite is nobody, not the owner", async () => {
  const room = office();
  const dana = await invite(room, "dana");
  expect((await dana("POST", "/api/mode", FULL_ACCESS)).status).toBe(403);
  expect((await room.nobody("POST", "/api/mode", FULL_ACCESS)).status).toBe(401);
  expect((await room.nobody("POST", "/api/say", { channelId: "landing", text: "hi" })).status).toBe(401);
  await room.owner("POST", "/api/humans/revoke", { id: "dana" });
  expect((await dana("GET", "/api/who")).status).toBe(401);
});

test("an invited person sees the rooms and their own messages, not yours and not the settings", async () => {
  const room = office(new ScriptedProvider([say("ok"), say("t"), say("hi Dana"), say("t"), say("hi Lee")]));
  const dana = await invite(room, "dana");
  const lee = await invite(room, "lee");
  await room.owner("POST", "/api/dm", { from: "human", to: "coder", text: "the salary list" });
  await dana("POST", "/api/dm", { to: "coder", text: "a question from Dana" });
  await lee("POST", "/api/dm", { to: "coder", text: "a question from Lee" });

  const boot = (await (await dana("GET", "/api/bootstrap")).json()) as Record<string, unknown> & { dms: { id: string }[] };
  expect(boot.me).toEqual({ id: "dana", handle: "Dana", owner: false });
  expect(boot.dms.map((dm) => dm.id)).toEqual(["user__dana__coder"]);
  expect(Object.keys(boot).sort()).toEqual(["asks", "bots", "channels", "dms", "keep", "me", "posted", "version"]);
  expect(JSON.stringify(boot)).not.toMatch(/salary|Lee/);

  for (const path of ["thread", "diff", "compact-status"]) {
    const read = (id: string) => dana("GET", `/api/${path}?kind=dm&id=${id}`);
    expect((await read("human__coder")).status).toBe(403);
    expect((await read("user__lee__coder")).status).toBe(403);
    expect((await read("user__dana__coder")).status).toBe(200);
  }
  const watched = (await dana("GET", "/api/watch")).body!.getReader();
  expect(new TextDecoder().decode((await watched.read()).value)).not.toMatch(/human__coder|user__lee/);
  await watched.cancel();
});

test("an invited person cannot write as someone else, nor in your private messages", async () => {
  const room = office(new ScriptedProvider([say("ok"), say("t")]));
  const dana = await invite(room, "dana");
  expect((await dana("POST", "/api/dm", { from: "lead", to: "coder", text: "forged" })).status).toBe(403);
  const own = { kind: "dm", id: "human__coder", text: "forged" };
  expect((await dana("POST", "/api/say", own)).status).toBe(403);
  expect((await dana("POST", "/api/dm", { to: "coder", threadId: "human__coder", text: "forged" })).status).toBe(403);
  expect(room.host.store.listThreads()).toEqual([]);
});

test("an invited person may say no to a question, but only you say yes", async () => {
  const room = office();
  const dana = await invite(room, "dana");
  const answers: string[] = [];
  const wait = (id: string, thread: { kind: "channel" | "dm"; id: string }) =>
    room.host.asks.set(id, { botId: "coder", tool: "shell", args: { command: "x" }, thread, job: { stop: new AbortController() }, resolve: (d) => answers.push(`${id} ${d}`) });
  wait("a", { kind: "channel", id: "landing" });
  wait("b", { kind: "channel", id: "landing" });
  wait("c", { kind: "dm", id: "human__coder" });
  expect((await dana("POST", "/api/permission", { id: "a", decision: "allow" })).status).toBe(403);
  expect((await dana("POST", "/api/permission", { id: "a", decision: "always" })).status).toBe(403);
  expect((await dana("POST", "/api/permission", { id: "c", decision: "deny" })).status).toBe(403); // not in their rooms
  expect((await dana("POST", "/api/permission", { id: "a", decision: "deny" })).status).toBe(200);
  expect((await room.owner("POST", "/api/permission", { id: "b", decision: "allow" })).status).toBe(200);
  expect(answers).toEqual(["a deny", "b allow"]);
});
