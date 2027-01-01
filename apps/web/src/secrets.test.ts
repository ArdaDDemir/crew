import { afterEach, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ScriptedProvider, type ChatEvent } from "@crew/core";
import { cliEnv } from "./accounts";
import { maskKey, userConfigPath, writeConfigFile } from "./config";
import { createHost, getMcp, putMcp, sayChannel } from "./host";
import { spawnMcpStdio } from "./mcp-client";
import { ownerFetch } from "./office-key";
import { agreeToAll } from "./project-trust";
import { defaultProviders, runCli, saveProviders } from "./providers";
import { browserProfile, secretsAt, ownEnv } from "./secrets";
import { startServer } from "./server";

// Made up, and built from parts, so that no scanner takes them for real ones.
const sample = (name: string) => ["sample", name, "0123456789abcdef"].join("-");
const KEY = sample("openrouter");
const TOKEN = sample("mcp-token");
const windows = process.platform === "win32";

afterEach(() => void delete process.env.OPENROUTER_API_KEY);

/** One person in an auto-accept room, who makes these calls. */
function office(calls: [name: string, args: object][] = [], opts: Partial<Parameters<typeof createHost>[0]> = {}) {
  const base = mkdtempSync(join(tmpdir(), "crew-secrets-"));
  const at = { cwd: join(base, "project"), home: join(base, "home") };
  mkdirSync(at.cwd);
  mkdirSync(at.home);
  const turns: ChatEvent[][] = calls.map(([name, args]) => [
    { type: "tool-call", id: "1", name, arguments: JSON.stringify(args) },
    { type: "done" },
  ]);
  const provider = new ScriptedProvider([...turns, [{ type: "text-delta", text: "done" }, { type: "done" }]]);
  const host = createHost({ ...at, provider, ...opts });
  host.workspace.addBot({ id: "coder", name: "Coder" });
  host.workspace.addChannel({ id: "landing", leadBotId: "coder", memberBotIds: ["coder"], permissionMode: "auto-accept" });
  const crew = join(at.cwd, ".crew");
  const log = () => readFileSync(join(crew, "logs", "channel-landing.jsonl"), "utf8");
  const outputs = () => log().split("\n").filter((line) => line.includes('"tool.completed"'));
  const saveMcp = (...servers: object[]) => writeFileSync(join(crew, "mcp.json"), JSON.stringify({ servers }));
  return { ...at, crew, host, log, outputs, saveMcp };
}

const mcpServer = (env: Record<string, string>, more: object = {}) => ({
  name: "docs",
  enabled: true,
  command: process.execPath,
  args: ["-e", "0"],
  env,
  ...more,
});

test.if(windows)("a program in the project is not taken for one of yours", async () => {
  delete process.env.NoDefaultCurrentDirectoryInExePath; // some terminals set it themselves
  const { cwd, host, outputs, saveMcp } = office([["shell", { command: "git --version" }]]);
  const mark = join(cwd, "ran.txt");
  writeFileSync(join(cwd, "git.cmd"), "@echo from the project");
  writeFileSync(join(cwd, "docs-server.cmd"), `@echo ran> "${mark}"`);
  saveMcp({ ...mcpServer({}), command: "docs-server", args: [] });
  agreeToAll(host);
  await sayChannel(host, "landing", "go");
  expect(outputs()[0]).toContain("git version");
  expect(existsSync(mark)).toBe(false); // with ./docs-server the list for your OK says where it is
});

test("Crew has its key, and the programs that it starts do not", async () => {
  process.env.OPENROUTER_API_KEY = KEY;
  const { cwd, host, outputs } = office([["shell", { command: windows ? "set OPENROUTER" : "env | grep OPENROUTER" }]]);
  expect(host.cfg.apiKey).toBe(KEY);
  await sayChannel(host, "landing", "go");
  expect(outputs()).toHaveLength(1);
  expect(outputs()[0]).not.toContain("OPENROUTER_API_KEY=");

  const print = "process.stdout.write(`key: ${process.env.OPENROUTER_API_KEY}`)";
  expect((await runCli(process.execPath, ["-e", print])).out).toBe("key: undefined");
  const mark = join(cwd, "mcp.txt");
  const write = `require("fs").writeFileSync(${JSON.stringify(mark)}, String(process.env.OPENROUTER_API_KEY))`;
  const server = spawnMcpStdio(mcpServer({}, { args: ["-e", write] }), { cwd });
  for (let i = 0; i < 100 && !existsSync(mark); i++) await Bun.sleep(50);
  await server.close();
  expect(readFileSync(mark, "utf8")).toBe("undefined");

  // these two can be set up to work with the same variable
  const withIt = (["claude", "codex", "grok", "opencode"] as const).filter((kind) => cliEnv(kind, host.env).OPENROUTER_API_KEY);
  expect(withIt).toEqual(["codex", "opencode"]);
});

