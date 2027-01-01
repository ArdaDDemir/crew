import { chromium } from "playwright";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = process.argv[2] || "7901";
const root = join(import.meta.dir, "..");
const assets = join(root, "docs", "assets");
const cwd = mkdtempSync(join(tmpdir(), "crew-shots-"));
mkdirSync(join(cwd, ".crew"), { recursive: true });
writeFileSync(join(cwd, ".crew", "config.json"), JSON.stringify({ apiKey: "sk-test", autoUpdate: false }));
const proc = Bun.spawn(
  [process.execPath, join(root, "apps", "web", "src", "server.ts"), "--port", port, "--cwd", cwd],
  { stdout: "ignore", stderr: "ignore", cwd: root },
);
const t0 = Date.now();
while (Date.now() - t0 < 15000) {
  try {
    if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break;
  } catch {}
  await Bun.sleep(150);
}
const send = (method: string) => (path: string, body: unknown) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const post = send("POST");
const put = send("PUT");
await post("/api/bots", { id: "lead", name: "Lead", icon: "🧭", soul: "I split work and assign it." });
await post("/api/bots", { id: "coder", name: "Coder", icon: "💻", soul: "I write plain HTML and CSS." });
await post("/api/bots", { id: "designer", name: "Designer", icon: "🎨", soul: "I write short copy." });
await post("/api/bots", { id: "tester", name: "Tester", icon: "🧪", soul: "I break things on phones." });
await post("/api/channels", {
  id: "landing",
  title: "Landing",
  memberBotIds: ["lead", "coder", "designer", "tester"],
  leadBotId: "lead",
  context: "Ship the marketing landing. Keep copy short.",
});
await put("/api/looks", { botId: "lead", skin: "light", hair: "short", top: "hoodie" });
await put("/api/looks", { botId: "coder", skin: "dark", hair: "buzz", top: "sweater" });
await put("/api/looks", { botId: "designer", skin: "mid", hair: "ponytail", top: "polo" });
await put("/api/looks", { botId: "tester", skin: "mid", hair: "curly", top: "tee" });
await put("/api/floor", {
  id: "landing",
  furniture: [
    { id: "f1", kind: "plant", x: 0, y: 64 },
    { id: "f2", kind: "sofa", x: 8, y: 40 },
    { id: "f4", kind: "lamp", x: 96, y: 24 },
  ],
});

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => "__floorGame" in window, null, { timeout: 20000 });
await Bun.sleep(1500);
// liveliness: a bot is typing + one just posted
await page.evaluate(`window.__floorGame.say("coder", "The pricing section is in.");`);
await Bun.sleep(900);

// a temp path says nothing to a reader, and it holds the user name
await page.evaluate(`document.getElementById("app-cwd").textContent = "~/projects/landing"`);

// full office
await page.screenshot({ path: join(assets, "office.png") });

// floor close-up
await page.locator("#floor").screenshot({ path: join(assets, "floor.png") });

console.log("screenshots saved to docs/assets/");
await browser.close();
proc.kill();
process.exit(0);
