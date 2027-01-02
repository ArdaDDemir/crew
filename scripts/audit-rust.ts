/**
 * Asks osv.dev which Rust packages of Crew.exe have a known vulnerability, as `bun audit` does for the
 * packages of the engine. A note that nobody looks after a package any more is not a vulnerability.
 */
import { join } from "node:path";

type Crate = { name: string; version: string };
type Advisory = {
  id: string;
  summary?: string;
  aliases?: string[];
  withdrawn?: string;
  affected?: { database_specific?: { informational?: string }; ranges?: { events: { fixed?: string }[] }[] }[];
};
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** What Cargo.lock takes from the registry, so not Crew itself. */
export function crates(lock: string): Crate[] {
  const field = (block: string, name: string) => new RegExp(`^${name} = "(.+)"$`, "m").exec(block)?.[1] ?? "";
  const blocks = lock.replaceAll("\r\n", "\n").split("[[package]]").filter((block) => field(block, "source"));
  return blocks.map((block) => ({ name: field(block, "name"), version: field(block, "version") }));
}

/** One line for each vulnerability. */
export async function vulnerable(list: Crate[], fetchImpl: Fetch = fetch): Promise<string[]> {
  const ask = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetchImpl(`https://api.osv.dev/v1/${path}`, init);
    if (!res.ok) throw new Error(`osv.dev answered ${res.status}`);
    return (await res.json()) as T;
  };
  const queries = list.map(({ name, version }) => ({ version, package: { name, ecosystem: "crates.io" } }));
  const { results } = await ask<{ results: { vulns?: { id: string }[] }[] }>("querybatch", {
    method: "POST",
    body: JSON.stringify({ queries }),
  });
  const lines = await Promise.all(
    results.map(async ({ vulns = [] }, i) => {
      const found = await Promise.all(vulns.map(({ id }) => ask<Advisory>(`vulns/${id}`)));
      // The same note can be there twice, and only the one from RustSec says that it is a note.
      const notes = found.filter((a) => a.affected?.some((x) => x.database_specific?.informational));
      const ignored = new Set(notes.flatMap((a) => [a.id, ...(a.aliases ?? [])]));
      return found
        .filter((a) => !a.withdrawn && !ignored.has(a.id))
        .map((a) => {
          const fixed = a.affected?.flatMap((x) => x.ranges ?? []).flatMap((r) => r.events).flatMap((e) => e.fixed ?? []);
          const closed = fixed?.length ? `closed in ${[...new Set(fixed)].join(" or ")}` : "not closed yet";
          return `${list[i]!.name} ${list[i]!.version}: ${a.summary} (${a.id}, ${closed})`;
        });
    }),
  );
  return lines.flat();
}

if (import.meta.main) {
  const list = crates(await Bun.file(join(import.meta.dir, "../apps/desktop/src-tauri/Cargo.lock")).text());
  const lines = await vulnerable(list);
  console.log(lines.join("\n") || `No vulnerabilities found (checked ${list.length} Rust packages)`);
  process.exit(lines.length ? 1 : 0);
}
