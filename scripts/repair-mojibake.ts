/**
 * Repairs UTF-8 text that an editor re-saved as CP1252, however many times.
 *
 *   bun run scripts/repair-mojibake.ts            list damaged tracked files
 *   bun run scripts/repair-mojibake.ts --write    repair them in place
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TEXT_FILE = /\.(ts|js|css|html|md|mdc|json|toml|yml|rs)$/;

const byteOf = new Map<string, number>();
for (let byte = 0x80; byte <= 0xff; byte += 1) {
  byteOf.set(new TextDecoder("windows-1252").decode(new Uint8Array([byte])), byte);
  // some editors keep the raw control character instead of its CP1252 glyph
  if (byte < 0xa0) byteOf.set(String.fromCharCode(byte), byte);
}

function decodeRun(run: string): string | undefined {
  const bytes = Uint8Array.from(run, (ch) => byteOf.get(ch)!);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined; // ordinary accented text is not valid UTF-8 when read as bytes
  }
}

export function repairMojibake(text: string): { text: string; repairs: number } {
  let current = text;
  let repairs = 0;
  for (;;) {
    let out = "";
    let run = "";
    let found = 0;
    const flush = () => {
      if (!run) return;
      const fixed = decodeRun(run);
      if (fixed !== undefined) found += 1;
      out += fixed ?? run;
      run = "";
    };
    for (const ch of current) {
      if (byteOf.has(ch)) {
        run += ch;
      } else {
        flush();
        out += ch;
      }
    }
    flush();
    if (!found) return { text: current, repairs };
    repairs += found;
    current = out;
  }
}

export function trackedTextFiles(root: string): string[] {
  const { stdout } = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: root });
  return stdout
    .toString()
    .split("\0")
    .filter((file) => TEXT_FILE.test(file) && existsSync(join(root, file)));
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const write = process.argv.includes("--write");
  for (const file of trackedTextFiles(root)) {
    const before = readFileSync(join(root, file), "utf8");
    const { text, repairs } = repairMojibake(before.replace(/^\uFEFF/, ""));
    if (text === before) continue;
    console.log(`${write ? "repaired" : "damaged"}  ${file}  (${repairs} runs)`);
    if (write) writeFileSync(join(root, file), text, "utf8");
  }
}
