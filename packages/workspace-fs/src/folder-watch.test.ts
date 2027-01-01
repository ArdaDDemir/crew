import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { DiskChange } from "@crew/core";
import { FolderWatch } from "./folder-watch";

function project(files: Record<string, string | Uint8Array> = {}) {
  const root = mkdtempSync(join(tmpdir(), "crew-watch-"));
  const put = (path: string, body: string | Uint8Array) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  };
  for (const [path, body] of Object.entries(files)) put(path, body);
  return { root, put, git: (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" }) };
}

async function during(root: string, work: () => void, watch = new FolderWatch(root)): Promise<DiskChange[]> {
  const visit = watch.enter("coder");
  await visit.look();
  work();
  const report = await visit.report();
  visit.leave();
  if (!report.checked) throw new Error("not checked");
  return report.changes;
}

for (const repo of [false, true]) {
  test(`new, changed, and deleted files are found ${repo ? "in a git repository" : "without git"}`, async () => {
    const { root, put, git } = project({ "a.txt": "one\n", "src/b.txt": "two\n", "same.txt": "same\n" });
    if (repo) git("init", "-q");
    const changes = await during(root, () => {
      put("a.txt", "uno\n");
      put("src/new.txt", "hi\n");
      put("same.txt", "same\n");
      rmSync(join(root, "src/b.txt"));
    });
    expect(changes).toEqual([
      { path: "a.txt", before: "one\n", after: "uno\n" },
      { path: "src/b.txt", before: "two\n", after: null },
      { path: "src/new.txt", before: null, after: "hi\n" },
    ]);
  });
}

test("a second turn starts from where the first one ended", async () => {
  const { root, put } = project({ "a.txt": "1" });
  const watch = new FolderWatch(root);
  await during(root, () => put("a.txt", "22"), watch);
  put("a.txt", "333"); // you, between the turns
  expect(await during(root, () => put("a.txt", "4444"), watch)).toEqual([{ path: "a.txt", before: "333", after: "4444" }]);
});

test("what git ignores, and Crew's own files, are not the project", async () => {
  const { root, put, git } = project({ ".gitignore": "out/\n" });
  git("init", "-q");
  const changes = await during(root, () => {
    put("out/bundle.js", "x");
    put(".crew/logs/a.jsonl", "x");
    put("kept.txt", "x");
  });
  expect(changes.map((c) => c.path)).toEqual(["kept.txt"]);
});

test("a changed .gitignore neither deletes nor creates a file", async () => {
  const { root, put, git } = project({ ".gitignore": "old.txt\n", "old.txt": "was ignored\n", "notes.txt": "mine\n" });
  git("init", "-q");
  await Bun.sleep(2100); // older than the clock step
  const changes = await during(root, () => put(".gitignore", "notes.txt\n"));
  expect(changes.map((c) => c.path)).toEqual([".gitignore"]);
});

test("an ignored file that comes into view and changes is not taken for a new one", async () => {
  const { root, put, git } = project({ ".gitignore": "notes.txt\n", "notes.txt": "mine\n" });
  git("init", "-q");
  await Bun.sleep(2100);
  const changes = await during(root, () => {
    put(".gitignore", "");
    put("notes.txt", "mine, edited\n");
  });
  expect(changes.find((c) => c.path === "notes.txt")).toEqual({ path: "notes.txt", before: undefined, after: "mine, edited\n" });
});

test("a renamed file is one deleted and one new file", async () => {
  const { root } = project({ "old.txt": "text\n" });
  await Bun.sleep(2100);
  expect(await during(root, () => renameSync(join(root, "old.txt"), join(root, "new.txt")))).toEqual([
    { path: "new.txt", before: null, after: "text\n" },
    { path: "old.txt", before: "text\n", after: null },
  ]);
});

test("git init during a turn is not a change of every file", async () => {
  const { root, put, git } = project({ "a.txt": "a\n" });
  const changes = await during(root, () => {
    git("init", "-q");
    put("b.txt", "b\n");
  });
  expect(changes.map((c) => c.path)).toEqual(["b.txt"]);
});

test("secrets and files that are not text are named, never read", async () => {
  const { root, put } = project({ ".env": "KEY=sample-1", "logo.png": new Uint8Array([137, 0, 1]), "latin.txt": new Uint8Array([233, 10]) });
  const changes = await during(root, () => {
    put(".env", "KEY=sample-22");
    put("logo.png", new Uint8Array([137, 0, 2]));
    put("latin.txt", new Uint8Array([234, 10]));
  });
  expect(changes).toEqual([
    { path: ".env", before: undefined, after: undefined },
    { path: "latin.txt", before: undefined, after: undefined },
    { path: "logo.png", before: undefined, after: undefined },
  ]);
});

test("a picture that is saved again without a change is not listed", async () => {
  const { root } = project({ "logo.png": new Uint8Array([137, 0, 1]) });
  expect(await during(root, () => utimesSync(join(root, "logo.png"), 1, 1))).toEqual([]);
});

test("people who work at the same time are named to each other", async () => {
  const { root } = project();
  const watch = new FolderWatch(root);
  const early = watch.enter("lead");
  early.leave();
  const coder = watch.enter("coder");
  await coder.look();
  const designer = watch.enter("designer");
  await designer.look();
  designer.leave();
  expect(await coder.report()).toEqual({ checked: true, changes: [], alongside: ["designer"] });
  expect(await designer.report()).toEqual({ checked: true, changes: [], alongside: ["coder"] });
});

test("one file that cannot be read does not stop the comparison", async () => {
  const { root, put } = project({ "a.txt": "1", "locked.db": "1" });
  const visit = new FolderWatch(root, undefined, async (path) => {
    if (path.endsWith("locked.db")) throw Object.assign(new Error("in use"), { code: "EBUSY" });
    return readFileSync(path);
  }).enter("coder");
  await visit.look();
  put("a.txt", "22");
  put("locked.db", "22");
  expect(await visit.report()).toEqual({
    checked: true,
    alongside: [],
    changes: [
      { path: "a.txt", before: "1", after: "22" },
      { path: "locked.db", before: undefined, after: undefined },
    ],
  });
});

test("a folder with too many files is not compared", async () => {
  const { root } = project({ "a.txt": "", "b.txt": "", "c.txt": "" });
  const visit = new FolderWatch(root, 2).enter("coder");
  await visit.look();
  expect(await visit.report()).toEqual({ checked: false });
});
