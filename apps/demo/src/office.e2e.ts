/**
 * bun run test:browser
 *
 * Drives the demo office in a real Chrome. It covers what the fetch-level tests
 * cannot see: the page boots, turns render, and the canvas reacts to clicks.
 * Not named *.test.ts, so `bun test` does not need a browser.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { agreeToAll } from "../../web/src/project-trust";
import { defaultProviders, saveProviders } from "../../web/src/providers";
import { DEMO_PROMPT, startDemo } from "./demo";

/** The tests have a home folder of their own (scripts/test-temp.ts). Chrome does not start without the real one. */
function startChrome(args: string[] = []): Promise<Browser> {
  const home = process.env.REAL_HOME!;
  return chromium.launch({ channel: "chrome", args, env: { ...process.env, HOME: home, USERPROFILE: home } });
}

let browser: Browser;
beforeAll(async () => {
  browser = await startChrome();
});
afterAll(() => browser?.close());

type FloorWindow = {
  __floorGame: {
    debugWorldToScreen(x: number, y: number): { x: number; y: number };
    debugState(): { members: { pose: string }[]; notes: { from: string; to: string }[]; you: { at: { x: number; y: number } }; doors: { id: string; slot: { x: number } }[] };
  };
};

/**
 * Opens the demo, runs the check, then fails on any page error or request that left this machine.
 * `refusal` is the console line of a request that the check expects the office to turn down.
 */
async function office(
  run: (page: Page, demo: ReturnType<typeof startDemo>) => Promise<void>,
  refusal?: RegExp,
): Promise<void> {
  const demo = startDemo({ port: 0, delayMs: 20 });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const problems: string[] = [];
  page.on("pageerror", (err) => problems.push(err.message));
  page.on("console", (msg) => msg.type() === "error" && problems.push(msg.text()));
  page.on("request", (req) => {
    if (new URL(req.url()).hostname !== "127.0.0.1") problems.push(`external request: ${req.url()}`);
  });
  try {
    await page.goto(demo.link);
    await page.waitForFunction(() => "__floorGame" in window);
    await run(page, demo);
    if (refusal) expect(problems.splice(problems.findIndex((p) => refusal.test(p)), 1)[0]).toMatch(refusal);
    expect(problems).toEqual([]);
  } finally {
    await page.close();
    demo.server.stop(true);
  }
}

async function supervised({ call }: ReturnType<typeof startDemo>): Promise<void> {
  await call("/api/channel/landing", {
    method: "PATCH",
    body: JSON.stringify({ permissionMode: "supervised" }),
  });
}

async function send(page: Page): Promise<void> {
  const composer = page.locator("#pane-0 textarea");
  await composer.fill(DEMO_PROMPT);
  await composer.press("Enter");
}

test("without its link the page is locked, and the link opens it in every tab", async () => {
  await office(async (page, { url, link, server, host }) => {
    expect(page.url()).toBe(`${url}/`); // the key is not in the address bar
    await page.reload();
    await page.locator("#channel-list").getByText("Landing").waitFor();

    const other = await browser.newContext(); // someone without the key
    const tab = await other.newPage();
    tab.setDefaultTimeout(8000);
    await tab.goto(url);
    const lock = tab.getByRole("dialog", { name: "This office is locked" });
    await lock.waitFor();
    await tab.keyboard.press("Escape");
    await tab.mouse.click(5, 5);
    await lock.waitFor();
    expect(await tab.locator("#channel-list > *").count()).toBe(0);
    await lock.getByLabel("Link or invite").fill("not-the-key");
    await lock.getByRole("button", { name: "Open the office" }).click();
    await lock.getByText("That does not open this office.").waitFor();

    const second = await other.newPage();
    await second.goto(url);
    await second.getByRole("dialog", { name: "This office is locked" }).waitFor();
    await lock.getByLabel("Link or invite").fill(link);
    await lock.getByRole("button", { name: "Open the office" }).click();
    for (const open of [tab, second]) await open.locator("#channel-list").getByText("Landing").waitFor();

    // the same address with a new key: Crew was started again
    await tab.goto(`${url}/#key=${host.key.replace(/^../, "xx")}`);
    await lock.waitFor();
    await tab.goto(link);
    await tab.locator("#channel-list").getByText("Landing").waitFor();
    await other.close();
    expect(server.pendingRequests).toBeLessThan(5); // closed tabs do not keep their stream
  });
});

