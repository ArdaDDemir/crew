import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { isDeniedPath, isInsideWorkspace, planUndo, turnPatches, type TurnReceipt } from "@crew/core";
import { realPlace } from "@crew/tools-native";
import { clock, type Host } from "./host";

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

function writeText(path: string, text: string | null): void {
  if (text === null) {
    rmSync(path, { force: true });
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, "utf8");
}

/** Puts back the files that one turn patched (ADR-0069). Synchronous, so no patch lands in between. */
export function undoTurn(
  host: Host,
  kind: "channel" | "dm",
  id: string,
  receiptId: string,
): { files: string[] } {
  const thread = { kind, id };
  const events = host.store.read(thread);
  if (events.some((e) => e.type === "turn.undone" && e.payload.receiptId === receiptId)) {
    throw new Error("this turn is already undone");
  }
  const receipt = events.find((e) => e.id === receiptId)?.payload as Partial<TurnReceipt> | undefined;
  if (receipt?.disk && !receipt.disk.undo) throw new Error("this turn cannot be undone as a whole, so nothing was changed");
  // one name per file, however the bot spelled it
  const places = new Map<string, string>();
  const names = new Map<string, string>();
  const patches = turnPatches(events, receiptId).map((patch) => {
    const place = realPlace(host.cwd, patch.path);
    if (!isInsideWorkspace(host.cwd, place) || isDeniedPath(place)) {
      throw new Error(`${patch.path} is outside what Crew may write`);
    }
    const name = relative(host.cwd, place).replaceAll("\\", "/");
    // a file that is gone keeps the spelling of the log
    const key = process.platform === "win32" ? name.toLowerCase() : name;
    if (!names.has(key)) names.set(key, name);
    places.set(names.get(key)!, place);
    return { ...patch, path: names.get(key)! };
  });
  if (!patches.length) throw new Error("there is nothing to undo in this turn");

  const abs = (path: string) => places.get(path)!;

  const before = new Map<string, string | null>();
  const { files, conflicts } = planUndo(patches, (path) => {
    const text = readText(abs(path));
    before.set(path, text);
    return text;
  });
  if (conflicts.length) {
    throw new Error(`${conflicts.join(", ")} changed after this turn, so nothing was undone`);
  }

  const written: string[] = [];
  try {
    for (const { path, text } of files) {
      written.push(path);
      writeText(abs(path), text);
    }
  } catch (err) {
    for (const path of written) writeText(abs(path), before.get(path) ?? null);
    throw err;
  }

  const paths = files.map((f) => f.path);
  const { nextId, now } = clock();
  host.store.append({
    v: 1,
    id: nextId(),
    ts: now(),
    thread,
    type: "turn.undone",
    parent: null,
    payload: { botId: events.find((e) => e.id === receiptId)!.payload.botId, receiptId, files: paths },
  });
  return { files: paths };
}
