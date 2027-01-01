import { expect, test } from "bun:test";
import { MemoryWorkspace } from "./workspace";
import { buildHistory, buildSystemPrompt } from "./prompt";

function crew() {
  const workspace = new MemoryWorkspace();
  workspace.addBot({
    id: "lead",
    name: "Lead",
    soul: "Distribute work. Do not write code.",
    model: "z-ai/glm-5.3-flash",
  });
  workspace.addBot({
    id: "designer",
    name: "Designer",
    soul: "Write copy and layout.",
    model: "z-ai/glm-5.3-flash",
  });
  workspace.addBot({ id: "coder", name: "Coder", soul: "Write HTML/CSS/JS." });
  workspace.addBot({ id: "tester", name: "Tester", soul: "Break things." });
  workspace.addChannel({
    id: "landing",
    leadBotId: "lead",
    memberBotIds: ["lead", "designer", "coder", "tester"],
    permissionMode: "auto-accept",
    rules: "No @ means wait.",
    context: "Marketing landing page.",
  });
  return workspace;
}

test("channel prompt names the self, roster, lead, rules, and tools", () => {
  const text = buildSystemPrompt({
    workspace: crew(),
    botId: "designer",
    thread: { kind: "channel", id: "landing" },
    toolNames: ["read", "apply_patch", "shell"],
  });
  expect(text).toContain("id: designer");
  expect(text).toContain("You are Designer");
  expect(text).toContain("@lead");
  expect(text).toContain("@coder");
  expect(text).toContain("@tester");
  expect(text).toContain("lead of this channel: @lead");
  expect(text).toContain("No @ means wait.");
  expect(text).toContain("Marketing landing page.");
  expect(text).toContain("apply_patch");
  expect(text).toContain("give an account");
  expect(text).toContain("first person");
  expect(text).toContain("Always write in English");
  expect(text).toContain("obey the latest human message");
  expect(text).not.toContain("bak hero");
  expect(text).toContain("at your desk");
  expect(text).toContain("If something is missing, ask");
  expect(text).toContain("If it didn't work");
  expect(text).toContain("Don't fake success");
  expect(text).toContain("The team only sees your account");
  expect(text).toContain("Ping teammates only as @id");
  expect(text).toContain("If you need the human, stop");
  expect(text).toContain("Use dm_send");
  expect(text).toContain("skill_acquire");
  expect(text).toContain("bot_create");
  expect(text).toContain('to: "human"');
  expect(text).toContain("Do not @ to CC");
  expect(text).not.toContain('post "done:');
  expect(text).toContain("Write copy and layout.");
  expect(text).toContain("mention = wake");
  expect(text).toContain("Other bots may run at the same time");
  expect(text).toContain("[other bot, not you]");
  expect(text).toContain("the human wins");
  expect(text).not.toContain("You are Lead");
});

test("history treats other bots as user lines, self as assistant", () => {
  const events = [
    {
      v: 1 as const,
      id: "1",
      ts: "t",
      thread: { kind: "channel" as const, id: "landing" },
      type: "message.posted",
      parent: null,
      payload: { author: { kind: "human" }, text: "go" },
    },
    {
      v: 1 as const,
      id: "2",
      ts: "t",
      thread: { kind: "channel" as const, id: "landing" },
      type: "message.posted",
      parent: null,
      payload: { author: { kind: "bot", botId: "lead" }, text: "plan: ..." },
    },
    {
      v: 1 as const,
      id: "3",
      ts: "t",
      thread: { kind: "channel" as const, id: "landing" },
      type: "message.posted",
      parent: null,
      payload: { author: { kind: "bot", botId: "coder" }, text: "html ready" },
    },
  ];
  const hist = buildHistory(events, "coder");
  expect(hist[0]).toEqual({
    role: "user",
    content: "[identity] You are @coder. Do not answer as another bot.",
  });
  expect(hist[1]).toEqual({ role: "user", content: "human: go" });
  expect(hist[2]).toEqual({
    role: "user",
    content: "[other bot, not you] @lead: plan: ...",
  });
  expect(hist[3]).toEqual({ role: "assistant", content: "html ready" });
});