test("an invited person gets a page of their own: no settings, their own messages, and no Allow", async () => {
  await office(async (page, demo) => {
    const { token } = (await (await demo.call("/api/humans", { method: "POST", body: JSON.stringify({ id: "dana", handle: "Dana" }) })).json()) as { token: string };
    await page.locator("#people .person-row", { hasText: "Lead" }).locator(".add").click();
    await page.getByPlaceholder("Message Lead").fill("only for the owner");
    await page.keyboard.press("Enter");
    await page.locator("#pane-0 .receipt").waitFor();

    const theirs = await browser.newContext();
    const tab = await theirs.newPage();
    tab.setDefaultTimeout(8000);
    const problems: string[] = [];
    tab.on("pageerror", (err) => problems.push(err.message));
    tab.on("response", (res) => res.status() === 403 && problems.push(res.url()));
    await tab.goto(demo.url);
    await tab.getByLabel("Link or invite").fill(token);
    await tab.getByRole("button", { name: "Open the office" }).click();
    await tab.locator("#who-label", { hasText: "Dana" }).waitFor();
    expect(await tab.getByText("only for the owner").count()).toBe(0);
    for (const name of ["Settings", "Room settings"]) expect(await tab.getByRole("button", { name }).count()).toBe(0);

    await tab.locator("#pane-0 textarea").fill(DEMO_PROMPT);
    await tab.keyboard.press("Enter");
    const card = (on: Page) => on.locator(".ask-card", { hasText: "Designer" });
    await card(tab).getByText("The owner has to allow it.").waitFor();
    expect(await card(tab).getByRole("button").allTextContents()).toEqual(["Deny"]);
    await page.locator("#channel-list").getByText("Landing").click();
    await page.locator(".msg.bot", { hasText: "dana" }).first().waitFor(); // not "You"
    await card(page).getByText("The job is from Dana.").waitFor(); // in a room where you are not asked for your own
    await card(page).getByText("Show what changes").click();
    await card(page).locator("pre").getByText("+# Pricing").waitFor();
    await card(page).getByRole("button", { name: "Allow" }).click();
    await page.locator(".ask-card", { hasText: "Coder" }).getByRole("button", { name: "Deny" }).click();
    await tab.getByRole("button", { name: /copy\/pricing\.md/ }).waitFor();

    await tab.locator("#people .person-row", { hasText: "Coder" }).locator(".add").click();
    await tab.getByPlaceholder("Message Coder").fill("a question from Dana");
    await tab.keyboard.press("Enter");
    await tab.locator("#pane-0 .ask-card").getByRole("button", { name: "Deny" }).click(); // her private chats ask too
    await tab.locator("#pane-0 .receipt").waitFor();
    await tab.reload();
    await tab.locator("#people .dm-row", { hasText: "a question from Dana" }).first().waitFor({ state: "attached" });
    expect(problems).toEqual([]);
    await theirs.close();
  });
});

test("a project waits for its owner: a message opens the list, and is still there after the OK", async () => {
  await office(async (page, { cwd }) => {
    rmSync(join(cwd, ".crew", "trust"), { recursive: true }); // as if the folder had just been downloaded
    await page.reload();
    const first = page.getByRole("dialog", { name: "Before anyone works here" });
    await first.getByText("#landing: change files and run commands (auto-accept)").waitFor();
    await first.getByText("Coder, Designer, Lead, Tester").waitFor();
    await page.keyboard.press("Enter"); // a key that was meant for something else is not an OK
    await first.waitFor({ state: "hidden" });

    await send(page);
    await first.getByRole("button", { name: "Agree" }).click();
    await first.waitFor({ state: "hidden" });
    const draft = page.locator("#pane-0 textarea");
    expect(await draft.inputValue()).toBe(DEMO_PROMPT);
    await page.keyboard.press("Enter");
    await page.locator("#pane-0 .receipt").first().waitFor();
    const chip = page.getByRole("button", { name: "Waiting for your OK" });
    expect(await chip.count()).toBe(0);

    writeFileSync(join(cwd, ".crew", "mcp.json"), JSON.stringify({ servers: [{ name: "docs", command: "docs-server" }] }));
    await chip.click();
    const later = page.getByRole("dialog", { name: "New since you agreed" });
    expect(await later.getByRole("listitem").allTextContents()).toEqual(["MCP server docs: docs-server"]);
    await later.getByRole("button", { name: "Not now" }).click();
    await chip.waitFor();
  });
});

test("a job runs: one block per person, and a receipt opens its diff", async () => {
  await office(async (page) => {
    await send(page);
    await page.getByText("will wait for your next message").waitFor();
    for (const name of ["Lead", "Designer", "Coder"]) {
      const blocks = page.locator("#pane-0 .msg", { has: page.getByText(name, { exact: true }) });
      expect(await blocks.count()).toBe(1);
    }
    await page.getByRole("button", { name: /web\/pricing\.html/ }).click();
    await page.locator("dialog[open] .diff-add", { hasText: "<section" }).first().waitFor();
  });
});

