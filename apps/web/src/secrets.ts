/**
 * Keys stay with Crew (ADR-0080). The programs that it starts do not get them, what a tool prints is
 * searched for them before the model and the log see it, and the page gets only their ends.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { ChatEvent, Provider, Tool } from "@crew/core";
import { loadDiscordConfig } from "../../discord/src/config";
import { accountKeys } from "./accounts";
import { maskKey, projectConfigPath, readConfigFile, userConfigPath } from "./config";
import { HttpError } from "./http";
import { loadMcp, type McpFile, type McpServer } from "./mcp";
import { projectId, type Project } from "./project-trust";

const SECRET_NAME = /(KEY|TOKEN|SECRET|PASS(W(OR)?D|PHRASE)?|CREDENTIAL|AUTHORIZATION|COOKIE|WEBHOOK|PAT)S?($|[_-])/i;
/** `https://user:password@host` */
const WITH_PASSWORD = /:\/\/[^/\s@:]*:([^/\s@]+)@/;

const isSecret = (name: string, value: string) => SECRET_NAME.test(name) || WITH_PASSWORD.test(value);

/**
 * What Crew works with. The environment of this process is for the programs that it starts, so Crew's keys
 * leave it. Windows would look for a program in the project before it looks in your PATH: with the last line,
 * `git` is never a `git.exe` that came with the project (ADR-0083).
 */
export function ownEnv(cwd: string, from: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...from };
  const discord = loadDiscordConfig(cwd)?.tokenEnv ?? "";
  const names = ["OPENROUTER_API_KEY", "CREW_API_KEY", "DISCORD_BOT_TOKEN", ...(SECRET_NAME.test(discord) ? [discord] : [])];
  for (const name of names) delete process.env[name];
  process.env.NoDefaultCurrentDirectoryInExePath = "1";
  return env;
}

/** The lines of `.env` and `.env.local`. People may not open these files, but a program that they start can print one. */
function dotenv(cwd: string): [name: string, value: string][] {
  const files = readdirSync(cwd).filter((name) => /^\.env(\.(?!example|sample|template)|$)/i.test(name));
  const lines = files.flatMap((name) => {
    try {
      return readFileSync(join(cwd, name), "utf8").split(/\r?\n/);
    } catch {
      return []; // a folder, or a link to nowhere
    }
  });
  return lines.flatMap((line) => {
    const [, name, value] = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*)$/.exec(line) ?? [];
    return name && value ? [[name, value.replaceAll(/["']/g, " ")]] : [];
  });
}

/** Every secret that Crew knows of here. Short ones and plain words are left out: they can be part of anything. */
export function secretsAt({ cwd, home, env }: Project & { env: NodeJS.ProcessEnv }): string[] {
  const variables = [env, ...loadMcp(cwd).servers.flatMap((server) => [server.env, server.headers ?? {}])];
  const named = [...variables.flatMap((list) => Object.entries(list)), ...dotenv(cwd)];
  const values = [
    ...named.flatMap(([name, value]) => (value && isSecret(name, value) ? [value, WITH_PASSWORD.exec(value)?.[1] ?? ""] : [])),
    ...[userConfigPath(home), projectConfigPath(cwd)].map((path) => String(readConfigFile(path).apiKey ?? "")),
    ...accountKeys(home),
    ...Object.values(loadDiscordConfig(cwd)?.webhooks ?? {}),
  ];
  const words = values.flatMap((value) => value.split(/\s+/)); // `Bearer …`
  const secrets = words.filter(
    (word) => word.length >= 12 && /\d/.test(word) && /[a-z]/i.test(word) && !(isAbsolute(word) && existsSync(word)), // KEY_FILE=/home/…
  );
  return [...new Set(secrets)].sort((a, b) => b.length - a.length);
}

const HIDDEN = "[hidden by Crew]";

const hider = (secrets: string[]) => (text: string) => secrets.reduce((rest, secret) => rest.replaceAll(secret, HIDDEN), text);

/** The same tools, but none of these secrets in what they give back. */
export function hidingTools(tools: Tool[], secrets: string[]): Tool[] {
  const hide = hider(secrets);
  let hid = false;
  const clean = (text: string) => {
    const shown = hide(text);
    hid ||= shown !== text;
    return shown;
  };
  return tools.map((tool) => ({
    ...tool,
    async execute(args, ctx) {
      if (hid && JSON.stringify(args).includes(HIDDEN)) {
        throw new Error(`"${HIDDEN}" stands for a secret in that place. Leave its line as it is, and change only the others.`);
      }
      try {
        return clean(await tool.execute(args, ctx));
      } catch (err) {
        throw new Error(clean(err instanceof Error ? err.message : String(err)));
      }
    },
  }));
}

/** The same for a CLI. It reads files without Crew, so it can know more than Crew gave it. */
export function hidingProvider(provider: Provider, secrets: string[]): Provider {
  const hide = hider(secrets);
  const clean = (event: ChatEvent): ChatEvent => {
    if (event.type === "error") return { ...event, message: hide(event.message) };
    return "text" in event ? { ...event, text: hide(event.text) } : event;
  };
  return {
    runsOwnTools: provider.runsOwnTools,
    async *complete(req) {
      for await (const event of provider.complete(req)) yield clean(event);
    },
  };
}

type Variables = Record<string, string>;

function withVariables(file: McpFile, change: (server: McpServer, name: string, value: string) => string): McpFile {
  const changed = (server: McpServer, values: Variables): Variables =>
    Object.fromEntries(Object.entries(values).map(([name, value]) => [name, change(server, name, value)]));
  return {
    servers: file.servers.map((server) => ({
      ...server,
      env: changed(server, server.env),
      ...(server.headers && { headers: changed(server, server.headers) }),
    })),
  };
}

/** For the page: it shows that there is a secret, and not which. */
export function maskMcp(file: McpFile): McpFile {
  return withVariables(file, (_, name, value) => (value && isSecret(name, value) ? maskKey(value) : value));
}

/** From the page: a masked value means the saved one, also when the server has a new name. */
export function unmaskMcp(file: McpFile, saved: McpFile): McpFile {
  return withVariables(file, (server, name, value) => {
    if (!/^(\*{4}|.{4}….{4})$/.test(value)) return value;
    const meant = (servers: McpServer[]) =>
      new Set(servers.flatMap(({ env, headers }) => ({ ...env, ...headers })[name] ?? []).filter((secret) => maskKey(secret) === value));
    const own = meant(saved.servers.filter((other) => other.name === server.name));
    const found = own.size ? own : meant(saved.servers);
    if (found.size !== 1) throw new HttpError(400, `Type the value of ${name} again.`);
    return [...found][0]!;
  });
}

/** Sign-ins of the people's browser. In the project, a commit would publish them, and a clone could bring its own. */
export function browserProfile({ cwd, home }: Project): string {
  return join(home, ".crew", "browser", projectId(cwd).slice(0, 16));
}
