import { dirname } from "node:path";

export const HARNESS_KINDS = ["claude", "codex", "grok", "opencode"] as const;
export type HarnessKind = (typeof HARNESS_KINDS)[number];

export type CrewPermissionMode = "supervised" | "auto-accept" | "auto" | "full-access";

export const DEFAULT_HARNESS_MODEL: Record<HarnessKind, string> = {
  grok: "grok-4.6",
  claude: "sonnet",
  codex: "gpt-5.6-sol",
  opencode: "opencode/big-pickle",
};

export function shouldSpawnHarness(mode: CrewPermissionMode): boolean {
  return mode !== "supervised";
}

export function buildHarnessArgv(input: {
  kind: HarnessKind;
  binary: string;
  cwd: string;
  promptFile: string;
  model?: string;
  mode?: CrewPermissionMode;
  mcpConfigPath?: string;
  effort?: string;
}): string[] {
  if (input.kind === "grok") return grokArgv(input);
  if (input.kind === "claude") return claudeArgv(input);
  if (input.kind === "codex") return codexArgv(input);
  return opencodeArgv(input);
}

/** These values come from a file in the project. One that starts with a dash would be an option of the CLI. */
function valueOf(text: string | undefined, what: string): string | undefined {
  const value = text?.trim();
  if (value?.startsWith("-")) throw new Error(`"${value}" is not ${what}`);
  return value;
}

function pushModel(argv: string[], model?: string, flag = "-m") {
  const id = valueOf(model, "a model name");
  if (!id) return;
  if (id === "claude" || id === "codex" || id === "grok" || id === "opencode") return;
  argv.push(flag, id);
}

function grokDenies(): string[] {
  const out: string[] = [];
  for (const rule of [
    "Read(**/.env)",
    "Read(**/.ssh/**)",
    "Edit(**/.env)",
    "Write(**/.env)",
    "Edit(**/.ssh/**)",
    "Write(**/.ssh/**)",
  ]) {
    out.push("--deny", rule);
  }
  return out;
}

function grokArgv(input: {
  binary: string;
  cwd: string;
  promptFile: string;
  model?: string;
  mode?: CrewPermissionMode;
}): string[] {
  const mode = input.mode ?? "auto-accept";
  const argv = [
    input.binary,
    "--prompt-file",
    input.promptFile,
    "--cwd",
    input.cwd,
    "--output-format",
    "streaming-json",
    "--verbatim",
    "--no-alt-screen",
    "--no-auto-update",
    "--max-turns",
    "8",
    ...grokDenies(),
  ];
  if (mode === "full-access") argv.push("--always-approve");
  else if (mode === "auto") argv.push("--permission-mode", "auto");
  else argv.push("--permission-mode", "acceptEdits");
  pushModel(argv, input.model);
  return argv;
}

function claudeArgv(input: {
  binary: string;
  cwd: string;
  promptFile: string;
  model?: string;
  mode?: CrewPermissionMode;
  mcpConfigPath?: string;
}): string[] {
  const dir = dirname(input.promptFile);
  const mode = input.mode ?? "auto-accept";
  const perm =
    mode === "full-access" ? "bypassPermissions" : mode === "auto" ? "auto" : "acceptEdits";
  const argv = [
    input.binary,
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    ...(input.mcpConfigPath ? ["--mcp-config", input.mcpConfigPath] : []),
    "--permission-mode",
    perm,
    "--max-turns",
    "8",
    "--add-dir",
    dir,
    "--append-system-prompt",
    "Never read or write .env or ~/.ssh or credential files.",
  ];
  pushModel(argv, input.model, "--model");
  argv.push(
    `Read the Crew brief at ${input.promptFile}. Follow it. Do the desk work with your own tools. Then write a first-person English account. The Crew office posts only that account.`,
  );
  return argv;
}

function codexArgv(input: {
  binary: string;
  cwd: string;
  promptFile: string;
  model?: string;
}): string[] {
  const argv = [
    input.binary,
    "exec",
    "--json",
    "--sandbox",
    "workspace-write",
    "-C",
    input.cwd,
    "--ephemeral",
    // Codex refuses a folder without git. The person already chose this one for Crew.
    "--skip-git-repo-check",
  ];
  pushModel(argv, input.model);
  argv.push(
    `Read and follow the Crew brief at ${input.promptFile}. Never read or write .env or ~/.ssh. Then write a first-person English account.`,
  );
  return argv;
}

function opencodeArgv(input: {
  binary: string;
  cwd: string;
  promptFile: string;
  model?: string;
  effort?: string;
}): string[] {
  const argv = [
    input.binary,
    "run",
    "Follow the attached Crew brief. Never read or write .env or ~/.ssh. Do the desk work with your own tools. Then write a first-person English account. The Crew office posts only that account.",
    "--format",
    "json",
    "--auto",
    "--dir",
    input.cwd,
    "--file",
    input.promptFile,
  ];
  const effort = valueOf(input.effort, "an effort");
  if (effort) argv.push("--variant", effort);
  pushModel(argv, input.model);
  return argv;
}
