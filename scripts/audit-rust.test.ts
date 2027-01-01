import { expect, test } from "bun:test";
import { crates, vulnerable } from "./audit-rust";

const crate = (name: string, version: string, source = 'source = "registry+https://github.com/rust-lang/crates.io-index"\n') =>
  `[[package]]\nname = "${name}"\nversion = "${version}"\n${source}`;
const LOCK = `version = 4\n\n${[
  crate("crew-desktop", "1.0.0", ""),
  crate("calm", "1.2.3"),
  crate("holed", "0.4.0"),
  crate("old", "2.0.0"),
  crate("taken-back", "3.0.0"),
].join("\n")}`;

const ADVISORIES: Record<string, object> = {
  "RUSTSEC-1": { summary: "reads past the end", affected: [{ ranges: [{ events: [{ introduced: "0" }, { fixed: "0.4.1" }] }] }] },
  "RUSTSEC-2": { summary: "nobody looks after it", aliases: ["GHSA-2"], affected: [{ database_specific: { informational: "unmaintained" } }] },
  "GHSA-2": { summary: "the same note on GitHub", aliases: ["RUSTSEC-2"] },
  "RUSTSEC-3": { summary: "was a mistake", withdrawn: "2026-01-01T00:00:00Z" },
};
const IDS: Record<string, string[]> = { holed: ["RUSTSEC-1"], old: ["RUSTSEC-2", "GHSA-2"], "taken-back": ["RUSTSEC-3"] };

/** osv.dev, as far as the script uses it. */
async function osv(url: string, init?: RequestInit): Promise<Response> {
  const id = /\/vulns\/(.+)$/.exec(url)?.[1];
  if (id) return Response.json({ id, ...ADVISORIES[id] });
  const { queries } = JSON.parse(String(init?.body)) as { queries: { package: { name: string } }[] };
  return Response.json({ results: queries.map((q) => ({ vulns: IDS[q.package.name]?.map((id) => ({ id })) })) });
}

test("Crew itself is not looked up", () => {
  expect(crates(LOCK).map((c) => c.name)).toEqual(["calm", "holed", "old", "taken-back"]);
});

test("only a vulnerability counts, and the line says which version closes it", async () => {
  expect(await vulnerable(crates(LOCK), osv)).toEqual(["holed 0.4.0: reads past the end (RUSTSEC-1, closed in 0.4.1)"]);
});

test("no answer is not good news", async () => {
  await expect(vulnerable(crates(LOCK), async () => new Response("", { status: 503 }))).rejects.toThrow("503");
});
