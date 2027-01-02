/**
 * bun run demo
 *
 * The real office and the real engine over a throwaway project. Only the model
 * is scripted, so it needs no API key and no network. Routing, permissions,
 * tools, files on disk, and the JSONL log are the production code paths.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatEvent, ChatRequest, Provider } from "@crew/core";
import { FsWorkspace } from "@crew/workspace-fs";
import { saveFloor } from "../../web/src/floor";
import { saveLooks } from "../../web/src/looks";
import { ownerFetch } from "../../web/src/office-key";
import { agreeToAll } from "../../web/src/project-trust";
import { startServer } from "../../web/src/server";

export const DEMO_PROMPT = "Ship the pricing section. Two plans, keep the copy short.";

const COPY = `# Pricing

Free: one project, every feature.
Team, $12 per person: unlimited projects and shared rooms.
`;

const HTML = `<section id="pricing">
  <article><h3>Free</h3><p>One project, every feature.</p></article>
  <article><h3>Team</h3><p>$12 per person. Unlimited projects and shared rooms.</p></article>
</section>
`;

type Turn = { think: string; write?: { path: string; text: string }; account: string };

const TURNS: Record<string, Turn> = {
  lead: {
    think: "Two jobs here: the words, then the markup. They touch different files.",
    account:
      "Splitting this in two. @designer write the plan copy in `copy/pricing.md`. @coder build the section in `web/pricing.html`.",
  },
  designer: {
    think: "Two plans. One line each, no adjectives.",
    write: { path: "copy/pricing.md", text: COPY },
    account:
      "I wrote both plans in `copy/pricing.md`: Free, and Team at $12 per person. One line each. The price is a placeholder, so please confirm it.",
  },
  coder: {
    think: "Semantic section, two articles. No script needed.",
    write: { path: "web/pricing.html", text: HTML },
    account:
      "I built the section in `web/pricing.html` with one article per plan. I have not checked it on a phone. @tester please look at it at 390px.",
  },
};

const OFF_SCRIPT =
  "This is the scripted demo, so I can only play the pricing job. Add an OpenRouter key and run `bun run ui` to give me real work.";

export class DemoProvider implements Provider {
  constructor(private readonly delayMs: number) {}

  async *complete(req: ChatRequest): AsyncIterable<ChatEvent> {
    let output = "";
    for await (const event of this.play(req)) {
      output += JSON.stringify(event);
      yield event;
    }
    // about four characters to a token; a script costs nothing
    const tokens = (text: string) => Math.ceil(text.length / 4);
    yield { type: "usage", input: tokens(JSON.stringify(req.messages)), output: tokens(output), cost: 0 };
  }

  private async *play(req: ChatRequest): AsyncIterable<ChatEvent> {
    await Bun.sleep(this.delayMs);
    const system = req.messages.find((m) => m.role === "system")?.content ?? "";
    const botId = /^You are .* \(@([\w-]+)\)\.$/m.exec(system)?.[1] ?? "";
    const turn = TURNS[botId];
    const onScript = req.messages.some((m) => m.role === "user" && m.content.includes(DEMO_PROMPT));
    if (!turn || !onScript) {
      yield { type: "text-delta", text: OFF_SCRIPT };
      return;
    }

    const wrote = req.messages.some((m) => m.role === "tool");
    if (turn.write && !wrote) {
      yield { type: "reasoning-delta", text: turn.think };
      await Bun.sleep(this.delayMs);
      yield {
        type: "tool-call",
        id: `${botId}-write`,
        name: "apply_patch",
        arguments: JSON.stringify({
          path: turn.write.path,
          old_text: "",
          new_text: turn.write.text,
        }),
      };
      return;
    }
    if (!turn.write) yield { type: "reasoning-delta", text: turn.think };
    yield { type: "text-delta", text: turn.account };
  }
}

function seed(cwd: string): void {
  const workspace = new FsWorkspace(join(cwd, ".crew"));
  workspace.addBot({ id: "lead", name: "Lead", soul: "I split work and assign it." });
  workspace.addBot({ id: "designer", name: "Designer", soul: "I write short copy." });
  workspace.addBot({ id: "coder", name: "Coder", soul: "I write plain HTML and CSS." });
  workspace.addBot({ id: "tester", name: "Tester", soul: "I break things on phones." });
  workspace.addChannel({
    id: "landing",
    title: "Landing",
    leadBotId: "lead",
    memberBotIds: ["lead", "designer", "coder", "tester"],
    permissionMode: "auto-accept",
    context: "Ship the marketing landing page. Keep copy short.",
    rules: "Lead assigns. Designer owns copy/. Coder owns web/.",
  });
  workspace.addChannel({
    id: "ops",
    title: "Ops",
    leadBotId: "lead",
    memberBotIds: ["lead", "tester"],
    permissionMode: "supervised",
    context: "Releases and incidents.",
  });
  saveLooks(cwd, {
    bots: {
      lead: { skin: "light", hair: "short", top: "hoodie" },
      designer: { skin: "mid", hair: "ponytail", top: "polo" },
      coder: { skin: "dark", hair: "buzz", top: "sweater" },
      tester: { skin: "mid", hair: "curly", top: "tee" },
    },
    humans: { human: { skin: "mid", hair: "short", top: "tee" } },
  });
  saveFloor(cwd, "landing", {
    furniture: [
      { id: "f1", kind: "plant", x: 0, y: 64 },
      { id: "f2", kind: "sofa", x: 8, y: 40 },
      { id: "f3", kind: "lamp", x: 96, y: 24 },
    ],
  });
}

export function startDemo(opts: { port?: number; delayMs?: number } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "crew-demo-"));
  seed(cwd);
  agreeToAll({ cwd, home: cwd });
  const { server, url, link, host } = startServer({
    cwd,
    home: cwd, // never read the real user's key or settings
    port: opts.port,
    provider: new DemoProvider(opts.delayMs ?? 700),
    asksHuman: true,
  });
  host.cfg.autoUpdate = false;
  const asOwner = ownerFetch(host.key);
  return { server, url, link, cwd, host, call: (path: string, init?: RequestInit) => asOwner(url + path, init) };
}

if (import.meta.main) {
  const { link, cwd } = startDemo();
  console.log(`crew demo  ${link}`);
  console.log(`project    ${cwd}`);
  console.log(`\nOpen #landing and send:\n  ${DEMO_PROMPT}`);
}