test("undo takes one person's work back, and a file you edited since is left alone", async () => {
  await office(async (page, { cwd }) => {
    page.on("dialog", (dialog) => void dialog.accept());
    await send(page);
    await page.getByText("will wait for your next message").waitFor();
    const receipt = (path: string) => page.locator("#pane-0 .receipt", { hasText: path });

    await receipt("web/pricing.html").getByRole("button", { name: "Undo" }).click();
    await receipt("web/pricing.html").getByText("Undone").waitFor();
    expect(existsSync(join(cwd, "web/pricing.html"))).toBe(false);

    writeFileSync(join(cwd, "copy/pricing.md"), "mine now\n");
    await receipt("copy/pricing.md").getByRole("button", { name: "Undo" }).click();
    await receipt("copy/pricing.md").getByText("changed after this turn").waitFor();
    expect(readFileSync(join(cwd, "copy/pricing.md"), "utf8")).toBe("mine now\n");

    await page.reload();
    await receipt("web/pricing.html").getByText("Undone").waitFor();
    expect(await receipt("web/pricing.html").getByRole("button", { name: "Undo" }).count()).toBe(0);
  }, /Failed to load resource/);
});

test("two permission cards: the one you allow is the one that runs", async () => {
  await office(async (page, demo) => {
    await supervised(demo);
    await send(page);
    const card = (who: string) => page.locator(".ask-card", { hasText: `${who} wants to edit` });
    await card("Designer").waitFor();
    await card("Coder").waitFor();
    await card("Designer").getByText("Show what changes").click();
    await card("Designer").locator(".diff-add").first().waitFor();
    await card("Coder").getByRole("button", { name: "Deny" }).click();
    await card("Designer").getByRole("button", { name: "Allow" }).click();
    await page.getByRole("button", { name: /copy\/pricing\.md/ }).waitFor();
    expect(await page.getByRole("button", { name: /web\/pricing\.html/ }).count()).toBe(0);
  });
});

test("a question says when the file is not in the project, and what goes to a tool", async () => {
  await office(async (page) => {
    const label = (path: string) =>
      page.evaluate(async (path) => {
        const file = "/office/ask-card.js";
        return (await import(file)).askLabel("read", { path }) as string;
      }, path);
    expect(await label("src/a.ts")).toBe("read src/a.ts");
    expect(await label("C:/Users/me/a.ts")).toBe("read C:/Users/me/a.ts, outside this project");
    expect(await label("/home/me/a.ts")).toBe("read /home/me/a.ts, outside this project");
  });
});

test("a question says what a command gets that it does not have by itself", async () => {
  await office(async (page) => {
    const label = (more: Record<string, boolean>) =>
      page.evaluate(async (more) => {
        const file = "/office/ask-card.js";
        return (await import(file)).askLabel("shell", { command: "npm install", ...more }) as string;
      }, more);
    expect(await label({})).toBe("run npm install");
    expect(await label({ network: true })).toBe("run npm install, with the network");
    expect(await label({ network: true, outside: true })).toBe("run npm install, outside the sandbox");
  });
});

test("a waiting question survives leaving the room and a reload", async () => {
  await office(async (page, demo) => {
    await supervised(demo);
    await send(page);
    const cards = page.locator("#pane-0 .ask-card");
    const rooms = page.locator("#channel-list");
    await cards.nth(1).waitFor();

    await rooms.getByText("Ops").click();
    await rooms.getByLabel("Waiting for your answer").waitFor();
    await page.getByText("Give #ops a job").waitFor(); // the room has loaded
    expect(await cards.count()).toBe(0);
    expect(await page.title()).toBe("(2) Crew");

    await rooms.getByText("Landing").click();
    await cards.nth(1).waitFor();
    await page.reload();
    await cards.nth(1).waitFor();
    await cards.filter({ hasText: "Designer" }).getByRole("button", { name: "Allow" }).click();
    await cards.filter({ hasText: "Coder" }).getByRole("button", { name: "Deny" }).click();
    await page.getByRole("button", { name: /copy\/pricing\.md/ }).waitFor();
    expect(await page.title()).toBe("Crew");
  });
});

test("what a room says while you are in another one stays out of it", async () => {
  await office(async (page, demo) => {
    await supervised(demo);
    await send(page);
    await page.locator("#pane-0 .ask-card").nth(1).waitFor();
    await page.locator("#channel-list").getByText("Ops").click();
    await page.getByText("Give #ops a job").waitFor();
    const { asks } = (await (await demo.call("/api/bootstrap")).json()) as { asks: { id: string }[] };
    for (const { id } of asks) {
      await demo.call("/api/permission", { method: "POST", body: JSON.stringify({ decision: "allow", id }) });
    }
    await page.locator("#channel-list .badge", { hasText: "4" }).waitFor();
    expect(await page.locator("#pane-0 .msg").count()).toBe(0);
  });
});

