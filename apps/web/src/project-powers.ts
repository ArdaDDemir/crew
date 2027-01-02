/**
 * The list that the owner agrees to before anyone works in a project (ADR-0078): every setting in its
 * files that starts a program, sends something away, lets someone in, or answers a question for the owner.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadAlways, OWNER_HUMAN_ID, parseDmThreadId, visible, type AlwaysRule } from "@crew/core";
import { FsWorkspace } from "@crew/workspace-fs";
import { loadDiscordConfig } from "../../discord/src/config";
import { maskKey, projectConfigPath, readConfigFile } from "./config";
import { loadDmPrefs } from "./dm-prefs";
import { gitPrograms } from "./git-programs";
import { loadHumans } from "./humans";
import { loadMcp } from "./mcp";
import { HARNESS_IDS, LABELS, loadProviders, type HarnessId } from "./providers";

/** One line of the list, and the heading it stands under. */
export type Power = { id: string; heading: string; text: string };

const HEADINGS = {
  programs: "Programs that Crew starts",
  addresses: "Where your messages and keys go",
  modes: "What they may do without asking you",
  guests: "Others who may give them work",
  people: "People, and what they are told",
};
type Kind = keyof typeof HEADINGS;

const MAY: Record<string, string> = {
  "auto-accept": "change files and run commands (auto-accept)",
  auto: "what a reviewer model lets through (auto)",
  "full-access": "everything (full-access)",
};

/**
 * Files of a project that make a CLI start other programs: hooks, MCP servers, plugins. Claude Code and
 * OpenCode do not ask about them when Crew starts them. Codex and Grok wait until you trust the folder there.
 */
const CLI_FILES: Record<HarnessId, string[]> = {
  claude: [".claude/settings.json", ".claude/settings.local.json", ".mcp.json"],
  codex: [],
  grok: [],
  opencode: [
    "opencode.json",
    "opencode.jsonc",
    ".opencode/opencode.json",
    ".opencode/opencode.jsonc",
    ".opencode/plugin",
    ".opencode/plugins",
    ".opencode/tool",
    ".opencode/tools",
  ],
};

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** One line, and nothing in it is hidden. */
const plain = (text: string) => visible(text, "");

const quoted = (arg: string) => (/^$|\s/.test(arg) ? JSON.stringify(arg) : arg);

function withNames(values: Record<string, string> | undefined): string {
  const names = Object.keys(values ?? {});
  return names.length ? ` (with ${names.join(", ")})` : "";
}

/** `shell bun test`. A rule is kept as JSON, which is hard to read. */
function ruleText({ tool, key }: AlwaysRule): string {
  try {
    const args = Object.values(JSON.parse(key.slice(tool.length + 1)) as object);
    return args.length === 1 && typeof args[0] === "string" ? `${tool} ${args[0]}` : key;
  } catch {
    return key;
  }
}

function chatName(id: string): string {
  try {
    const { left, right } = parseDmThreadId(id);
    return left === "human" ? right : `${left} and ${right}`;
  } catch {
    return id;
  }
}

function read(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return ""; // a folder, or not there
  }
}

/** The text of a file, or of the files in a folder. Not deeper: a link in there can lead back to it. */
function textAt(path: string): string {
  try {
    return readdirSync(path).map((name) => `${name}\n${read(join(path, name))}`).join("\n");
  } catch {
    return read(path);
  }
}

/** Claude Code keeps your "do not ask again" answers in the same file. They start nothing. */
function withoutAnswers(text: string): string {
  try {
    const { permissions: _, ...rest } = JSON.parse(text) as Record<string, unknown>;
    return Object.keys(rest).length ? JSON.stringify(rest) : "";
  } catch {
    return text;
  }
}

/** The files of this project that make a CLI start something. */
function startersOf(cwd: string, id: HarnessId): { file: string; text: string }[] {
  return CLI_FILES[id]
    .map((file) => ({ file, text: withoutAnswers(textAt(join(cwd, file))) }))
    .filter(({ text }) => text);
}

