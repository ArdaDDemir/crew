import { readlinkSync, realpathSync } from "node:fs";
import { basename, dirname, join, parse, relative, resolve, sep } from "node:path";
import { isInsideWorkspace } from "@crew/core";

/** More links than this on one way lead in a circle. */
const MAX_LINKS = 40;

const volumeOf = (path: string) => parse(path).root.toLowerCase();

function linkAt(path: string): string | undefined {
  try {
    return readlinkSync(path);
  } catch {
    return undefined; // not a link, or nothing is there
  }
}

/** Follows every link on the way, also one that leads to something that does not exist yet. */
function withoutLinks(path: string, mayLook: (at: string) => boolean): string {
  let at = parse(path).root;
  let left = path.slice(at.length).split(sep).filter(Boolean);
  for (let links = 0; left.length && mayLook(at); ) {
    const next = join(at, left.shift()!);
    const to = linkAt(next);
    if (to === undefined) {
      at = next;
      continue;
    }
    if (++links > MAX_LINKS) throw new Error(`too many links: ${path}`);
    const full = resolve(at, to);
    at = parse(full).root;
    left = [...full.slice(at.length).split(sep).filter(Boolean), ...left];
  }
  return join(at, ...left);
}

/** As the disk spells it: Windows also finds a file by a short name (`ENV~1`) and in any case. */
function asSpelled(path: string): string {
  try {
    return realpathSync.native(path);
  } catch (err) {
    const parent = dirname(path);
    if (parent === path || !["ENOENT", "ENOTDIR"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
    return join(asSpelled(parent), basename(path)); // not there yet
  }
}

/**
 * The file or folder that a path really means (ADR-0079). Inside the project it starts with `root` as given.
 * A place on another computer stays as written: a look at `\\server\share` already sends that server who you are.
 */
export function realPlace(root: string, path: string): string {
  const home = asSpelled(withoutLinks(resolve(root), () => true));
  const mayLook = (at: string) => !at.startsWith("\\\\") || volumeOf(at) === volumeOf(home);
  const end = withoutLinks(resolve(root, path), mayLook);
  const real = mayLook(end) ? asSpelled(end) : end;
  return isInsideWorkspace(home, real) ? resolve(root, relative(home, real)) : real;
}
