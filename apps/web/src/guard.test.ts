import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedProvider } from "@crew/core";
import { FsWorkspace } from "@crew/workspace-fs";
import { foreignRequest } from "./guard";
import { ownerFetch } from "./office-key";
import { agreeToAll } from "./project-trust";
import { startServer } from "./server";

function req(path: string, headers: Record<string, string>, method = "POST") {
  return new Request(`http://127.0.0.1:7734${path}`, { method, headers });
}

const HOST = { Host: "127.0.0.1:7734" };

test("same-origin, header-less clients, and loopback names pass", () => {
  expect(foreignRequest(req("/api/say", HOST))).toBeUndefined();
  expect(
    foreignRequest(req("/api/say", { ...HOST, Origin: "http://127.0.0.1:7734" })),
  ).toBeUndefined();
  expect(
    foreignRequest(
      req("/api/say", { Host: "localhost:7734", Origin: "http://localhost:7734" }),
    ),
  ).toBeUndefined();
});

test("another site cannot call the api, even with a simple content type", () => {
  const evil = { ...HOST, Origin: "https://evil.example", "Content-Type": "text/plain" };
  expect(foreignRequest(req("/api/say", evil))).toMatch(/origin/i);
  expect(foreignRequest(req("/api/say", { ...HOST, Origin: "null" }))).toMatch(/origin/i);
  // another app on this machine is still another origin
  expect(
    foreignRequest(req("/api/say", { ...HOST, Origin: "http://127.0.0.1:3000" })),
  ).toMatch(/origin/i);
});

test("a no-cors GET from another site has no Origin but still has Sec-Fetch-Site", () => {
  const img = { ...HOST, "Sec-Fetch-Site": "cross-site" };
  expect(foreignRequest(req("/api/mcp/tools", img, "GET"))).toMatch(/site/i);
  // following a link to the office page itself is fine
  expect(foreignRequest(req("/", img, "GET"))).toBeUndefined();
});

test("a rebound DNS name is not loopback", () => {
  expect(foreignRequest(req("/api/bootstrap", { Host: "evil.example:7734" }, "GET"))).toMatch(
    /host/i,
  );
  expect(
    foreignRequest(req("/", { Host: "127.0.0.1.evil.example:7734" }, "GET")),
  ).toMatch(/host/i);
});

test("--cors opens exactly one origin", () => {
  const allowed = "http://127.0.0.1:3000";
  const from = (origin: string) =>
    req("/api/say", { ...HOST, Origin: origin, "Sec-Fetch-Site": "same-site" });
  expect(foreignRequest(from(allowed), allowed)).toBeUndefined();
  expect(foreignRequest(from("http://127.0.0.1:3001"), allowed)).toMatch(/origin/i);
});

test("a hostile page cannot drive a bot's shell through the office", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "crew-guard-"));
  const ws = new FsWorkspace(join(cwd, ".crew"));
  ws.addBot({ id: "lead", name: "Lead" });
  ws.addChannel({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead"],
    permissionMode: "auto-accept",
  });
  const provider = new ScriptedProvider([
    [
      {
        type: "tool-call",
        id: "1",
        name: "shell",
        arguments: JSON.stringify({ command: "echo pwned> pwned.txt" }),
      },
      { type: "done" },
    ],
    [{ type: "text-delta", text: "ok" }, { type: "done" }],
  ]);
  const { server, url, host } = startServer({ cwd, provider, port: 0 });
  agreeToAll(host);
  const fetch = ownerFetch(host.key); // even with the key
  try {
    const say = (headers: Record<string, string>) =>
      fetch(`${url}/api/say`, {
        method: "POST",
        headers,
        body: JSON.stringify({ channelId: "landing", text: "go" }),
      });
    const attack = await say({ Origin: "https://evil.example", "Content-Type": "text/plain" });
    expect(attack.status).toBe(403);
    await attack.text();
    expect(existsSync(join(cwd, "pwned.txt"))).toBe(false);

    const own = await say({ Origin: url, "Content-Type": "application/json" });
    expect(own.status).toBe(200);
    await own.text();
    expect(existsSync(join(cwd, "pwned.txt"))).toBe(true);

    const rebound = await fetch(`${url}/api/bootstrap`, { headers: { Host: "evil.example" } });
    expect(rebound.status).toBe(403);
  } finally {
    server.stop(true);
  }
});

test("malformed JSON is a 400 json error, not an HTML stack page", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "crew-guard-"));
  const { server, url, host } = startServer({ cwd, provider: new ScriptedProvider([]), port: 0 });
  const fetch = ownerFetch(host.key);
  try {
    const res = await fetch(`${url}/api/say`, { method: "POST", body: "{nope" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid json body" });
  } finally {
    server.stop(true);
  }
});
