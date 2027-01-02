import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedProvider, type TurnReceipt } from "@crew/core";
import { createHost, readThread, sayChannel, threadDiff } from "./host";
import { agreeToAll } from "./project-trust";
import { defaultProviders, saveProviders } from "./providers";
import { undoTurn } from "./undo";

/** An office whose people run on a stand-in for Claude Code. `work` is what it does to the disk, whatever it says. */
function office(people: string[], work: (botId: string, cwd: string) => void | Promise<void>, claim = "I did it all.") {
  const cwd = mkdtempSync(join(tmpdir(), "crew-cli-receipt-"));
  writeFileSync(join(cwd, "page.html"), "<h1>Old</h1>\n<p>Text</p>\n");
  writeFileSync(join(cwd, ".env"), "KEY=sample-before");
  saveProviders(cwd, { ...defaultProviders(), claude: { enabled: true, binary: process.execPath } });
  const host = createHost({
    cwd,
    home: cwd,
    provider: new ScriptedProvider([]),
    harnessRun: async function* (argv) {
      const file = /brief at (.+?prompt\.txt)/.exec(argv.join("\n"))![1]!;
      const prompt = readFileSync(file, "utf8");
      await work(/^You are .* \(@([\w-]+)\)\.$/m.exec(prompt)![1]!, cwd);
      yield JSON.stringify({ type: "result", subtype: "success", result: claim });
    },
  });
  for (const id of people) host.workspace.addBot({ id, name: id, harness: "claude" });
  host.workspace.addChannel({ id: "landing", leadBotId: people[0]!, memberBotIds: people, permissionMode: "auto-accept" });
  agreeToAll(host);
  const receipts = () =>
    readThread(host, "channel", "landing", { thinking: false, verbose: false }).filter((row) => row?.type === "receipt") as ({
      id: string;
      botId: string;
      undone: boolean;
    } & TurnReceipt)[];
  return { cwd, host, receipts, undo: () => undoTurn(host, "channel", "landing", receipts()[0]!.id) };
}

test("a CLI person claims one thing and does another: the receipt shows the disk, and undo restores it", async () => {
  const { cwd, host, receipts, undo } = office(
    ["coder"],
    (_, root) => {
      writeFileSync(join(root, "page.html"), "<h1>New</h1>\n<p>Text</p>\n");
      mkdirSync(join(root, "css"));
      writeFileSync(join(root, "css/site.css"), "h1 {}\n");
    },
    "I only changed `readme.md`.",
  );
  await sayChannel(host, "landing", "go");
  expect(receipts()[0]).toMatchObject({
    files: [
      { path: "css/site.css", created: true, added: 1, removed: 0 },
      { path: "page.html", created: false, added: 1, removed: 1 },
    ],
    disk: { checked: true, alongside: [], undo: true },
  });
  expect(threadDiff(host, "channel", "landing").map(({ path, tool, snippet }) => [path, tool, snippet])).toEqual([
    ["css/site.css", "disk", "--- a/css/site.css\n+++ b/css/site.css\n@@\n+h1 {}"],
    ["page.html", "disk", "--- a/page.html\n+++ b/page.html\n@@\n-<h1>Old</h1>\n+<h1>New</h1>"],
  ]);

  expect(undo().files.sort()).toEqual(["css/site.css", "page.html"]);
  expect(readFileSync(join(cwd, "page.html"), "utf8")).toBe("<h1>Old</h1>\n<p>Text</p>\n");
  expect(existsSync(join(cwd, "css/site.css"))).toBe(false);
  expect(receipts()[0]!.undone).toBe(true);
  expect(threadDiff(host, "channel", "landing").every((row) => row.undone)).toBe(true);
});

test("undo brings a deleted file back", async () => {
  const { cwd, host, receipts, undo } = office(["coder"], (_, root) => rmSync(join(root, "page.html")));
  await sayChannel(host, "landing", "go");
  expect(receipts()[0]!.files).toEqual([{ path: "page.html", created: false, deleted: true, added: 0, removed: 2 }]);
  undo();
  expect(readFileSync(join(cwd, "page.html"), "utf8")).toBe("<h1>Old</h1>\n<p>Text</p>\n");
});

test("a changed secret is named, its content is not in the log, and undo touches nothing", async () => {
  const { cwd, host, receipts, undo } = office(["coder"], (_, root) => {
    writeFileSync(join(root, ".env"), "KEY=sample-after-the-turn");
    writeFileSync(join(root, "page.html"), "changed\n");
  });
  await sayChannel(host, "landing", "go");
  expect(receipts()[0]!.files.map((f) => f.path)).toEqual([".env", "page.html"]);
  const log = readdirSync(join(cwd, ".crew/logs"), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => readFileSync(join(cwd, ".crew/logs", name), "utf8"))
    .join("");
  expect(log).toContain("page.html");
  expect(log).not.toContain("sample-");
  expect(undo).toThrow("cannot be undone");
  expect(readFileSync(join(cwd, "page.html"), "utf8")).toBe("changed\n");
});

test("two CLI people at once: each receipt names the other, and neither can be undone", async () => {
  const { cwd, host, receipts, undo } = office(["coder", "designer"], async (id, root) => {
    writeFileSync(join(root, `${id}.txt`), "x\n");
    await Bun.sleep(150);
  });
  await sayChannel(host, "landing", "@coder @designer go");
  const rows = receipts().sort((a, b) => (a.botId < b.botId ? -1 : 1));
  expect(readdirSync(cwd).filter((name) => name.endsWith(".txt")).sort()).toEqual(["coder.txt", "designer.txt"]);
  expect(rows.map((row) => [row.botId, row.disk?.alongside, row.disk?.undo])).toEqual([
    ["coder", ["designer"], false],
    ["designer", ["coder"], false],
  ]);
  expect(undo).toThrow("cannot be undone");
});

test("a turn that failed still shows what it left behind", async () => {
  const { host, receipts } = office(["coder"], (_, root) => {
    writeFileSync(join(root, "half.txt"), "half\n");
    throw new Error("the connection was lost");
  });
  await sayChannel(host, "landing", "go");
  expect(receipts()[0]!.files.map((f) => f.path)).toEqual(["half.txt"]);
});

test("nothing changed: an empty receipt that was checked", async () => {
  const { host, receipts } = office(["coder"], () => {});
  await sayChannel(host, "landing", "go");
  expect(receipts()[0]).toMatchObject({ files: [], disk: { checked: true, undo: false } });
});
