import { execFile } from "node:child_process";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { isDeniedPath, type DiskChange, type DiskReport, type DiskVisit, type DiskWatch, type FileText } from "@crew/core";

const MAX_FILES = 20_000;
const MAX_FILE_BYTES = 512 * 1024;
/** Texts are kept between turns, so only changed files are read again. */
const MAX_KEPT_BYTES = 64 * 1024 * 1024;
const AT_ONCE = 64;
/** Some disks keep times in steps of two seconds. */
const CLOCK_STEP_MS = 2000;

/** Never part of the project's own files, with or without git. */
const OURS = new Set([".git", ".crew"]);
/** Without git there is no ignore list, and these hold many thousand files. */
const BULK = new Set(["node_modules", ".venv", "venv", "__pycache__", ".next"]);

type Entry = {
  /** Same stamp, same content: no need to read it again. */
  stamp: string;
  /** Tells a change for a file that was not read. */
  weight: string;
  /** When anything about the file last changed, its name included. */
  touchedMs: number;
  bornMs: number;
  text: FileText;
  hash?: number | bigint;
};
type Snapshot = Map<string, Entry>;

const run = promisify(execFile);

function textOf(bytes: Uint8Array): string | undefined {
  if (bytes.includes(0)) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined; // writing it back would change it
  }
}

/** Compares the project folder before and after a turn, for people whose CLI runs its own tools (ADR-0074). */
export class FolderWatch implements DiskWatch {
  private readonly visits = new Set<{ botId: string; met: Set<string> }>();
  private kept: Snapshot = new Map();

  constructor(
    private readonly root: string,
    private readonly maxFiles = MAX_FILES,
    private readonly load: (path: string) => Promise<Uint8Array> = readFile,
  ) {}

  enter(botId: string): DiskVisit {
    const visit = { botId, met: new Set<string>() };
    for (const other of this.visits) {
      other.met.add(botId);
      visit.met.add(other.botId);
    }
    this.visits.add(visit);
    let before: Snapshot | undefined;
    let since = 0;
    return {
      look: async () => {
        since = Date.now();
        before = await this.snapshot().catch(() => undefined);
      },
      report: async (): Promise<DiskReport> => {
        if (!before) return { checked: false };
        try {
          const changes = await this.changes(before, await this.snapshot(), since);
          return { checked: true, changes, alongside: [...visit.met].sort() };
        } catch {
          return { checked: false };
        }
      },
      leave: () => void this.visits.delete(visit),
    };
  }

  private async changes(before: Snapshot, after: Snapshot, since: number): Promise<DiskChange[]> {
    const changes: DiskChange[] = [];
    for (const [path, old] of before) {
      // a file that git ignores since is not gone
      const now = after.get(path) ?? (await this.read(path));
      if (!now) changes.push({ path, before: old.text, after: null });
      else if (differs(old, now)) changes.push({ path, before: old.text, after: now.text });
    }
    const gone = new Set(changes.filter((c) => c.after === null).map((c) => before.get(c.path)!.hash));
    for (const [path, now] of after) {
      // an older file came into view, for example because .gitignore changed
      if (before.has(path) || now.touchedMs < since - CLOCK_STEP_MS) continue;
      // Older than the turn and not just renamed: nobody knows what it was. Undo must not delete it as new.
      const isNew = now.bornMs >= since - CLOCK_STEP_MS || (now.hash !== undefined && gone.has(now.hash));
      changes.push({ path, before: isNew ? null : undefined, after: now.text });
    }
    return changes.sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  private async snapshot(): Promise<Snapshot> {
    const paths = await this.list();
    if (paths.length > this.maxFiles) throw new Error("too many files to compare");
    const files: Snapshot = new Map();
    let room = MAX_KEPT_BYTES;
    for (let i = 0; i < paths.length; i += AT_ONCE) {
      const part = paths.slice(i, i + AT_ONCE);
      const entries = await Promise.all(part.map((path) => this.read(path, room > 0)));
      entries.forEach((entry, at) => {
        if (!entry) return;
        files.set(part[at]!, entry);
        room -= entry.text?.length ?? 0;
      });
    }
    this.kept = files;
    return files;
  }

  /** Undefined without a file. Links are not followed: they can lead out of the project. */
  private async read(path: string, withText = true): Promise<Entry | undefined> {
    const abs = join(this.root, path);
    try {
      const stat = await lstat(abs);
      if (!stat.isFile()) return undefined;
      const { mtimeMs, ctimeMs, birthtimeMs, size } = stat;
      const stamp = `${mtimeMs} ${ctimeMs} ${size}`;
      const known = this.kept.get(path);
      if (known?.stamp === stamp) return known;
      const entry: Entry = { stamp, weight: `${mtimeMs} ${size}`, touchedMs: ctimeMs, bornMs: birthtimeMs || ctimeMs, text: undefined };
      if (!withText || size > MAX_FILE_BYTES || isDeniedPath(abs)) return entry;
      const bytes = await this.load(abs).catch(() => undefined);
      if (!bytes) return entry; // another program holds it
      entry.text = textOf(bytes);
      entry.hash = Bun.hash(bytes);
      return entry;
    } catch (err) {
      if (["ENOENT", "ENOTDIR"].includes((err as NodeJS.ErrnoException).code ?? "")) return undefined;
      throw err;
    }
  }

  private async list(): Promise<string[]> {
    const listed = await this.listGit();
    const paths = listed.length ? listed : await this.walk("");
    return [...new Set(paths)].filter((path) => !OURS.has(path.split("/")[0]!));
  }

  /** What git tracks or would track. Empty without git or outside a repository. */
  private async listGit(): Promise<string[]> {
    const args = ["-c", "core.fsmonitor=false", "ls-files", "-z", "--cached", "--others", "--exclude-standard"];
    const out = await run("git", args, { cwd: this.root, maxBuffer: 64 * 1024 * 1024, windowsHide: true }).catch(
      () => undefined,
    );
    const paths: string[] = [];
    for (const path of out?.stdout.split("\0") ?? []) {
      // a repository inside this one is listed as a folder
      if (path.endsWith("/")) paths.push(...(await this.walk(path.slice(0, -1))));
      else if (path) paths.push(path);
    }
    return paths;
  }

  private async walk(dir: string): Promise<string[]> {
    const paths: string[] = [];
    const open = [dir];
    while (open.length && paths.length <= this.maxFiles) {
      const at = open.pop()!;
      for (const entry of await readdir(join(this.root, at), { withFileTypes: true })) {
        const path = at ? `${at}/${entry.name}` : entry.name;
        if (entry.isFile()) paths.push(path);
        else if (entry.isDirectory() && !OURS.has(entry.name) && !BULK.has(entry.name)) open.push(path);
      }
    }
    return paths;
  }
}

/** Saving a file without a change is not a change. */
function differs(a: Entry, b: Entry): boolean {
  if (a.stamp === b.stamp) return false;
  if (a.hash !== undefined && b.hash !== undefined) return a.hash !== b.hash;
  return a.weight !== b.weight;
}
