import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ChatEvent, ChatRequest, Provider } from "@crew/core";
import { accountEnv, withEnv, type HarnessAccount } from "./account";
import { buildHarnessArgv, type CrewPermissionMode, type HarnessKind } from "./argv";
import { isClaudeSuccessResult, parseHarnessLine } from "./parse";
import { flattenHarnessPrompt } from "./prompt";
import { spawnHarness, type HarnessRunner } from "./spawn";

export type HarnessCliOptions = {
  kind: HarnessKind;
  binary: string;
  cwd: string;
  signal?: AbortSignal;
  run?: HarnessRunner;
  writePrompt?: (text: string) => Promise<string>;
  unlinkPrompt?: (path: string) => Promise<void>;
  mode?: CrewPermissionMode;
  env?: NodeJS.ProcessEnv;
  /** With their secrets. They are in a file only while the CLI runs. */
  mcpServers?: Record<string, unknown>;
  /** Without one the CLI uses the login of the computer. */
  account?: HarnessAccount & { name: string };
};

export class HarnessCliProvider implements Provider {
  readonly runsOwnTools = true;
  private readonly kind: HarnessKind;
  private readonly binary: string;
  private readonly cwd: string;
  private readonly signal?: AbortSignal;
  private readonly run: HarnessRunner;
  private readonly writePrompt: (text: string) => Promise<string>;
  private readonly unlinkPrompt: (path: string) => Promise<void>;
  private readonly mode: CrewPermissionMode;
  private readonly env: NodeJS.ProcessEnv;
  private readonly mcpServers?: Record<string, unknown>;
  private readonly account?: HarnessAccount & { name: string };

  constructor(opts: HarnessCliOptions) {
    this.kind = opts.kind;
    this.binary = opts.binary;
    this.cwd = opts.cwd;
    this.signal = opts.signal;
    this.run = opts.run ?? spawnHarness;
    this.writePrompt = opts.writePrompt ?? writePromptFile;
    this.unlinkPrompt = opts.unlinkPrompt ?? unlinkPromptFile;
    this.mode = opts.mode ?? "auto-accept";
    this.env = opts.env ?? process.env;
    this.mcpServers = opts.mcpServers;
    this.account = opts.account;
  }

  async *complete(req: ChatRequest): AsyncIterable<ChatEvent> {
    const prompt = flattenHarnessPrompt(this.kind, req.messages);
    const promptFile = await this.writePrompt(prompt);
    let hadText = false;
    let hadError = false;
    try {
      const mcpConfigPath = this.mcpServers && join(dirname(promptFile), "mcp.json");
      if (mcpConfigPath) await writeFile(mcpConfigPath, JSON.stringify({ mcpServers: this.mcpServers }), { mode: 0o600 });
      const argv = buildHarnessArgv({
        kind: this.kind,
        binary: this.binary,
        cwd: this.cwd,
        promptFile,
        model: req.model,
        mode: this.mode,
        mcpConfigPath,
        effort: req.effort,
      });
      const env = withEnv(this.env, accountEnv(this.kind, this.account));
      const stream = this.run(argv, { cwd: this.cwd, env, signal: this.signal });
      for await (const line of stream) {
        const event = parseHarnessLine(this.kind, line);
        if (!event) continue;
        if (event.type === "text-delta" && this.kind === "claude" && hadText && isClaudeSuccessResult(line)) {
          continue;
        }
        if (event.type === "text-delta") hadText = true;
        if (event.type === "error") {
          if (hadError) continue; // the same failure, told again in other words
          hadError = true;
          yield this.errorOf(event.message);
        } else yield event;
      }
      const code = stream.exited ? await stream.exited : 0;
      if (!hadText && !hadError && code !== 0) {
        yield this.errorOf(await exitMessage(this.kind, code, stream.stderrText));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!hadError) yield this.errorOf(message);
    } finally {
      await this.unlinkPrompt(promptFile).catch(() => undefined);
    }
    yield { type: "done" };
  }

  /** With several accounts, a limit or a bad key means little without the name. */
  private errorOf(message: string): ChatEvent {
    const who = this.account ? `${label(this.kind)} account "${this.account.name}": ` : "";
    return { type: "error", message: `${who}${message}` };
  }
}

function label(kind: HarnessKind): string {
  if (kind === "grok") return "Grok";
  if (kind === "claude") return "Claude";
  if (kind === "codex") return "Codex";
  return "OpenCode";
}

async function exitMessage(
  kind: HarnessKind,
  code: number,
  stderrText?: Promise<string>,
): Promise<string> {
  let detail = "";
  if (stderrText) {
    try {
      const text = await stderrText;
      detail =
        text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .pop() ?? "";
      detail = detail.slice(0, 240);
    } catch {
      /* keep empty */
    }
  }
  return detail ? `${label(kind)} exited ${code}: ${detail}` : `${label(kind)} exited ${code}`;
}

async function writePromptFile(text: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "crew-harness-"));
  const path = join(dir, "prompt.txt");
  await writeFile(path, text, "utf8");
  return path;
}

async function unlinkPromptFile(path: string): Promise<void> {
  await rm(join(path, ".."), { recursive: true, force: true });
}

export type { HarnessKind } from "./argv";
export {
  OPENCODE_VENDORS,
  accountEnv,
  homeVar,
  signInArgv,
  withEnv,
  type HarnessAccount,
  type OpencodeVendor,
} from "./account";
export { spawnHarness, onHarnessAbort, type HarnessRunner } from "./spawn";
export {
  DEFAULT_HARNESS_MODEL,
  HARNESS_KINDS,
  buildHarnessArgv,
  shouldSpawnHarness,
  type CrewPermissionMode,
} from "./argv";
export { parseHarnessLine } from "./parse";
export { flattenHarnessPrompt } from "./prompt";
