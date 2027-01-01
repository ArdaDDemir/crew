/** A receipt for a CLI that runs its own tools: what changed on the disk during the turn (ADR-0074). No I/O here. */
import type { ReceiptFile, TurnReceipt } from "./receipt";
import { placeOf, type Patch, type PatchPlace } from "./undo";

/** The text of a file, null without a file, undefined if it was not read: too big, not text, or secret. */
export type FileText = string | null | undefined;
export type DiskChange = { path: string; before: FileText; after: FileText };

export type DiskReport =
  | { checked: false }
  /** `alongside`: others who could write during that time. */
  | { checked: true; changes: DiskChange[]; alongside: string[] };

/** One person at work in the project folder. */
export type DiskVisit = {
  /** Remembers how the folder looks now. */
  look(): Promise<void>;
  /** What changed since the look. */
  report(): Promise<DiskReport>;
  leave(): void;
};
export type DiskWatch = { enter(botId: string): DiskVisit };

/** Payload of `file.changed`. Without patches the change cannot be shown or undone. */
export type ChangedFile = { path: string; patches?: Omit<Patch, "path">[] };

const MAX_FILES = 100;
const MAX_TEXT = 1_000_000;
/** More edits than this in one file are kept as one block. */
const MAX_HUNKS = 200;
const MAX_EDITS = 2000;
const MAX_PLACE = 5120;

type Hunk = { a0: number; a1: number; b0: number; b1: number };

function linesOf(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

/** The lines that differ (Myers). Beyond MAX_EDITS the text is as good as rewritten, and that is one block. */
function diffLines(a: string[], b: string[]): Hunk[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let n = a.length;
  let m = b.length;
  while (n > head && m > head && a[n - 1] === b[m - 1]) {
    n -= 1;
    m -= 1;
  }
  if (n === head && m === head) return [];
  const whole = [{ a0: head, a1: n, b0: head, b1: m }];
  if (n === head || m === head) return whole;

  const N = n - head;
  const M = m - head;
  const limit = Math.min(N + M, MAX_EDITS);
  const far = new Int32Array(2 * limit + 3);
  const mid = limit + 1;
  const trace: Int32Array[] = [];
  let edits = -1;
  for (let d = 0; d <= limit && edits < 0; d += 1) {
    trace.push(far.slice(mid - d - 1, mid + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && far[mid + k - 1]! < far[mid + k + 1]!);
      let x = down ? far[mid + k + 1]! : far[mid + k - 1]! + 1;
      while (x < N && x - k < M && a[head + x] === b[head + x - k]) x += 1;
      far[mid + k] = x;
      if (x >= N && x - k >= M) {
        edits = d;
        break;
      }
    }
  }
  if (edits < 0) return whole;

  const hunks: Hunk[] = [];
  let x = N;
  let y = M;
  for (let d = edits; d > 0; d -= 1) {
    const row = trace[d]!;
    const at = (k: number) => row[k + d + 1]!;
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const fromX = down ? at(k + 1) : at(k - 1);
    const fromY = fromX - (down ? k + 1 : k - 1);
    const a0 = head + fromX;
    const b0 = head + fromY;
    const a1 = down ? a0 : a0 + 1;
    const b1 = down ? b0 + 1 : b0;
    const next = hunks.at(-1);
    if (next && next.a0 === a1 && next.b0 === b1) {
      next.a0 = a0;
      next.b0 = b0;
    } else hunks.push({ a0, a1, b0, b1 });
    x = fromX;
    y = fromY;
  }
  return hunks.reverse();
}

/** Enough text on both sides to find the spot again in `body`, also among lines that repeat. */
function findablePlace(body: string, at: number, length: number): PatchPlace {
  for (let chars = 80; ; chars *= 2) {
    const place = placeOf(body, at, length, chars);
    const spot = place.before + body.slice(at, at + length) + place.after;
    if (chars >= MAX_PLACE || body.indexOf(spot) === body.lastIndexOf(spot)) return place;
  }
}

/** Patches from top to bottom. Each one is placed in the text as it is once the patches below are off. */
function patchesOf(a: string[], b: string[], hunks: Hunk[]): Omit<Patch, "path">[] {
  return hunks.map(({ a0, a1, b0, b1 }) => {
    const above = b.slice(0, b0).join("");
    const newText = b.slice(b0, b1).join("");
    const body = above + newText + a.slice(a1).join("");
    return { oldText: a.slice(a0, a1).join(""), newText, existed: true, place: findablePlace(body, above.length, newText.length) };
  });
}

function compare({ path, before, after }: DiskChange): { file: ReceiptFile; patches?: Omit<Patch, "path">[] } {
  const file: ReceiptFile = { path, created: before === null, added: 0, removed: 0 };
  if (after === null) file.deleted = true;
  if (before === undefined || after === undefined) return { file };
  const a = linesOf(before ?? "");
  const b = linesOf(after ?? "");
  const hunks = diffLines(a, b);
  for (const { a0, a1, b0, b1 } of hunks) {
    file.removed += a1 - a0;
    file.added += b1 - b0;
  }
  if (before === null) return { file, patches: [{ oldText: "", newText: after ?? "" }] };
  if (after === null) return { file, patches: [{ oldText: before, newText: "", deleted: true }] };
  const block = { a0: hunks[0]!.a0, a1: hunks.at(-1)!.a1, b0: hunks[0]!.b0, b1: hunks.at(-1)!.b1 };
  return { file, patches: patchesOf(a, b, hunks.length > MAX_HUNKS ? [block] : hunks) };
}

export function diskReceipt(report: DiskReport): { receipt: TurnReceipt; changed: ChangedFile[] } {
  const empty = { files: [], failed: [], commands: [] };
  if (!report.checked) {
    return { receipt: { ...empty, disk: { checked: false, alongside: [], undo: false } }, changed: [] };
  }
  const files: ReceiptFile[] = [];
  const changed: ChangedFile[] = [];
  let room = MAX_TEXT;
  for (const change of report.changes.slice(0, MAX_FILES)) {
    const { file, patches } = compare(change);
    files.push(file);
    const size = patches?.reduce((sum, p) => sum + p.oldText.length + p.newText.length, 0) ?? 0;
    const fits = patches && size <= room;
    if (fits) room -= size;
    changed.push({ path: change.path, ...(fits ? { patches } : {}) });
  }
  const more = report.changes.length - files.length;
  const undo = files.length > 0 && !more && !report.alongside.length && changed.every((row) => row.patches);
  return {
    receipt: { ...empty, files, disk: { checked: true, alongside: report.alongside, undo, ...(more ? { more } : {}) } },
    changed,
  };
}