test("a question sends one notification, and only when you look elsewhere", async () => {
  await office(async (page, demo) => {
    await page.addInitScript(() => {
      const sent: string[] = [];
      class FakeNotification {
        static permission = "default";
        static async requestPermission() {
          return (FakeNotification.permission = "granted");
        }
        constructor(title: string, opts: { body: string }) {
          sent.push(`${title}: ${opts.body}`);
        }
      }
      Object.assign(window, { Notification: FakeNotification, sent, away: false });
      document.hasFocus = () => !(window as unknown as { away: boolean }).away;
    });
    await page.reload();
    await page.locator("#app-settings").click();
    await page.getByLabel("Notify me when someone waits for my answer").check();
    await page.keyboard.press("Escape");
    await supervised(demo);
    await page.evaluate(() => Object.assign(window, { away: true }));
    await send(page);
    await page.locator("#pane-0 .ask-card").nth(1).waitFor();
    const sent = () => page.evaluate(() => (window as unknown as { sent: string[] }).sent.slice().sort());
    expect(await sent()).toEqual([
      "Coder is waiting for you: Wants to edit web/pricing.html",
      "Designer is waiting for you: Wants to edit copy/pricing.md",
    ]);
  });
});

test("a receipt says that there was a private message, and the room does not see its text", async () => {
  await office(async (page, { url }) => {
    const draft = page.locator("#pane-0 textarea");
    await page.locator("#people .person-row", { hasText: "Lead" }).locator(".add").click();
    await page.getByPlaceholder("Message Lead").waitFor();
    await draft.fill("Use red for the button");
    await draft.press("Enter");
    await page.locator("#pane-0 .receipt").waitFor();
    await page.locator("#channel-list").getByText("Landing").click();
    await page.getByText("Give #landing a job").waitFor();
    await send(page);
    const line = page.getByText("There was also a private message to Lead. This room cannot see it.");
    await line.waitFor();
    await page.getByText("will wait for your next message").waitFor();
    await page.goto(url);
    await line.waitFor();
    expect(await line.count()).toBe(1);
    expect(await page.locator("#pane-0 .log").textContent()).not.toContain("Use red");
  });
});

test("a receipt shows the tokens and the cost", async () => {
  await office(async (page) => {
    await send(page);
    await page.getByText("will wait for your next message").waitFor();
    await page.locator("#pane-0 .receipt", { hasText: "web/pricing.html" }).getByText(/^[\d,]+ tokens, \$0\.00$/).waitFor();
  });
});

test("someone on a CLI gets a receipt from the disk, with Undo only if they worked alone", async () => {
  await office(async (page, { url, cwd, host }) => {
    saveProviders(cwd, { ...defaultProviders(), claude: { enabled: true, binary: process.execPath } });
    agreeToAll(host);
    for (const id of ["coder", "designer"]) host.workspace.updateBot(id, { harness: "claude" });
    const pages = ["index.html", "a.html", "b.html"];
    let work = () => writeFileSync(join(cwd, pages.shift()!), "<h1>Hi</h1>\n");
    host.harnessRun = async function* () {
      await Bun.sleep(300); // long enough for both to have looked at the folder
      work();
      await Bun.sleep(300);
      yield JSON.stringify({ type: "result", subtype: "success", result: "I only changed `other.txt`." });
    };
    const draft = page.locator("#pane-0 textarea");
    const receipt = page.locator("#pane-0 .receipt").last();
    await draft.fill("@coder go");
    await draft.press("Enter");
    await receipt.locator(".receipt-file", { hasText: "index.html" }).waitFor();
    page.once("dialog", (dialog) => void dialog.accept());
    await receipt.getByRole("button", { name: "Undo" }).click();
    await receipt.getByText("Undone").waitFor();
    expect(existsSync(join(cwd, "index.html"))).toBe(false);

    await draft.fill("@coder @designer go");
    await draft.press("Enter");
    await page.getByText("Designer was at work too.").waitFor();
    await page.getByText("Coder was at work too.").waitFor();
    expect(await page.locator("#pane-0 .receipt-undo").count()).toBe(0);

    work = () => writeFileSync(join(cwd, ".env"), "KEY=sample");
    await draft.fill("@coder settings");
    await draft.press("Enter");
    await receipt.getByText("Crew did not read all of these files, so there is no Undo.").waitFor();

    work = () => {
      for (let i = 0; i < 104; i += 1) writeFileSync(join(cwd, `f${i}.txt`), "x\n");
    };
    await draft.fill("@coder many");
    await draft.press("Enter");
    await receipt.getByText("Too many files changed").waitFor();
    expect(await receipt.locator(".receipt-file").count()).toBe(9); // eight files and the button
    await receipt.getByRole("button", { name: "96 more files" }).click();
    await page.getByRole("dialog").locator("summary", { hasText: "f95.txt" }).waitFor();
    await page.keyboard.press("Escape");

    work = () => {};
    await draft.fill("@coder again");
    await draft.press("Enter");
    await receipt.getByText("No files changed").waitFor();
    await page.goto(url);
    await page.getByText("Designer was at work too.").waitFor();
  });
});

