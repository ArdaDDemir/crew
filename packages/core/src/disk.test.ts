import { expect, test } from "bun:test";
import { diskReceipt, type DiskChange } from "./disk";
import { planUndo, type Patch } from "./undo";

const seen = (changes: DiskChange[], alongside: string[] = []) => diskReceipt({ checked: true, changes, alongside });
const change = (before: string | null, after: string | null, path = "a.txt"): DiskChange => ({ path, before, after });

/** Puts the changes back from the patches alone, as Undo does. */
function undo(changes: DiskChange[]) {
  const patches = seen(changes).changed.flatMap((row) => row.patches!.map((patch): Patch => ({ path: row.path, ...patch })));
  const plan = planUndo(patches, (path) => changes.find((c) => c.path === path)!.after as string | null);
  expect(plan.conflicts).toEqual([]);
  return Object.fromEntries(plan.files.map((f) => [f.path, f.text]));
}

test("two edits far apart count as two lines, not as everything between them", () => {
  const before = Array.from({ length: 6000 }, (_, i) => `line ${i}\n`);
  const after = [...before];
  after[3] = "first edit\n";
  after[5990] = "second edit\n";
  const [file] = seen([change(before.join(""), after.join(""))]).receipt.files;
  expect(file).toEqual({ path: "a.txt", created: false, added: 2, removed: 2 });
});

test("a new, a deleted, and an unreadable file are told apart", () => {
  const { receipt } = seen([
    change(null, "one\ntwo\n", "new.txt"),
    change("gone\n", null, "old.txt"),
    { path: "photo.png", before: undefined, after: undefined },
  ]);
  expect(receipt.files).toEqual([
    { path: "new.txt", created: true, added: 2, removed: 0 },
    { path: "old.txt", created: false, deleted: true, added: 0, removed: 1 },
    { path: "photo.png", created: false, added: 0, removed: 0 },
  ]);
  expect(receipt.disk).toEqual({ checked: true, alongside: [], undo: false }); // the picture cannot be put back
});

test("undo restores any change, byte for byte", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const words = ["}\r\n", "}\n", "\n", "const a = 1;\n", "ü\n", "x"];
  const text = (length: number) => Array.from({ length }, () => words[random(words.length)]).join("");
  for (let round = 0; round < 400; round += 1) {
    const before = text(random(40));
    const lines = before.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    for (let edits = random(5) + 1; edits > 0; edits -= 1) lines.splice(random(lines.length + 1), random(4), text(random(4)));
    const after = lines.join("");
    if (after === before) continue;
    expect(undo([change(before, after)])).toEqual({ "a.txt": before });
  }
});

test("undo tells an empty file from no file", () => {
  expect(undo([change("", "text\n")])).toEqual({ "a.txt": "" });
  expect(undo([change("text\n", "")])).toEqual({ "a.txt": "text\n" });
  expect(undo([change(null, "")])).toEqual({ "a.txt": null });
  expect(undo([change("text\n", null)])).toEqual({ "a.txt": "text\n" });
});

test("a deleted file that is there again is a conflict", () => {
  const [row] = seen([change("old\n", null)]).changed;
  const plan = planUndo([{ path: "a.txt", ...row!.patches![0]! }], () => "someone made a new one\n");
  expect(plan).toEqual({ files: [], conflicts: ["a.txt"] });
});

test("with someone else at work, the receipt names them and there is no undo", () => {
  const { receipt } = seen([change("a\n", "b\n")], ["designer"]);
  expect(receipt.disk).toEqual({ checked: true, alongside: ["designer"], undo: false });
});

test("a turn that touched very many files lists some and counts the rest", () => {
  const many = Array.from({ length: 130 }, (_, i) => change(null, "x\n", `f${i}.txt`));
  const { receipt, changed } = seen(many);
  expect(receipt.files).toHaveLength(100);
  expect(changed).toHaveLength(100);
  expect(receipt.disk).toEqual({ checked: true, alongside: [], undo: false, more: 30 });
});

test("a change too big for the log is listed without its text", () => {
  const { receipt, changed } = seen([change(null, "x".repeat(2_000_000), "big.txt"), change("a\n", "b\n")]);
  expect(receipt.files.map((f) => f.path)).toEqual(["big.txt", "a.txt"]);
  expect(changed.map((row) => Boolean(row.patches))).toEqual([false, true]);
  expect(receipt.disk!.undo).toBe(false);
});

test("a folder that could not be compared says so", () => {
  const { receipt } = diskReceipt({ checked: false });
  expect(receipt).toEqual({ files: [], failed: [], commands: [], disk: { checked: false, alongside: [], undo: false } });
});
