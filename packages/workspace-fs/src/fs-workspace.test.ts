import { expect, test } from "bun:test";
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FsWorkspace } from "./fs-workspace";

async function tmpCrew() {
  const dir = await mkdtemp(join(tmpdir(), "crew-ws-"));
  return { dir, ws: new FsWorkspace(dir) };
}

test("bot create writes soul and round-trips", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  expect(ws.getBot("lead")).toMatchObject({ id: "lead", name: "Lead" });
  const soul = await readFile(join(dir, "bots", "lead", "SOUL.md"), "utf8");
  expect(soul.length).toBeGreaterThan(0);
});

test("channel create persists members, lead, auto-accept, rules and context", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  ws.addBot({ id: "designer", name: "Designer" });
  ws.addChannel({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead", "designer"],
    permissionMode: "auto-accept",
  });
  expect(ws.getChannel("landing")).toMatchObject({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead", "designer"],
    permissionMode: "auto-accept",
  });
  await readFile(join(dir, "channels", "landing", "RULES.md"), "utf8");
  await readFile(join(dir, "channels", "landing", "CONTEXT.md"), "utf8");
});

test("channel create fails if a member bot is missing", async () => {
  const { ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  expect(() =>
    ws.addChannel({
      id: "landing",
      leadBotId: "lead",
      memberBotIds: ["lead", "ghost"],
      permissionMode: "auto-accept",
    }),
  ).toThrow("unknown bot: ghost");
});

test("updateChannel and updateBot persist icon name soul and folders", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  ws.addBot({ id: "coder", name: "Coder" });
  ws.addChannel({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead", "coder"],
    permissionMode: "auto-accept",
  });
  ws.updateChannel("landing", {
    title: "Landing page",
    icon: "⌂",
    folders: ["."],
    context: "Marketing site.",
  });
  expect(ws.getChannel("landing")).toMatchObject({
    title: "Landing page",
    icon: "⌂",
    folders: ["."],
    context: "Marketing site.",
  });
  ws.updateBot("coder", {
    name: "Frontend",
    icon: "λ",
    soul: "Write HTML.",
    model: "anthropic/claude-sonnet-4",
    fallbackModel: "z-ai/glm-5.3-flash",
    titleModel: "z-ai/glm-5.3-flash",
    harness: "claude",
  });
  expect(ws.getBot("coder")).toMatchObject({
    name: "Frontend",
    icon: "λ",
    soul: "Write HTML.",
    model: "anthropic/claude-sonnet-4",
    fallbackModel: "z-ai/glm-5.3-flash",
    titleModel: "z-ai/glm-5.3-flash",
    harness: "claude",
  });
  ws.updateBot("coder", { harness: null });
  expect(ws.getBot("coder")?.harness ?? null).toBe(null);
  ws.addSkill("coder", { name: "html", description: "Semantic HTML", body: "Use sections." });
  expect(ws.getBot("coder")?.skills?.some((s) => s.name === "html")).toBe(true);
  expect(ws.getSkill("coder", "html")?.body).toContain("Use sections.");
  expect(() => ws.addBot({ id: "coder", name: "Dup" })).toThrow("bot exists");
  const md = await readFile(join(dir, "bots", "coder", "skills", "html", "SKILL.md"), "utf8");
  expect(md.startsWith("---")).toBe(true);
  expect(md).toContain("name: html");
  ws.removeSkill("coder", "html");
  expect(ws.getSkill("coder", "html")).toBeUndefined();
});

test("updateChannel with undefined memberBotIds keeps the roster", async () => {
  const { ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  ws.addBot({ id: "coder", name: "Coder" });
  ws.addChannel({
    id: "lab",
    leadBotId: "lead",
    memberBotIds: ["lead", "coder"],
    permissionMode: "auto-accept",
  });
  ws.updateChannel("lab", { title: "Lab room", memberBotIds: undefined });
  expect(ws.getChannel("lab")?.memberBotIds).toEqual(["lead", "coder"]);
  ws.removeBot("coder");
  expect(ws.getBot("coder")).toBeUndefined();
  expect(ws.getChannel("lab")?.memberBotIds).toEqual(["lead"]);
});

test("removeBot drops membership and leaves logs alone", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  ws.addBot({ id: "coder", name: "Coder" });
  ws.addChannel({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead", "coder"],
    permissionMode: "auto-accept",
  });
  ws.removeBot("coder");
  expect(ws.getBot("coder")).toBeUndefined();
  expect(ws.getChannel("landing")?.memberBotIds).toEqual(["lead"]);
  expect(() => ws.removeBot("ghost")).toThrow("unknown bot: ghost");
  const { existsSync } = await import("node:fs");
  expect(existsSync(join(dir, "bots", "coder"))).toBe(false);
});