test("a replay acts the last job out again and changes nothing", async () => {
  await office(async (page, demo) => {
    await supervised(demo);
    await send(page);
    for (const who of ["Designer", "Coder"]) {
      await page.locator(".ask-card", { hasText: who }).getByRole("button", { name: "Allow" }).click();
    }
    await page.getByText("will wait for your next message").waitFor();
    await page.locator("#pane-0 .send", { hasText: "Send" }).waitFor();

    const writes: string[] = [];
    page.on("request", (req) => req.method() !== "GET" && writes.push(req.url()));
    const messages = page.locator("#pane-0 .msg");
    const player = page.getByRole("region", { name: "Replay" });
    const composer = page.locator("#pane-0 .composer");
    await page.getByRole("button", { name: "Replay the last job" }).click();
    await player.getByText("Job 1 of 1").waitFor();
    expect(await composer.isVisible()).toBe(false);
    expect(await messages.count()).toBeLessThan(3);

    // the floor moves with it
    await page.waitForFunction(() => {
      const { members } = (window as unknown as FloorWindow).__floorGame.debugState();
      return members.some((m) => m.pose !== "idle");
    });
    await player.getByRole("button", { name: "Pause" }).click();
    const position = player.getByRole("slider");
    await position.fill((await position.getAttribute("max"))!);
    expect(await messages.count()).toBe(4);
    await page.getByText("Coder asked to edit web/pricing.html. You allowed it.").waitFor();
    expect(await page.getByRole("button", { name: "Undo" }).count()).toBe(0);

    // it also fits a phone
    await page.setViewportSize({ width: 390, height: 780 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect((await player.boundingBox())!.width).toBeLessThan(390);
    await page.setViewportSize({ width: 1440, height: 900 });

    await position.fill("0");
    expect(await messages.count()).toBe(1);
    await player.getByRole("button", { name: "Close the replay" }).click();
    await composer.waitFor();
    await page.getByRole("button", { name: "Undo" }).nth(1).waitFor(); // the room is loaded again
    expect(await messages.count()).toBe(4);
    expect(await page.getByRole("button", { name: "Undo" }).count()).toBe(2);
    expect(writes).toEqual([]);
  });
});

test("opening another room ends a replay", async () => {
  await office(async (page) => {
    await send(page);
    await page.getByText("will wait for your next message").waitFor();
    await page.locator("#pane-0 .send", { hasText: "Send" }).waitFor();
    await page.getByRole("button", { name: "Replay the last job" }).click();
    await page.getByRole("region", { name: "Replay" }).waitFor();
    await page.locator("#channel-list").getByText("Ops").click();
    await page.getByText("Give #ops a job").waitFor();
    await page.waitForTimeout(1500); // the next steps would have come by now
    expect(await page.locator("#pane-0 .msg").count()).toBe(0);
    expect(await page.locator("#pane-0 .composer").isVisible()).toBe(true);
  });
});

test("a second account for a CLI can be given to one person", async () => {
  await office(async (page, { url, cwd, host }) => {
    // any program that exists stands in for Claude Code
    saveProviders(cwd, { ...defaultProviders(), claude: { enabled: true, binary: process.execPath } });
    agreeToAll(host);
    await page.goto(url);
    await page.locator("#app-settings").click();
    await page.getByRole("button", { name: "Providers" }).or(page.getByRole("tab", { name: "Providers" })).first().click();
    const card = page.locator("#prov-claude");
    await card.getByRole("button", { name: "Claude settings" }).press("Enter");
    await card.locator(".account-add").click();
    await card.getByLabel("Name").fill("Side project");
    await card.getByLabel("How it pays").selectOption("key");
    await card.getByLabel("Key", { exact: true }).fill("sample-key-000-1234");
    await card.locator(".account-form .primary").click();
    await card.getByText("Key samp…1234").waitFor();
    await page.keyboard.press("Escape");

    const sheet = page.locator("#bot-modal");
    const open = () => page.evaluate(() => import("/office/person-sheet.js" as string).then((m) => m.openBotSettings("coder")));
    await open();
    await sheet.locator(".model-picker-btn").first().waitFor();
    expect(await sheet.getByLabel("Account").isVisible()).toBe(false); // OpenRouter has none
    await sheet.locator("#bot-model").selectOption("harness:claude", { force: true });
    await sheet.getByLabel("Account").selectOption({ label: "Side project" });
    await sheet.getByRole("button", { name: "Save" }).click();
    await sheet.waitFor({ state: "hidden" });
    await open();
    await sheet.getByLabel("Account").waitFor();
    expect(await sheet.getByLabel("Account").inputValue()).toBe("side-project");
  });
});

test("a person has the same face everywhere, and a new look shows at once", async () => {
  await office(async (page) => {
    const face = (selector: string) => page.evaluate((s) => getComputedStyle(document.querySelector(s)!).backgroundImage, selector);
    const inRail = '.person[data-id="coder"] .avatar';
    await page.locator('#here-list .avatar[data-face="coder"]').waitFor();
    const before = await face(inRail);
    expect(before).toStartWith("url(");
    expect(await face('#here-list .avatar[data-face="coder"]')).toBe(before);

    await page.locator('.person-row:has([data-id="coder"])').hover();
    await page.getByRole("button", { name: "Edit @coder" }).click();
    const inSheet = await face("#bot-face");
    await page.getByRole("button", { name: "Hair: curly" }).click();
    expect(await face("#bot-face")).not.toBe(inSheet);
    await page.getByRole("button", { name: "Save" }).click();
    await page.locator("#bot-modal").waitFor({ state: "hidden" });
    const after = await face(inRail);
    expect(after).not.toBe(before);
    expect(await face('#here-list .avatar[data-face="coder"]')).toBe(after);
  });
});

test("your own look changes on the page at once, and quick clicks are saved together", async () => {
  await office(async (page, { call }) => {
    const saves: string[] = [];
    page.on("request", (req) => req.method() === "PUT" && req.url().endsWith("/api/looks") && saves.push(req.postData()!));
    await page.locator("#floor-decor > summary").click();
    await page.getByRole("button", { name: "Skin: dark" }).first().click();
    await page.getByRole("button", { name: "Hair: curly" }).first().click();
    const top = page.getByRole("button", { name: "Top: polo" }).first();
    const answer = page.waitForResponse((res) => res.url().endsWith("/api/looks"));
    await top.click();
    expect(await top.getAttribute("aria-pressed")).toBe("true");
    await answer;
    const look = { skin: "dark", hair: "curly", top: "polo" };
    expect(saves.map((body) => JSON.parse(body))).toEqual([look]);
    const looks = (await (await call("/api/looks")).json()) as { humans: Record<string, unknown> };
    expect(Object.values(looks.humans)).toEqual([look]);
  });
});

test("a symbol picked for a person replaces their character", async () => {
  await office(async (page) => {
    await page.locator('.person-row:has([data-id="tester"])').hover();
    await page.getByRole("button", { name: "Edit @tester" }).click();
    await page.locator("#bot-icon-btn").click();
    const symbol = page.locator("#bot-icon-menu button").nth(3);
    const picked = (await symbol.textContent())!;
    await symbol.click();
    await page.getByRole("button", { name: "Save" }).click();
    await page.locator("#bot-modal").waitFor({ state: "hidden" });
    const avatar = page.locator('.person[data-id="tester"] .avatar', { hasText: picked });
    await avatar.waitFor(); // the list is drawn again a moment after the sheet closes
    expect(await avatar.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
  });
});

test("work that is handed over flies to the next desk as a note", async () => {
  await office(async (page) => {
    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const floor = (window as unknown as FloorWindow).__floorGame;
      setInterval(() => floor.debugState().notes.forEach((note) => seen.add(`${note.from} to ${note.to}`)), 15);
    });
    const draft = page.locator("#pane-0 textarea");
    await draft.fill(DEMO_PROMPT);
    await draft.press("Enter");
    await page.getByText("will wait for your next message").waitFor();
    const seen = () => page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen].sort());
    expect(await seen()).toEqual(["coder to tester", "lead to coder", "lead to designer", "you to lead"]);
    await page.waitForFunction(() => !(window as unknown as FloorWindow).__floorGame.debugState().notes.length);
  });
});