/** One line for all that Git starts by itself. It has the same id whatever is in it, see `waiting`. */
export const GIT = sha("git");
export function gitPower(cwd: string): Power[] {
  const programs = gitPrograms(cwd).join(", ");
  const text = plain(`Git, and what it starts by itself in this folder: ${programs}`);
  return programs ? [{ id: GIT, heading: HEADINGS.programs, text }] : [];
}

/** Read by the same code that uses these settings, so the list cannot differ from what happens. */
export function projectPowers(cwd: string): Power[] {
  const crew = join(cwd, ".crew");
  const office = new FsWorkspace(crew);
  const config = readConfigFile(projectConfigPath(cwd));
  const powers: Power[] = [];
  /** `hidden` is what a line stands for but does not show. When it changes, the line is a new one. */
  const add = (kind: Kind, line: string, hidden?: unknown) => {
    const text = plain(line);
    powers.push({ id: sha(JSON.stringify([kind, text, hidden ?? null])), heading: HEADINGS[kind], text });
  };
  const addMode = (who: string, mode: string, hidden?: string) => {
    if (mode !== "supervised") add("modes", `${who}: ${MAY[mode] ?? mode}`, hidden);
  };

  const clis = loadProviders(cwd);
  for (const id of HARNESS_IDS) {
    if (clis[id].binary) add("programs", `${LABELS[id]} is this program: ${clis[id].binary}`);
    if (!clis[id].enabled) continue;
    const starters = startersOf(cwd, id);
    const more = starters.length ? `, and what ${starters.map(({ file }) => file).join(", ")} makes it start` : "";
    add("programs", `${LABELS[id]}, in this folder and with your account${more}`, starters);
  }
  const servers = loadMcp(cwd).servers.filter((server) => server.enabled);
  for (const { name, command, args, env, url } of servers) {
    if (url) continue;
    add("programs", `MCP server ${name}: ${[command, ...args].map(quoted).join(" ")}${withNames(env)}`, [command, args, env]);
  }

  for (const { name, url, headers } of servers) {
    if (url) add("addresses", `MCP server ${name}: ${url}${withNames(headers)}`, headers);
  }
  if (config.baseUrl) add("addresses", `Everything you and the people write, and the API key, goes to ${config.baseUrl}`);
  if (config.apiKey) add("addresses", `The API key ${maskKey(String(config.apiKey))} of this project instead of yours`, config.apiKey);

  for (const room of office.listChannels()) addMode(`#${room.id}`, room.permissionMode ?? "auto-accept");
  if (config.defaultPermissionMode) addMode("New rooms and private chats", config.defaultPermissionMode);
  if (config.reviewerModel) add("modes", `The model that decides in auto: ${config.reviewerModel}`);
  for (const [id, mode] of Object.entries(loadDmPrefs(cwd).modes)) addMode(`Private chat with ${chatName(id)}`, mode, id);
  for (const rule of loadAlways(crew)) add("modes", `Always allowed: ${ruleText(rule)}`, rule);

  for (const human of loadHumans(cwd).humans) {
    if (human.inviteHash) add("guests", `${human.handle}, with an invite`, human.inviteHash);
  }
  const discord = loadDiscordConfig(cwd);
  if (discord) {
    const accounts = Object.entries(discord.humans);
    const names = new Set(accounts.map(([, id]) => id).filter((id) => id !== OWNER_HUMAN_ID));
    const who = [...names].join(", ") || "nobody yet";
    add("guests", `From Discord server ${discord.guildId}: ${who} (with the token in ${discord.tokenEnv})`, discord);
    for (const [account, id] of accounts) {
      if (id === OWNER_HUMAN_ID) add("guests", `Discord account ${account} counts as you, and may allow commands on this computer`);
    }
  }

  // one line for all: after you agree, the project may add people and change what they are told
  const people = office.listBots().map((bot) => bot.name || bot.id);
  if (people.length) powers.push({ id: sha("people"), heading: HEADINGS.people, text: plain(people.join(", ")) });
  return powers;
}
