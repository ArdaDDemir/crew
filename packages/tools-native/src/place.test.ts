import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryEventStore, MemoryWorkspace, runBotTurn, ScriptedProvider, type PermissionMode, type Tool } from "@crew/core";
import { realPlace } from "./place";
import { nativeTools } from "./tools";

const windows = process.platform === "win32";
const slashed = (path: string) => path.replaceAll("\\", "/");

/** A project, and a folder beside it that the project has links to. */
function folders() {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "crew-place-")));
  const [root, out] = [join(base, "project"), join(base, "outside")];
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, ".crew"));
  mkdirSync(out);
  writeFileSync(join(root, ".env"), "KEY=1");
  writeFileSync(join(root, ".crew", "config.json"), "{}");
  writeFileSync(join(root, "src", "a.txt"), "inside");
  writeFileSync(join(out, "o.txt"), "private");
  const link = (name: string, to: string) => symlinkSync(to, join(root, name), "junction");
  return { base, root, out, link };
}

/** A tool of an MCP server. Nobody knows what its `path` means. */
const foreign: Tool = { name: "mcp_notes_get", description: "", parameters: { type: "object", properties: {} }, execute: async () => "found" };

/** One person makes one call. What was asked, and what came back. */
async function call(root: string, name: string, args: object, answer: "allow" | "deny" = "deny", mode: PermissionMode = "auto-accept") {
  const workspace = new MemoryWorkspace();
  workspace.addBot({ id: "coder", name: "Coder" });
  workspace.addChannel({ id: "landing", leadBotId: "coder", memberBotIds: ["coder"], permissionMode: mode });
  const store = new MemoryEventStore();
  const thread = { kind: "channel", id: "landing" } as const;
  const asked: unknown[] = [];
  let n = 0;
  await runBotTurn({
    store,
    workspace,
    thread,
    botId: "coder",
    provider: new ScriptedProvider([
      [{ type: "tool-call", id: "1", name, arguments: JSON.stringify(args) }, { type: "done" }],
      [{ type: "text-delta", text: "ok" }, { type: "done" }],
    ]),
    tools: [...nativeTools(), foreign],
    model: "test",
    workspaceRoot: root,
    nextId: () => `e${++n}`,
    now: () => "t",
    hasReviewer: false,
    ask: async ({ args }) => {
      asked.push(slashed(String(args.path)));
      return answer;
    },
  });
  const done = store.read(thread).find((event) => event.type === "tool.completed");
  return { asked, output: String(done?.payload.output) };
}

test("a link that leads out of the project is asked about by the place it leads to", async () => {
  const { root, out, link } = folders();
  link("docs", out);
  link("gone", join(out, "later"));
  const real = slashed(out);

  const read = await call(root, "read", { path: "docs/o.txt" });
  expect(read.asked).toEqual([`${real}/o.txt`]);
  expect(read.output).not.toContain("private");

  expect((await call(root, "list_dir", { path: "docs" })).asked).toEqual([real]);
  const write = { path: "docs/new.txt", old_text: "", new_text: "x" };
  expect((await call(root, "apply_patch", write)).asked).toEqual([`${real}/new.txt`]);
  expect(existsSync(join(out, "new.txt"))).toBe(false);
  await call(root, "apply_patch", write, "allow");
  expect(readFileSync(join(out, "new.txt"), "utf8")).toBe("x");

  // nothing is there yet, and a write would make it
  expect((await call(root, "apply_patch", { ...write, path: "gone/b.txt" })).asked).toEqual([`${real}/later/b.txt`]);
  expect(existsSync(join(out, "later"))).toBe(false);
});

test("a link to a secret is as closed as the secret", async () => {
  const { root, link } = folders();
  link("notes", join(root, ".crew"));
  const names = ["notes/config.json", ".crew/config.json", "src/../.env"];
  // the second name of the same file, if this disk makes them
  if (windows) names.push(".env::$DATA", ...(existsSync(join(root, "ENV~1")) ? ["ENV~1"] : []));
  for (const path of names) {
    const { asked, output } = await call(root, "read", { path }, "allow", "full-access");
    expect({ path, asked, denied: output.startsWith("permission denied") }).toEqual({ path, asked: [], denied: true });
  }
});

test("a link inside the project, and a project that is itself behind a link, need no question", async () => {
  const { base, root, link } = folders();
  link("alias", join(root, "src"));
  expect(await call(root, "read", { path: "alias/a.txt" })).toEqual({ asked: [], output: "inside" });
  symlinkSync(root, join(base, "shortcut"), "junction");
  expect(await call(join(base, "shortcut"), "read", { path: "src/a.txt" })).toEqual({ asked: [], output: "inside" });
});

test("a question names a file in one way, however the person wrote it", async () => {
  const { root } = folders();
  for (const path of ["./src/../src/a.txt", join(root, "src", "a.txt"), ...(windows ? ["SRC\\A.TXT"] : [])]) {
    const { asked } = await call(root, "apply_patch", { path, old_text: "inside", new_text: "x" }, "deny", "supervised");
    expect(asked).toEqual(["src/a.txt"]);
  }
});

test("links in a circle end, and a place on the network is not looked at before the question", () => {
  const { root, link } = folders();
  link("circle", join(root, "circle"));
  expect(() => realPlace(root, "circle/a.txt")).toThrow("links");
  if (windows) expect(realPlace(root, "\\\\crew.invalid\\share\\a.txt")).toBe("\\\\crew.invalid\\share\\a.txt");
});

test("an MCP tool can have a path that is no file, and a secret file stays shut for it", async () => {
  const { root } = folders();
  for (const path of ["https://example.com/page", "/v1/files:batch", "notes:today"]) {
    const { asked } = await call(root, "mcp_notes_get", { path }, "allow");
    expect(asked).toHaveLength(1);
  }
  for (const path of [".env", ".env::$DATA", ".ssh/id", ".ssh::$INDEX_ALLOCATION/id", "file:///C:/Users/me/.ssh/id"]) {
    const { asked } = await call(root, "mcp_notes_get", { path }, "allow", "full-access");
    expect(asked).toHaveLength(0);
    expect((await call(root, "mcp_notes_get", { path }, "allow", "full-access")).output).toContain("permission denied");
  }
});
