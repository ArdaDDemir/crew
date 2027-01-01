import type { Usage } from "./provider";

/** What a turn did, from the tool calls the engine ran. Never from the bot's text (ADR-0065). */

export type ToolRun = { name: string; args: Record<string, unknown>; output: string };

export type ReceiptFile = { path: string; created: boolean; deleted?: boolean; added: number; removed: number };
export type ReceiptCommand = { command: string; ok: boolean; tail: string };

export type TurnReceipt = {
  files: ReceiptFile[];
  /** Paths whose patch was refused or did not apply. */
  failed: string[];
  commands: ReceiptCommand[];
  /** Tokens and cost of the turn's model calls, as the provider reported them (ADR-0070). */
  usage?: Usage;
  /** The human also wrote to this bot in private, and the room cannot see that (ADR-0075). */
  privateMessage?: true;
  /** Set if the files come from comparing the disk, because a CLI ran its own tools (ADR-0074). */
  disk?: {
    /** False if the folder could not be compared. Then an empty list means nothing. */
    checked: boolean;
    /** People who could write at the same time. Some of the changes may be theirs. */
    alongside: string[];
    undo: boolean;
    /** Files that changed but are not listed. */
    more?: number;
  };
};

/** A cost that is known for only some calls would read as the total, so then there is none. */
export function sumUsage(calls: Usage[]): Usage | undefined {
  if (!calls.length) return undefined;
  const total = (pick: (call: Usage) => number) => calls.reduce((sum, call) => sum + pick(call), 0);
  return {
    input: total((c) => c.input),
    output: total((c) => c.output),
    ...(calls.every((c) => c.cost !== undefined) ? { cost: total((c) => c.cost!) } : {}),
  };
}

const TAIL_LINES = 4;
const TAIL_CHARS = 600;

function refused(output: string): boolean {
  return /^(permission denied for|unknown tool:)/.test(output);
}

export function errored(output: string): boolean {
  return refused(output) || output.startsWith("tool error (");
}

function linesOf(text: string): string[] {
  if (text === "") return [];
  return text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
}

/** Lines that differ once the shared start and end are set aside. */
function changedLines(oldText: string, newText: string): { added: number; removed: number } {
  const before = linesOf(oldText);
  const after = linesOf(newText);
  const shared = Math.min(before.length, after.length);
  let head = 0;
  while (head < shared && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < shared - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  return { added: after.length - head - tail, removed: before.length - head - tail };
}

export function cleanPath(raw: unknown): string {
  return String(raw ?? "").trim().replaceAll("\\", "/").replace(/^\.\//, "");
}

function tailOf(output: string): string {
  const body = output.replace(/^exit \d+\n?/, "").trimEnd();
  return body.split("\n").slice(-TAIL_LINES).join("\n").slice(-TAIL_CHARS);
}

export function buildTurnReceipt(runs: ToolRun[]): TurnReceipt {
  const files = new Map<string, ReceiptFile>();
  const failed = new Set<string>();
  const commands: ReceiptCommand[] = [];

  for (const { name, args, output } of runs) {
    if (name === "apply_patch") {
      const path = cleanPath(args.path);
      if (!path) continue;
      if (errored(output)) {
        if (!files.has(path)) failed.add(path);
        continue;
      }
      failed.delete(path);
      const oldText = String(args.old_text ?? "");
      const { added, removed } = changedLines(oldText, String(args.new_text ?? ""));
      const row = files.get(path) ?? { path, created: oldText === "", added: 0, removed: 0 };
      row.added += added;
      row.removed += removed;
      files.set(path, row);
    } else if (name === "shell" && !refused(output)) {
      commands.push({
        command: String(args.command ?? "").trim(),
        ok: /^exit 0(\n|$)/.test(output),
        tail: tailOf(output),
      });
    }
  }
  return { files: [...files.values()], failed: [...failed], commands };
}
