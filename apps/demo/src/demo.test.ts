import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_PROMPT, startDemo } from "./demo";

type Row = { type: string; botId?: string; text?: string; held?: { waiting: string[] } | null };

async function say(url: string, text: string): Promise<Row[]> {
  const res = await fetch(`${url}/api/say`, {
    method: "POST",
    body: JSON.stringify({ channelId: "landing", text, verbose: true }),
  });
  return (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Row);
}

test("demo runs the real engine without a key: lead hands off, files land on disk", async () => {
  const { server, url, cwd } = startDemo({ port: 0, delayMs: 0 });
  try {
    const rows = await say(url, DEMO_PROMPT);
    expect(rows.filter((r) => r.type === "error")).toEqual([]);
    const speakers = rows.filter((r) => r.type === "text").map((r) => r.botId);
    expect(speakers[0]).toBe("lead");
    expect(new Set(speakers)).toEqual(new Set(["lead", "designer", "coder"]));
    expect(existsSync(join(cwd, "copy", "pricing.md"))).toBe(true);
    expect(readFileSync(join(cwd, "web", "pricing.html"), "utf8")).toContain("<section");
    // one turn per bot per say: the tester is mentioned in round two, so it waits
    expect(rows.at(-1)?.held?.waiting).toEqual(["tester"]);
  } finally {
    server.stop(true);
  }
});

test("demo answers anything off script honestly", async () => {
  const { server, url } = startDemo({ port: 0, delayMs: 0 });
  try {
    const rows = await say(url, "@coder what is the weather?");
    expect(rows.find((r) => r.type === "text")?.text).toContain("scripted demo");
  } finally {
    server.stop(true);
  }
});