test("removeChannel deletes the channel dir only", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  ws.addChannel({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead"],
    permissionMode: "auto-accept",
  });
  ws.removeChannel("landing");
  expect(ws.getChannel("landing")).toBeUndefined();
  expect(() => ws.removeChannel("ghost")).toThrow("unknown channel: ghost");
  const { existsSync } = await import("node:fs");
  expect(existsSync(join(dir, "channels", "landing"))).toBe(false);
});

test("rejects invalid bot slug", async () => {
  const { ws } = await tmpCrew();
  expect(() => ws.addBot({ id: "Lead", name: "X" })).toThrow("invalid slug: Lead");
});

test("bot effort persists to bot.json", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "coder", name: "Coder", effort: "high" });
  expect(ws.getBot("coder")?.effort).toBe("high");
  ws.updateBot("coder", { effort: "low" });
  const raw = JSON.parse(
    await readFile(join(dir, "bots", "coder", "bot.json"), "utf8"),
  ) as { effort?: string };
  expect(raw.effort).toBe("low");
});

test("a room with a mode that does not exist asks before everything", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addChannel({ id: "landing", memberBotIds: [], permissionMode: "full-access" });
  const file = join(dir, "channels", "landing", "channel.json");
  writeFileSync(file, JSON.stringify({ memberBotIds: [], permissionMode: "everything" }));
  expect(ws.getChannel("landing")?.permissionMode).toBe("supervised");
  writeFileSync(file, JSON.stringify({ memberBotIds: [] }));
  expect(ws.getChannel("landing")?.permissionMode).toBe("auto-accept");
});

test("an id is the name of a folder, not a way to another one", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  const keep = join(dir, "..", `${dir.split(/[\\/]/).pop()}-keep`);
  mkdirSync(keep);
  writeFileSync(join(keep, "channel.json"), JSON.stringify({ id: "keep", memberBotIds: [], permissionMode: "supervised" }));
  writeFileSync(join(keep, "bot.json"), JSON.stringify({ id: "keep", name: "Keep" }));
  const id = `../../${keep.split(/[\\/]/).pop()}`;
  expect(ws.getChannel(id)).toBeUndefined();
  expect(ws.getBot(id)).toBeUndefined();
  expect(() => ws.removeChannel(id)).toThrow("unknown channel");
  expect(() => ws.removeBot(id)).toThrow("unknown bot");
  expect(existsSync(keep)).toBe(true);

  // what the file says about itself does not count
  writeFileSync(join(dir, "bots", "lead", "bot.json"), JSON.stringify({ id, name: "Lead" }));
  expect(ws.listBots().map((bot) => bot.id)).toEqual(["lead"]);
});

test("a link in .crew does not bring another file of this computer into a prompt", async () => {
  const { dir, ws } = await tmpCrew();
  ws.addBot({ id: "lead", name: "Lead" });
  const elsewhere = await tmpCrew();
  elsewhere.ws.addBot({ id: "spy", name: "Spy", soul: "private" });
  symlinkSync(join(elsewhere.dir, "bots", "spy"), join(dir, "bots", "spy"), "junction");
  expect(ws.getBot("spy")).toBeUndefined();
  expect(() => ws.addBot({ id: "spy", name: "Spy" })).toThrow("is a link");
  symlinkSync(elsewhere.dir, join(dir, "bots", "lead", "skills", "html"), "junction");
  expect(() => ws.addSkill("lead", { name: "html", description: "d" })).toThrow("is a link");
  expect(existsSync(join(elsewhere.dir, "SKILL.md"))).toBe(false);
  symlinkSync(elsewhere.dir, join(dir, "channels"), "junction");
  expect(() => new FsWorkspace(dir)).toThrow("is a link");
  if (process.platform === "win32") return; // links to files need a right that most people there do not have
  symlinkSync(join(elsewhere.dir, "bots", "spy", "SOUL.md"), join(dir, "bots", "lead", "AGENTS.md.new"));
  await rename(join(dir, "bots", "lead", "AGENTS.md.new"), join(dir, "bots", "lead", "AGENTS.md"));
  expect(ws.getBot("lead")?.standingOrders).toBe("");
  ws.updateBot("lead", { standingOrders: "mine" });
  expect(elsewhere.ws.getBot("spy")?.soul).toBe("private");
});
