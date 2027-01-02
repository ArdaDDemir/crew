/** What a sandbox has to do on every system (ADR-0086, ADR-0087). */
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import type { ShellResult } from "./shell";

export type SandboxResult = ShellResult & {
  /** The command looked for a connection, and got none. */
  wantedNetwork?: boolean;
};

export type Sandbox = {
  run(command: string, opts: { cwd: string; timeoutMs: number; network?: boolean }): Promise<SandboxResult>;
  /** Why this command should not even start in here. */
  refuses?(command: string, root: string): string | undefined;
  /** What the model should know about this one. */
  note: string;
};

/** They start a program later, outside the sandbox, or say what the people may do. */
const KEPT = [
  ".crew",
  ".git/config",
  ".git/hooks",
  ".github/workflows",
  ".husky",
  ".vscode",
  ".idea",
  ".claude",
  ".cursor",
  ".opencode",
  ".codex",
  ".grok",
  ".mcp.json",
  "opencode.json",
  "opencode.jsonc",
];

/** Of those, the ones that this project has. In a worktree, `.git` is a file that leads to the hooks. */
export function keptIn(root: string): string[] {
  const git = statSync(join(root, ".git"), { throwIfNoEntry: false })?.isFile() ? [".git"] : [];
  return [...KEPT.filter((name) => !git.length || !name.startsWith(".git/")), ...git].filter((name) => existsSync(join(root, name)));
}

/** Keys, and everyone's private messages. */
export function closedIn(root: string): string[] {
  return ["config.json", "mcp.json", "discord.json", "humans.json", "logs"]
    .map((name) => join(".crew", name))
    .filter((name) => existsSync(join(root, name)));
}

const isInside = (folder: string, path: string) => {
  const way = relative(folder, path);
  return !way.startsWith("..") && !isAbsolute(way);
};

export function checkRoot(root: string, home: string): void {
  if (!isInside(root, home)) return;
  throw new Error(
    "sandbox: this project has your home folder in it, so a command could write anywhere. Work in a smaller folder, or use outside: true, which asks the owner",
  );
}

export function idOf(root: string): string {
  const name = process.platform === "win32" ? root.toLowerCase() : root;
  return createHash("sha256").update(name).digest("hex").slice(0, 16);
}

/** Downloads go to the command's own folder. What it leaves there is not used by your own programs. */
export function cachesIn(temp: string): Record<string, string> {
  return {
    npm_config_cache: join(temp, "npm"),
    BUN_INSTALL_CACHE_DIR: join(temp, "bun"),
    PIP_CACHE_DIR: join(temp, "pip"),
    YARN_CACHE_FOLDER: join(temp, "yarn"),
  };
}
