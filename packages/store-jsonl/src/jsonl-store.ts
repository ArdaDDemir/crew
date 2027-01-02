import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import type { CrewEvent, EventStore, ThreadRef } from "@crew/core";

/** The id comes from a request. It must not lead to the log of another project. */
function fileName(thread: ThreadRef): string {
  if (/[\\/:\0]/.test(thread.id)) throw new Error(`invalid thread: ${thread.id}`);
  return thread.kind === "channel"
    ? `channel-${thread.id}.jsonl`
    : `dm-${thread.id}.jsonl`;
}

/** A project can bring one: to another log, or to your `.bashrc`, and a shell would run a `$(command)` that somebody says. */
function isLink(path: string): boolean {
  return Boolean(lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink());
}

export class JsonlEventStore implements EventStore {
  constructor(private readonly dir: string) {}

  append(event: CrewEvent): void {
    const path = join(this.dir, fileName(event.thread));
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (isLink(path)) throw new Error(`${path} is a link. Crew writes no log through it.`);
    appendFileSync(path, `${JSON.stringify(event)}\n`, { mode: 0o600 });
  }

  read(thread: ThreadRef): CrewEvent[] {
    const path = join(this.dir, fileName(thread));
    if (!existsSync(path) || isLink(path)) return [];
    const body = readFileSync(path, "utf8");
    return body
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as CrewEvent);
  }

  listThreads(): ThreadRef[] {
    if (!existsSync(this.dir)) return [];
    const out: ThreadRef[] = [];
    for (const name of readdirSync(this.dir)) {
      if (isLink(join(this.dir, name))) continue;
      if (name.startsWith("channel-") && name.endsWith(".jsonl")) {
        out.push({ kind: "channel", id: name.slice("channel-".length, -".jsonl".length) });
      } else if (name.startsWith("dm-") && name.endsWith(".jsonl")) {
        out.push({ kind: "dm", id: name.slice("dm-".length, -".jsonl".length) });
      }
    }
    return out;
  }
}
