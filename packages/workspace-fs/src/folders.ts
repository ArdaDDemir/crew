import { existsSync, readdirSync } from "node:fs";

type Entry = { name: string; isDirectory(): boolean };

function readDisk(dir: string): Entry[] {
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
}

/** Folder names in name order. Windows sorts them already; on Linux the order depends on the disk. */
export function foldersIn(dir: string, read: (dir: string) => Entry[] = readDisk): string[] {
  return read(dir)
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}