test("skill body is in the system prompt, not just the catalog line", () => {
  const workspace = crew();
  workspace.addSkill("coder", {
    name: "html",
    description: "HTML pages",
    body: "Always use semantic <section> landmarks.",
  });
  const text = buildSystemPrompt({
    workspace,
    botId: "coder",
    thread: { kind: "channel", id: "landing" },
    toolNames: ["read"],
  });
  expect(text).toContain("SKILL.md");
  expect(text).toContain("name: html");
  expect(text).toContain("HTML pages");
  expect(text).toContain("Always use semantic <section> landmarks.");
});

test("empty channel context rules and folders tell the bot not to invent the product", () => {
  const workspace = new MemoryWorkspace();
  workspace.addBot({ id: "coder", name: "Coder" });
  workspace.addChannel({
    id: "scratch",
    leadBotId: "coder",
    memberBotIds: ["coder"],
    permissionMode: "auto-accept",
  });
  const text = buildSystemPrompt({
    workspace,
    botId: "coder",
    thread: { kind: "channel", id: "scratch" },
    toolNames: ["read"],
  });
  expect(text).toContain("## Channel context");
  expect(text).toContain("## Channel rules");
  expect(text).toContain("## Folders");
  expect(text).toContain("(not set)");
  expect(text).toContain("Do not invent the product");
  expect(text).toMatch(/ask the human/i);
});

test("a person with nothing written is told to stay a generalist", () => {
  const workspace = new MemoryWorkspace();
  // what a new SOUL.md says before anyone edits it
  workspace.addBot({ id: "sam", name: "Sam", soul: "# Sam\n\nYou are Sam (sam).\n" });
  const text = buildSystemPrompt({
    workspace,
    botId: "sam",
    thread: { kind: "dm", id: "human__sam" },
    toolNames: ["read"],
  });
  const section = (name: string) => text.split(`## ${name}\n`)[1]?.split("\n\n#")[0] ?? "";
  expect(section("Soul")).toContain("(not set)");
  expect(section("Soul")).toContain("Do not invent a specialty");
  expect(section("Standing orders")).toContain("(not set)");
  expect(section("Skills")).toContain("(not set)");
  expect(section("Skills")).toContain("Do not invent a procedure");
});

test("a written soul, orders, and skills replace the (not set) notes", () => {
  const workspace = new MemoryWorkspace();
  workspace.addBot({
    id: "sam",
    name: "Sam",
    soul: "# Sam\n\nYou are Sam (sam).\nYou own the pricing page.",
    standingOrders: "Run the tests.",
    skills: [{ name: "ship", description: "how we ship", body: "Tag it." }],
  });
  const text = buildSystemPrompt({
    workspace,
    botId: "sam",
    thread: { kind: "dm", id: "human__sam" },
    toolNames: [],
  });
  expect(text).toContain("You own the pricing page.");
  expect(text).toContain("Run the tests.");
  expect(text).toContain("Tag it.");
  expect(text).not.toContain("(not set)");
});

test("the roster shows each person's own words, not the file heading", () => {
  const workspace = crew();
  workspace.addBot({ id: "sam", name: "Sam", soul: "# Sam\n\nYou own the pricing page." });
  workspace.addBot({ id: "kit", name: "Kit", soul: "# Kit\n\nYou are Kit (kit).\n" });
  workspace.addChannel({
    id: "price",
    leadBotId: "sam",
    memberBotIds: ["sam", "kit"],
    permissionMode: "auto-accept",
  });
  const text = buildSystemPrompt({
    workspace,
    botId: "sam",
    thread: { kind: "channel", id: "price" },
    toolNames: [],
  });
  expect(text).toContain("- @sam (Sam) ← YOU [channel lead] — You own the pricing page.");
  expect(text).toContain("- @kit (Kit) — generalist, no specialty written");
});

test("DM prompt lists only the two parties", () => {
  const text = buildSystemPrompt({
    workspace: crew(),
    botId: "coder",
    thread: { kind: "dm", id: "human__coder" },
    toolNames: ["read"],
    dmParticipants: [{ kind: "human" }, { kind: "bot", botId: "coder" }],
  });
  expect(text).toContain("Private DM");
  expect(text).toContain("human");
  expect(text).toContain("@coder");
  expect(text).not.toContain("Marketing landing page.");
});