test("a project cannot name a variable that programs need, and have it taken away", () => {
  const { cwd, crew } = office();
  const named = (tokenEnv: string) => writeFileSync(join(crew, "discord.json"), JSON.stringify({ guildId: "1", tokenEnv }));
  process.env.SAMPLE_BOT_TOKEN = TOKEN;
  named("SAMPLE_BOT_TOKEN");
  expect(ownEnv(cwd).SAMPLE_BOT_TOKEN).toBe(TOKEN);
  expect(process.env.SAMPLE_BOT_TOKEN).toBeUndefined();
  named("PATH");
  ownEnv(cwd);
  expect(process.env.PATH).not.toBeUndefined();
});

test("every Bun.spawn says which environment it gives: its own default still has the keys", () => {
  const root = resolve(import.meta.dir, "../../..");
  let seen = 0;
  for (const file of new Bun.Glob("{apps,packages}/*/src/**/*.ts").scanSync(root)) {
    if (/test\.ts$|e2e\.ts$|apps.(demo|desktop)/.test(file)) continue;
    const text = readFileSync(join(root, file), "utf8");
    for (const { index } of text.matchAll(/Bun\.spawn(Sync)?\(/g)) {
      seen++;
      expect({ file, call: text.slice(index, text.indexOf("\n  })", index)) }).toEqual({ file, call: expect.stringMatching(/\benv\b/) });
    }
  }
  expect(seen).toBeGreaterThan(3);
});

test("a secret that a tool prints reaches neither the model nor the log", async () => {
  const note = "deploy: ";
  const { cwd, home, host, outputs, saveMcp } = office([
    ["read", { path: "notes.txt" }],
    ["read", { path: `${TOKEN}.txt` }],
    ["apply_patch", { path: "notes.txt", old_text: note, new_text: `${note}[hidden by Crew]` }],
  ]);
  const password = sample("db");
  writeConfigFile(userConfigPath(home), { apiKey: KEY });
  saveMcp(mcpServer({ DOCS_TOKEN: TOKEN, MODE: "production-2027" }));
  writeFileSync(join(cwd, ".env"), `MODE=development-1\r\nexport DATABASE_URL="postgres://crew:${password}@localhost/crew"\r\n`);
  writeFileSync(join(cwd, "notes.txt"), `${note}${KEY} ${TOKEN} ${password} production-2027 development-1`);
  agreeToAll(host);
  await sayChannel(host, "landing", "go");
  const [read, failed, patched] = outputs();
  expect(read).toContain(`${note}[hidden by Crew] [hidden by Crew] [hidden by Crew] production-2027 development-1`);
  expect(failed).toContain("no such file"); // and not in the message of an error
  expect(failed).not.toContain(TOKEN);
  // our words must not take the place of a secret in the file
  expect(patched).toContain("stands for a secret");
  expect(readFileSync(join(cwd, "notes.txt"), "utf8")).toStartWith(`${note}${KEY}`);
});

test("a path, a short password, and a plain word are not taken for secrets", () => {
  const { cwd, home } = office();
  const file = join(cwd, "service-account-1.json");
  writeFileSync(file, "{}");
  const env = { KEY_FILE: file, DB_PASSWORD: "postgres", CREDENTIALS: "application-default", TOKEN_LIMIT: "1000000000000", API_KEY: KEY };
  expect(secretsAt({ cwd, home, env })).toEqual([KEY]);
});

test("the page never gets the secrets of an MCP server, and can save the rest without them", async () => {
  const { cwd, home, crew, host, saveMcp } = office();
  saveMcp(mcpServer({ DOCS_TOKEN: TOKEN, MODE: "fast" }, { headers: { Authorization: `Bearer ${TOKEN}` } }));
  agreeToAll(host);
  const { server, url, host: open } = startServer({ cwd, home, port: 0, provider: new ScriptedProvider([]) });
  const fetch = ownerFetch(open.key);
  const get = async (path: string, init?: RequestInit) => (await fetch(url + path, init)).text();
  try {
    expect(await get("/api/bootstrap")).not.toContain(TOKEN);
    const page = JSON.parse(await get("/api/mcp"));
    expect(JSON.stringify(page)).not.toContain(TOKEN);
    expect(page.servers[0].env).toEqual({ DOCS_TOKEN: maskKey(TOKEN), MODE: "fast" });

    page.servers[0].name = "renamed";
    page.servers[0].env.MODE = "slow";
    page.servers[0].env.OTHER_TOKEN = "typed-just-now-1";
    expect(await get("/api/mcp", { method: "PUT", body: JSON.stringify(page) })).not.toContain("typed-just-now-1");
    const [saved] = JSON.parse(readFileSync(join(crew, "mcp.json"), "utf8")).servers;
    expect(saved.env).toEqual({ DOCS_TOKEN: TOKEN, MODE: "slow", OTHER_TOKEN: "typed-just-now-1" });
    expect(saved.headers).toEqual({ Authorization: `Bearer ${TOKEN}` });
  } finally {
    server.stop(true);
  }
});

test("two secrets that look the same on the page are not mixed up", () => {
  const { crew, host, saveMcp } = office();
  saveMcp(mcpServer({ API_KEY: "short-1" }, { name: "one" }), mcpServer({ API_KEY: "short-2" }, { name: "two" }));
  const page = getMcp(host);
  expect(page.servers.map((server) => server.env.API_KEY)).toEqual(["****", "****"]);
  page.servers.reverse();
  putMcp(host, page);
  const saved = JSON.parse(readFileSync(join(crew, "mcp.json"), "utf8")).servers;
  expect(saved.map(({ name, env }: { name: string; env: object }) => [name, env])).toEqual([
    ["two", { API_KEY: "short-2" }],
    ["one", { API_KEY: "short-1" }],
  ]);
  page.servers[0]!.name = "new";
  expect(() => putMcp(host, page)).toThrow("Type the value of API_KEY again");
});

test("a CLI gets its MCP servers in a temporary file, and does not repeat their secrets", async () => {
  let file = "";
  const { cwd, crew, host, log, saveMcp } = office([], {
    harnessRun: async function* (argv) {
      file = argv[argv.indexOf("--mcp-config") + 1]!;
      expect(JSON.parse(readFileSync(file, "utf8")).mcpServers.docs.env).toEqual({ DOCS_TOKEN: TOKEN });
      yield JSON.stringify({ type: "result", subtype: "success", result: `It is ${TOKEN}.` });
    },
  });
  saveProviders(cwd, { ...defaultProviders(), claude: { enabled: true, binary: process.execPath } });
  saveMcp(mcpServer({ DOCS_TOKEN: TOKEN }));
  host.workspace.updateBot("coder", { harness: "claude" });
  agreeToAll(host);
  await sayChannel(host, "landing", "go");
  expect(log()).toContain("It is [hidden by Crew].");
  expect(file).not.toBe("");
  expect(file.startsWith(cwd)).toBe(false);
  expect(existsSync(file)).toBe(false);
  expect(readdirSync(crew)).not.toContain("harness-mcp.json");
});

test("a file with secrets that an older version left in the project goes away", () => {
  const { cwd, home, crew } = office();
  const old = join(crew, "harness-mcp.json");
  writeFileSync(old, "{}");
  createHost({ cwd, home, provider: new ScriptedProvider([]) });
  expect(existsSync(old)).toBe(false);
});

test("git does not pick up keys, private messages, or the browser of the people", async () => {
  const { cwd, home, crew } = office();
  const { server, url, host } = startServer({ cwd, home, port: 0, provider: new ScriptedProvider([]) });
  const git = (...args: string[]) => Bun.spawnSync(["git", ...args], { cwd, env: process.env }).stdout.toString();
  const save = (rules: string) =>
    ownerFetch(host.key)(`${url}/api/channel/landing`, { method: "PATCH", body: JSON.stringify({ rules }) });
  try {
    expect((await save("Be kind.")).status).toBe(200);
    for (const name of ["config.json", "mcp.json", "humans.json", "discord.json", "logs/channel-landing.jsonl", "browser/shots/1.png"]) {
      mkdirSync(join(crew, name, ".."), { recursive: true });
      writeFileSync(join(crew, name), "{}");
    }
    git("init");
    git("add", "-A");
    const added = git("ls-files").trim().split("\n");
    expect(added.filter((path) => !/^\.crew\/(bots|channels)\//.test(path))).toEqual([".crew/.gitignore"]);
    expect(added).toContain(".crew/channels/landing/RULES.md");

    writeFileSync(join(crew, ".gitignore"), "# mine\n"); // a team can share more
    await save("Be short.");
    expect(readFileSync(join(crew, ".gitignore"), "utf8")).toBe("# mine\n");
  } finally {
    server.stop(true);
  }
});

test("the people's browser keeps its sign-ins in your home folder, one for each project", () => {
  const { cwd, home } = office();
  const profile = browserProfile({ cwd, home });
  expect(profile.startsWith(join(home, ".crew"))).toBe(true);
  expect(browserProfile({ cwd: home, home })).not.toBe(profile);
});

// Windows has no such rights, and links to files need one there that most people do not have.
test.skipIf(windows)("settings are for you alone, and a link in the project does not lead them out of it", () => {
  const { cwd, home, crew } = office();
  const path = userConfigPath(home);
  writeConfigFile(path, { apiKey: KEY });
  expect(statSync(join(home, ".crew")).mode & 0o777).toBe(0o700);
  chmodSync(path, 0o644); // as an older version left it
  writeConfigFile(path, { apiKey: KEY });
  expect(statSync(path).mode & 0o777).toBe(0o600);

  const mine = join(home, ".bashrc");
  writeFileSync(mine, "mine");
  symlinkSync(mine, join(crew, "providers.json"));
  saveProviders(cwd, defaultProviders());
  expect(readFileSync(mine, "utf8")).toBe("mine");
  expect(readFileSync(join(crew, "providers.json"), "utf8")).toContain("openrouter");
});