test("the settings window keeps its size from one page to the next", async () => {
  await office(async (page) => {
    await page.locator("#app-settings").click();
    const sizes = new Set<string>();
    for (const tab of await page.locator("[data-settings-tab]").all()) {
      await tab.click();
      sizes.add(JSON.stringify(await page.locator("#app-modal").boundingBox()));
    }
    expect(sizes.size).toBe(1);
  });
});

test("the floor reacts: walk, expand, and enter a room through its door", async () => {
  await office(async (page) => {
    const canvas = page.locator(".floor-canvas");
    const at = (x: number, y: number) =>
      page.evaluate(([x, y]) => (window as unknown as FloorWindow).__floorGame.debugWorldToScreen(x!, y!), [x, y]);

    await canvas.click({ position: await at(8, 8) });
    await page.waitForFunction(() => {
      const { you } = (window as unknown as FloorWindow).__floorGame.debugState();
      return you.at.x === 8 && you.at.y === 8;
    });

    const before = (await canvas.boundingBox())!.width;
    await page.getByRole("button", { name: "Make the floor bigger" }).click();
    await page.waitForFunction((w) => document.querySelector(".floor-canvas")!.clientWidth > w * 1.3, before);
    await page.getByRole("button", { name: "Make the floor smaller" }).click();
    await page.waitForFunction((w) => document.querySelector(".floor-canvas")!.clientWidth < w * 1.1, before);
    await page.waitForTimeout(150); // one repaint at the new size

    const door = await page.evaluate(
      () => (window as unknown as FloorWindow).__floorGame.debugState().doors[0]!.slot.x,
    );
    const foot = await at(door, 0);
    await canvas.click({ position: { x: foot.x, y: foot.y - 22 } });
    await page.getByText("Give #ops a job").waitFor();
  });
});

