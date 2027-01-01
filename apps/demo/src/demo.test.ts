import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_PROMPT, startDemo } from "./demo";

type Row = {
  type: string;
  id?: string;
  botId?: string;
  text?: string;
  files?: { path: string; added: number }[];
  held?: { waiting: string[] } | null;
};

type Call = ReturnType<typeof startDemo>["call"];

async function say(call: Call, text: string, onRow?: (row: Row) => void): Promise<Row[]> {
  const res = await call("/api/say", {
    method: "POST",
    body: JSON.stringify({ channelId: "landing", text, verbose: true }),
  });
  const rows: Row[] = [];
  const decoder = new TextDecoder();
  let pending = "";
  for await (const chunk of res.body! as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const row = JSON.parse(line) as Row;
      rows.push(row);
      onRow?.(row);
    }
  }
  return rows;
}

test("demo runs the real engine without a key: lead hands off, files land on disk", async () => {
  const { server, call, cwd } = startDemo({ port: 0, delayMs: 0 });
  try {
    const rows = await say(call, DEMO_PROMPT);
    expect(rows.filter((r) => r.type === "error")).toEqual([]);
    const speakers = rows.filter((r) => r.type === "text").map((r) => r.botId);
    expect(speakers[0]).toBe("lead");
    expect(new Set(speakers)).toEqual(new Set(["lead", "designer", "coder"]));
    expect(existsSync(join(cwd, "copy", "pricing.md"))).toBe(true);
    expect(readFileSync(join(cwd, "web", "pricing.html"), "utf8")).toContain("<section");
    // the receipt is what the engine saw, not what the bot said
    const receipts = rows.filter((r) => r.type === "receipt");
    expect(receipts.map((r) => [r.botId, r.files?.map((f) => f.path)]).sort()).toEqual([
      ["coder", ["web/pricing.html"]],
      ["designer", ["copy/pricing.md"]],
      ["lead", []],
    ]);
    const replay = (await (
      await call("/api/thread?kind=channel&id=landing")
    ).json()) as Row[];
    expect(replay.filter((r) => r.type === "receipt").length).toBe(3);
    // one turn per bot per say: the tester is mentioned in round two, so it waits
    expect(rows.at(-1)?.held?.waiting).toEqual(["tester"]);
  } finally {
    server.stop(true);
  }
});

test("two people can wait for permission at once, and each answer reaches its own ask", async () => {
  const { server, call, cwd } = startDemo({ port: 0, delayMs: 0 });
  const post = (path: string, body: unknown, method = "POST") =>
    call(path, { method, body: JSON.stringify(body) });
  try {
    await post("/api/channel/landing", { permissionMode: "supervised" }, "PATCH");
    const asks = new Map<string, string>();
    const bothWaiting = Promise.withResolvers<void>();
    const turn = say(call, DEMO_PROMPT, (row) => {
      if (row.type === "ask") asks.set(row.botId!, row.id!);
      if (asks.size === 2) bothWaiting.resolve();
    });
    await bothWaiting.promise;
    expect([...asks.keys()].sort()).toEqual(["coder", "designer"]);
    expect(existsSync(join(cwd, "web", "pricing.html"))).toBe(false);

    // answered in the opposite order to prove the ids are used
    expect((await post("/api/permission", { id: asks.get("coder"), decision: "deny" })).status).toBe(200);
    expect((await post("/api/permission", { id: asks.get("designer"), decision: "allow" })).status).toBe(200);
    expect((await post("/api/permission", { id: asks.get("coder"), decision: "allow" })).ok).toBe(false);

    const rows = await turn;
    expect(rows.filter((r) => r.type === "ask").length).toBe(2);
    expect(existsSync(join(cwd, "copy", "pricing.md"))).toBe(true);
    expect(existsSync(join(cwd, "web", "pricing.html"))).toBe(false);
  } finally {
    server.stop(true);
  }
});

test("a run goes on when its window goes away", async () => {
  const { server, call, cwd } = startDemo({ port: 0, delayMs: 30 });
  try {
    const gone = new AbortController();
    const body = JSON.stringify({ channelId: "landing", text: DEMO_PROMPT });
    const res = await call("/api/say", { method: "POST", body, signal: gone.signal });
    await res.body!.getReader().read();
    gone.abort();
    const receipts = async () => {
      const thread = await call("/api/thread?kind=channel&id=landing");
      return ((await thread.json()) as Row[]).filter((r) => r.type === "receipt").length;
    };
    for (let i = 0; i < 100 && (await receipts()) < 3; i += 1) await Bun.sleep(30);
    expect(await receipts()).toBe(3);
    expect(existsSync(join(cwd, "web/pricing.html"))).toBe(true);
  } finally {
    server.stop(true);
  }
});

test("demo answers anything off script honestly", async () => {
  const { server, call } = startDemo({ port: 0, delayMs: 0 });
  try {
    const rows = await say(call, "@coder what is the weather?");
    expect(rows.find((r) => r.type === "text")?.text).toContain("scripted demo");
  } finally {
    server.stop(true);
  }
});
