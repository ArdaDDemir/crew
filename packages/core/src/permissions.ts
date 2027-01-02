import { relative, resolve, sep } from "node:path";
import type { PermissionMode } from "./workspace";

export type PermissionVerdict = "allow" | "ask" | "deny";

export type ToolKind = "read" | "apply_patch" | "shell" | "list_dir" | "mcp" | "browser";

export function toolKind(name: string): ToolKind {
  if (name === "apply_patch" || name === "read" || name === "shell" || name === "list_dir") {
    return name;
  }
  if (name.startsWith("mcp_")) return "mcp";
  if (name.startsWith("browser_")) return "browser";
  return "shell";
}

export function hardDenyUrl(url: string): boolean {
  const raw = String(url ?? "").trim();
  if (!raw) return false;
  // only the web: `view-source:file:` and others read files of this computer
  return !/^https?:/i.test(raw) || !URL.canParse(raw) || /\.env(?:\.|$|\/)/i.test(raw);
}

export function hardDenyCommand(command: string): boolean {
  const c = String(command ?? "");
  if (/\.env\b/i.test(c)) return true;
  if (/\.ssh\b/i.test(c)) return true;
  if (/\brm\s+-rf\s+\//i.test(c)) return true;
  if (/\birm\b/i.test(c)) return true;
  if (/\bcurl\b[\s\S]*\|\s*iex\b/i.test(c)) return true;
  return false;
}

/** Files that hold a key or a password. */
const SECRET_FILE = /^(\.env(\..*)?|id_(rsa|dsa|ecdsa|ed25519).*|\.git-credentials|[._]netrc|\.pgpass|.*\.(pfx|p12|ppk|kdbx))$/;
const SECRET_FOLDER = /\/\.(ssh|aws|azure|gnupg|kube)(\/|$)/;
/** Settings, keys, and everyone's private messages. The words that people read are Markdown. */
const CREW_FILE = /\/\.crew\/(?!.*\.md$)/;

/** What no mode opens. `absPath` is where the file really is: links and short names are followed before this. */
export function isDeniedPath(absPath: string): boolean {
  const path = absPath.replaceAll("\\", "/").toLowerCase();
  // on Windows, `.env::$DATA` is `.env`
  if (/^([a-z]:|\/\/)/.test(path) && path.slice(2).includes(":")) return true;
  return SECRET_FILE.test(path.split("/").pop()!) || SECRET_FOLDER.test(path) || CREW_FILE.test(path);
}

/** Files that start a program later, for example with the next commit, and words that other people follow. */
const RUNS_LATER =
  /^(\.git|\.github\/workflows|\.husky|\.vscode|\.idea|\.claude|\.cursor|\.opencode|\.codex|\.grok|\.crew)\/|^(\.mcp\.json|opencode\.jsonc?)$/;

/** Only a hint for the owner. A program can reach these files by any other name, so no mode relies on it. */
const ABOUT_CREW = /\.crew\b|\bcrew\b.*\btrust\b/i;

export function isInsideWorkspace(workspaceRoot: string, absPath: string): boolean {
  const root = resolve(workspaceRoot);
  const target = resolve(absPath);
  const prefix = root.endsWith(sep) ? root : root + sep;
  return target === root || target.startsWith(prefix);
}

/** How a question and a rule name a file: from the project on, and in full outside of it. */
export function shortPath(workspaceRoot: string, absPath: string): string {
  if (!isInsideWorkspace(workspaceRoot, absPath)) return absPath;
  return relative(workspaceRoot, absPath).replaceAll("\\", "/") || ".";
}

export function decidePermission(input: {
  mode: PermissionMode;
  tool: ToolKind;
  absPath?: string;
  command?: string;
  url?: string;
  /** The command wants to leave the sandbox (ADR-0086). */
  outside?: boolean;
  /** The command wants to use the network (ADR-0087). */
  network?: boolean;
  workspaceRoot: string;
}): PermissionVerdict {
  const { mode, tool, absPath, command = "", url = "", workspaceRoot } = input;
  if (absPath && isDeniedPath(absPath)) return "deny";
  if (tool === "shell" && hardDenyCommand(command)) return "deny";
  if (tool === "browser" && hardDenyUrl(url)) return "deny";
  if (absPath && !isInsideWorkspace(workspaceRoot, absPath)) return "ask";

  if (mode === "full-access") return "allow";
  if (tool === "read" || tool === "list_dir") return "allow";
  if (mode !== "auto-accept") return "ask"; // in `auto` the reviewer answers
  if (tool === "apply_patch") {
    return absPath && RUNS_LATER.test(shortPath(workspaceRoot, absPath).toLowerCase()) ? "ask" : "allow";
  }
  return tool === "shell" && !input.outside && !input.network && !ABOUT_CREW.test(command) ? "allow" : "ask";
}

const LEAST_FIRST: PermissionMode[] = ["supervised", "auto", "auto-accept", "full-access"];

export function isPermissionMode(value: unknown): value is PermissionMode {
  return LEAST_FIRST.includes(value as PermissionMode);
}

export function stricterMode(a: PermissionMode, b: PermissionMode): PermissionMode {
  return LEAST_FIRST.indexOf(a) < LEAST_FIRST.indexOf(b) ? a : b;
}

export function effectiveMode(
  mode: PermissionMode,
  hasReviewer: boolean,
): { mode: PermissionMode; warned: boolean } {
  if (mode === "auto" && !hasReviewer) {
    return { mode: "supervised", warned: true };
  }
  return { mode, warned: false };
}

export function parseReviewerVerdict(text: string): "allow" | "deny" | "ask" {
  const first = String(text ?? "")
    .trim()
    .split(/\s+/)[0]
    ?.toUpperCase() ?? "";
  if (first === "ALLOW") return "allow";
  if (first === "DENY") return "deny";
  return "ask";
}