test("the floor is dark at night, except where a lamp is", async () => {
  await office(async (page) => {
    /** How bright a piece of floor is, from 0 to 255. */
    const at = async (hour: number, x: number, y: number) => {
      // not page.clock: it also replaces the timers that the floor paints with
      await page.evaluate((h) => {
        Date.prototype.getHours = () => h;
        Date.prototype.getMinutes = () => 0;
      }, hour);
      await page.waitForTimeout(250); // a room at rest paints 11 times a second
      return page.evaluate(
        ([x, y]) => {
          const canvas = document.querySelector<HTMLCanvasElement>(".floor-canvas")!;
          const p = (window as unknown as FloorWindow).__floorGame.debugWorldToScreen(x!, y!);
          const scale = canvas.width / canvas.clientWidth;
          const { data } = canvas.getContext("2d")!.getImageData(p.x * scale - 4, p.y * scale - 4, 8, 8);
          return data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) / (data.length * 0.75);
        },
        [x, y],
      );
    };
    const [lamp, corner] = [[12, 4], [5, 8]] as const;
    const left = async (spot: readonly [number, number]) => (await at(23, ...spot)) / (await at(12, ...spot));
    const [nearLamp, inCorner] = [await left(lamp), await left(corner)];
    expect(inCorner).toBeLessThan(0.75);
    expect(nearLamp).toBeGreaterThan(inCorner + 0.15);
  });
});

test("the floor has one pixel for each pixel of the screen", async () => {
  await office(async (page, { link }) => {
    // the window moves to a screen with another scale and keeps its size
    const screen = await page.context().newCDPSession(page);
    await screen.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
    await page.waitForFunction(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(".floor-canvas")!;
      return Math.abs(canvas.width - canvas.clientWidth * 2) < 2;
    });

    // Windows at 125%. This needs its own browser: with an emulated scale the page is told a wrong number.
    const scaled = await startChrome(["--force-device-scale-factor=1.25"]);
    try {
      const context = await scaled.newContext({ viewport: null });
      const laptop = await context.newPage();
      await laptop.goto(link);
      await laptop.waitForFunction(() => "__floorGame" in window);
      const cdp = await context.newCDPSession(laptop);
      const { windowId } = await cdp.send("Browser.getWindowForTarget");
      for (const width of [1366, 1440, 1536, 1707]) {
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { width, height: 900 } });
        await laptop.waitForTimeout(200);
        const { drawn, shown } = await laptop.evaluate(
          () =>
            new Promise<{ drawn: number[]; shown: number[] }>((done) => {
              const canvas = document.querySelector<HTMLCanvasElement>(".floor-canvas")!;
              new ResizeObserver(([entry]) => {
                const box = entry!.devicePixelContentBoxSize[0]!;
                done({ drawn: [canvas.width, canvas.height], shown: [box.inlineSize, box.blockSize] });
              }).observe(canvas, { box: "device-pixel-content-box" });
            }),
        );
        expect({ width, drawn }).toEqual({ width, drawn: shown });
      }
    } finally {
      await scaled.close();
    }
  });
});

test("the floor runs one loop, also after its tab was in the background", async () => {
  await office(async (page) => {
    const loops = await page.evaluate(async () => {
      const ask = requestAnimationFrame.bind(window);
      const drop = cancelAnimationFrame.bind(window);
      // a tab in the background gets no frames
      const waiting = new Map<number, FrameRequestCallback>();
      window.requestAnimationFrame = (callback) => (waiting.set(-waiting.size - 1, callback), -waiting.size);
      window.cancelAnimationFrame = (id) => void waiting.delete(id);
      await new Promise((done) => setTimeout(done, 1500));

      let asked = 0;
      window.requestAnimationFrame = (callback) => (asked++, ask(callback));
      window.cancelAnimationFrame = drop;
      waiting.forEach((callback) => ask(callback));
      const frames = (count: number) =>
        new Promise<void>((done) => {
          const next = () => (count-- > 0 ? ask(next) : done());
          next();
        });
      await frames(3);
      asked = 0;
      await frames(20);
      return asked / 20;
    });
    expect(loops).toBeGreaterThan(0.5);
    expect(loops).toBeLessThan(1.5);
  });
});

