import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repairMojibake, trackedTextFiles } from "./repair-mojibake";

/** What a CP1252 editor does to a UTF-8 file. Built here so this file stays clean. */
function mangle(text: string, times = 1): string {
  let out = text;
  for (let i = 0; i < times; i += 1) {
    out = new TextDecoder("windows-1252").decode(new TextEncoder().encode(out));
  }
  return out;
}

test("repairs text that was mangled once, twice, or three times", () => {
  const original = "Settings → Providers · “yes” — Türkçe ★ 🧭";
  for (const times of [1, 2, 3]) {
    const broken = mangle(original, times);
    expect(broken).not.toBe(original);
    expect(repairMojibake(broken).text).toBe(original);
  }
});

test("repairs raw control characters too", () => {
  expect(repairMojibake("\u00CF\u0080").text).toBe("π");
});

test("leaves correct text alone", () => {
  const fine = "É · ü — naïve café, ‘quotes’, Ã alone, λ ◆ ✦";
  expect(repairMojibake(fine)).toEqual({ text: fine, repairs: 0 });
});

test("no tracked file contains mojibake or a byte-order mark", () => {
  const root = join(import.meta.dir, "..");
  const bad = trackedTextFiles(root).filter((file) => {
    const text = readFileSync(join(root, file), "utf8");
    return text.startsWith("\uFEFF") || repairMojibake(text).repairs > 0;
  });
  expect(bad).toEqual([]);
});
