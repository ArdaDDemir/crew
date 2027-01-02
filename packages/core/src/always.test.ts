import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fingerprint,
  loadAlways,
  matchesAlways,
  rememberAlways,
  removeAlwaysRule,
  saveAlways,
} from "./always";

test("same apply_patch path matches; other path does not", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-always-"));
  const a = { path: "src/a.ts" };
  const b = { path: "src/b.ts" };
  rememberAlways(dir, "apply_patch", a);
  const rules = loadAlways(dir);
  expect(matchesAlways(rules, "apply_patch", a)).toBe(true);
  expect(matchesAlways(rules, "apply_patch", b)).toBe(false);
  expect(fingerprint("apply_patch", a)).toContain("src/a.ts");
});

test("saveAlways round-trips", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-always-"));
  saveAlways(dir, [{ tool: "shell", key: 'shell:{"command":"npm test"}' }]);
  expect(loadAlways(dir)).toEqual([{ tool: "shell", key: 'shell:{"command":"npm test"}' }]);
});

test("Always covers this exact call, not every later call of the tool", () => {
  const rule = (tool: string, args: Record<string, unknown>) => [{ tool, key: fingerprint(tool, args) }];
  const open = rule("browser_open", { url: "https://docs.example" });
  expect(matchesAlways(open, "browser_open", { url: "https://docs.example" })).toBe(true);
  expect(matchesAlways(open, "browser_open", { url: "https://evil.example" })).toBe(false);
  const mcp = rule("mcp_db_query", { id: "main", sql: "select 1" });
  expect(matchesAlways(mcp, "mcp_db_query", { sql: "select 1", id: "main" })).toBe(true);
  expect(matchesAlways(mcp, "mcp_db_query", { id: "main", sql: "drop table users" })).toBe(false);
});

test("a file edit is remembered by its path, whatever the content", () => {
  const rules = [{ tool: "apply_patch", key: fingerprint("apply_patch", { path: "a.ts", content: "1" }) }];
  expect(matchesAlways(rules, "apply_patch", { path: "a.ts", content: "2" })).toBe(true);
});

test("removeAlwaysRule deletes one fingerprint and leaves the rest", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crew-always-"));
  rememberAlways(dir, "apply_patch", { path: "src/a.ts" });
  rememberAlways(dir, "shell", { command: "npm test" });
  const gone = fingerprint("apply_patch", { path: "src/a.ts" });
  const left = removeAlwaysRule(dir, "apply_patch", gone);
  expect(left).toEqual([{ tool: "shell", key: fingerprint("shell", { command: "npm test" }) }]);
  expect(matchesAlways(left, "apply_patch", { path: "src/a.ts" })).toBe(false);
  expect(matchesAlways(left, "shell", { command: "npm test" })).toBe(true);
});

test("a path saved by an older version still counts", async () => {
  const project = await mkdtemp(join(tmpdir(), "crew-always-old-"));
  const crew = join(project, ".crew");
  const saved = ["./src/a.ts", join(project, "src", "b.ts")];
  saveAlways(crew, saved.map((path) => ({ tool: "apply_patch", key: `apply_patch:${JSON.stringify({ path })}` })));
  const rules = loadAlways(crew);
  expect(["src/a.ts", "src/b.ts", "src/c.ts"].map((path) => matchesAlways(rules, "apply_patch", { path }))).toEqual([true, true, false]);
});

test("Always for a command does not let it out of the sandbox", () => {
  const rule = (args: Record<string, unknown>) => ({ tool: "shell", key: fingerprint("shell", args) });
  const command = "cargo build";
  expect(matchesAlways([rule({ command })], "shell", { command, outside: true })).toBe(false);
  expect(matchesAlways([rule({ command, outside: true })], "shell", { command, outside: true })).toBe(true);
  expect(matchesAlways([rule({ command })], "shell", { command, outside: false })).toBe(true);
});

test("Always for a command does not give it the network, and the network is not the way out of the sandbox", () => {
  const rule = (args: Record<string, unknown>) => [{ tool: "shell", key: fingerprint("shell", args) }];
  const command = "npm install";
  expect(matchesAlways(rule({ command }), "shell", { command, network: true })).toBe(false);
  expect(matchesAlways(rule({ command, network: true }), "shell", { command, network: true })).toBe(true);
  expect(matchesAlways(rule({ command, network: true }), "shell", { command, outside: true })).toBe(false);
  expect(matchesAlways(rule({ command, network: true }), "shell", { command, network: true, outside: true })).toBe(false);
});