test("an empty room does not offer to jump to the latest message", async () => {
  await office(async (page) => {
    await page.setViewportSize({ width: 1440, height: 400 });
    await send(page);
    const jump = page.locator("#pane-0 .jump-latest");
    const thread = page.locator("#pane-0 .thread");
    await page.getByText("will wait for your next message").waitFor();
    await thread.evaluate((el) => (el.scrollTop = 5));
    await page.waitForTimeout(100);
    await jump.evaluate((el: HTMLElement) => (el.hidden = false)); // as a new message does while you read older ones
    await page.locator('.channel[data-id="ops"], [data-id="ops"]').first().click();
    await page.getByText("Give #ops a job").waitFor();
    await page.waitForTimeout(150);
    expect(await jump.isVisible()).toBe(false);
  });
});

test("someone in an empty room is mentioned with a click, and changes clothes at once", async () => {
  await office(async (page) => {
    const coder = page.locator("#pane-0 .thread-empty").getByRole("button", { name: "@coder" });
    await coder.click();
    expect(await page.locator("#pane-0 textarea").inputValue()).toBe("@coder ");

    const picture = async () => Bun.hash(await coder.locator("canvas").evaluate((c) => (c as HTMLCanvasElement).toDataURL()));
    const before = await picture();
    await page.getByRole("button", { name: "Edit @coder" }).click();
    await page.locator("#bot-modal").getByRole("button", { name: "hoodie" }).click();
    await page.locator("#bot-modal").getByRole("button", { name: "Save" }).click();
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    expect(await picture()).not.toBe(before);
  });
});

/** The server answers at once, but the answer reaches the page late. By then it is out of date. */
async function lateThread(page: Page, id: string, ms: number): Promise<void> {
  await page.route(
    (url) => url.pathname === "/api/thread" && url.searchParams.get("id") === id,
    async (route) => {
      const response = await route.fetch();
      await Bun.sleep(ms);
      await route.fulfill({ response });
    },
  );
}

test("a message sent while the room is still loading is not wiped", async () => {
  await office(async (page) => {
    await lateThread(page, "landing", 1000);
    await page.reload();
    await page.waitForFunction(() => document.querySelector("#pane-0 .room-title")?.textContent === "# Landing");
    await send(page);
    await page.getByText("will wait for your next message").waitFor();
    await page.waitForTimeout(1200); // past the late answer
    expect(await page.getByText("will wait for your next message").count()).toBe(1);
    expect(await page.locator("#pane-0 .msg.you").count()).toBe(1);
  });
});

test("a slow room does not paint over the one opened after it", async () => {
  await office(async (page) => {
    await send(page);
    await page.getByText("will wait for your next message").waitFor();
    await page.locator("#channel-list").getByText("Ops").click();
    await page.getByText("Give #ops a job").waitFor();
    await lateThread(page, "landing", 700);
    await page.locator("#channel-list").getByText("Landing").click();
    await page.locator("#channel-list").getByText("Ops").click();
    await page.waitForTimeout(1000);
    expect(await page.locator("#pane-0 .room-title").textContent()).toBe("# Ops");
    expect(await page.locator("#pane-0 .msg").count()).toBe(0);
  });
});

test("a DM shows what the person is for, and says when nobody wrote it", async () => {
  await office(async (page, { call }) => {
    await call("/api/bots", { method: "POST", body: JSON.stringify({ id: "sam", name: "Sam" }) });
    await page.reload();
    const openChat = async (name: string) => {
      await page.locator("#people .person-row", { hasText: name }).locator(".add").click();
      await page.waitForFunction(
        (n) => document.querySelector("#pane-0 .room-title")?.textContent?.includes(n),
        name,
      );
    };
    const brief = page.locator("#pane-0 .room-brief");
    await openChat("Sam");
    expect(await brief.textContent()).toBe("No soul yet. Works as a generalist.");
    await page.setViewportSize({ width: 1280, height: 800 });
    expect(await brief.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // not cut off
    await brief.click();
    await page.locator("#bot-modal[open]").waitFor();
    expect(await page.locator("#bot-id").inputValue()).toBe("@sam");
    await page.locator("#bot-soul").fill("You own the pricing page.");
    await page.locator("#bot-save").click();
    await page.getByText("You own the pricing page.").first().waitFor();
    expect(await brief.textContent()).toBe("You own the pricing page.");
  });
});
