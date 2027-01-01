/** Takes one turn's patches back off the files, from the log alone (ADR-0069). No I/O here. */
import type { CrewEvent } from "./events";
import type { ChangedFile } from "./disk";
import { cleanPath, errored } from "./receipt";

/** The text on both sides of a patch. It finds the spot again, also when the patch only deleted. */
export type PatchPlace = { before: string; after: string };
export type Patch = {
  path: string;
  oldText: string;
  newText: string;
  place?: PatchPlace;
  /** The file was there before, so an empty `oldText` does not mean that the turn created it. */
  existed?: boolean;
  /** The turn deleted the file. `oldText` is all of it. */
  deleted?: boolean;
};

const PLACE_CHARS = 80;

export function placeOf(body: string, at: number, length: number, chars = PLACE_CHARS): PatchPlace {
  return {
    before: body.slice(Math.max(0, at - chars), at),
    after: body.slice(at + length, at + length + chars),
  };
}

/** The patches that applied in the turn behind this receipt, oldest first. */
export function turnPatches(events: CrewEvent[], receiptId: string): Patch[] {
  const end = events.findIndex((e) => e.id === receiptId && e.type === "turn.receipt");
  if (end === -1) return [];
  const own = events.slice(0, end).filter((e) => e.payload.botId === events[end]!.payload.botId);
  const turn = own.slice(own.findLastIndex((e) => e.type === "bot.turn.started") + 1);

  const patches: Patch[] = [];
  let args: Record<string, unknown> = {};
  for (const { type, payload } of turn) {
    if (type === "tool.requested") args = (payload.args ?? {}) as Record<string, unknown>;
    if (type === "file.changed") {
      const { path, patches: own } = payload as ChangedFile;
      patches.push(...(own ?? []).map((patch) => ({ path, ...patch })));
    }
    if (type !== "tool.completed" || payload.name !== "apply_patch") continue;
    if (errored(String(payload.output ?? ""))) continue;
    patches.push({
      path: cleanPath(args.path),
      oldText: String(args.old_text ?? ""),
      newText: String(args.new_text ?? ""),
      ...(payload.place ? { place: payload.place as PatchPlace } : {}),
    });
  }
  return patches;
}

/** Where `text` starts, if it is there exactly once. */
function onlyIndex(body: string, text: string): number | undefined {
  const at = body.indexOf(text);
  if (text === "" || at === -1 || body.indexOf(text, at + 1) !== -1) return undefined;
  return at;
}

function findPatch(body: string, { newText, place }: Patch): number | undefined {
  if (!place) return onlyIndex(body, newText);
  const { before, after } = place;
  if (body === before + newText + after) return before.length;
  const whole = onlyIndex(body, before + newText + after);
  if (whole !== undefined) return whole + before.length;
  // one neighbour was edited since; the other still marks the spot
  const left = before ? onlyIndex(body, before + newText) : undefined;
  if (left !== undefined) return left + before.length;
  return after ? onlyIndex(body, newText + after) : undefined;
}

/** The text without the patch: null when the file should not exist, undefined when it changed since. */
function takeOff(body: string | null, patch: Patch): string | null | undefined {
  if (patch.deleted) return body === null ? patch.oldText : undefined;
  if (body === null) return undefined;
  if (patch.oldText === "" && !patch.existed) return body === patch.newText ? null : undefined;
  const at = findPatch(body, patch);
  if (at === undefined) return undefined;
  return body.slice(0, at) + patch.oldText + body.slice(at + patch.newText.length);
}

export type UndoPlan = {
  /** What to write. `text: null` deletes the file. Empty if anything is in conflict. */
  files: { path: string; text: string | null }[];
  conflicts: string[];
};

/** All or nothing: half an undone turn is a state that nobody ever had. */
export function planUndo(patches: Patch[], read: (path: string) => string | null): UndoPlan {
  const files = new Map<string, string | null>();
  const conflicts = new Set<string>();
  for (const patch of [...patches].reverse()) {
    if (conflicts.has(patch.path)) continue;
    const body = files.has(patch.path) ? files.get(patch.path)! : read(patch.path);
    const text = takeOff(body, patch);
    if (text === undefined) conflicts.add(patch.path);
    else files.set(patch.path, text);
  }
  if (conflicts.size) return { files: [], conflicts: [...conflicts] };
  return { files: [...files].map(([path, text]) => ({ path, text })), conflicts: [] };
}
