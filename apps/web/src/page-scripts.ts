import { posix } from "node:path";

export type PageScript = { path: string; text: string };

/** app.js and everything it imports, in the order a browser meets them. For tests. */
export async function pageScripts(read: (path: string) => Promise<string>): Promise<PageScript[]> {
  const seen = new Map<string, PageScript>();
  const visit = async (path: string): Promise<void> => {
    if (seen.has(path)) return;
    const script = { path, text: "" };
    seen.set(path, script);
    script.text = await read(path);
    for (const [, from] of script.text.matchAll(/^(?:import|\}) ?(?:.*from )?"(\.[^"]+)";/gm)) {
      await visit(posix.join(posix.dirname(path), from!));
    }
  };
  await visit("app.js");
  return [...seen.values()];
}

/** The whole page's code as one text, as the server hands it out. */
export async function pageSource(url: string): Promise<string> {
  const scripts = await pageScripts(async (path) => {
    const res = await fetch(`${url}/${path}`);
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.includes("javascript")) throw new Error(`${path}: ${res.status} ${type}`);
    return res.text();
  });
  return scripts.map((s) => s.text).join("\n");
}
