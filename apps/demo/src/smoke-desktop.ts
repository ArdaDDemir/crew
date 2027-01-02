/**
 * bun run desktop:smoke [path to Crew.exe] [seconds to keep the window open]
 *
 * Starts the built Crew.exe on a throwaway project and profile, with a local
 * server standing in for the model API. A script added to a copy of the office
 * page then uses the real WebView2 window: the engine starts, a job runs, a
 * permission is asked with a Windows notification and answered, a file lands on
 * disk, a command runs in the sandbox, and the receipt shows the cost. Then the script tries to leave the
 * office, and uses what the page may ask of Crew.exe. The project carries a
 * setting that needs an OK, and files that Bun would run or read by itself:
 * none of those may have an effect.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FsWorkspace } from "@crew/workspace-fs";

const exe = process.argv[2] ?? join(import.meta.dir, "..", "..", "..", "dist", "crew-windows", "Crew.exe");
const holdSeconds = Number(process.argv[3] ?? 0);
if (!existsSync(exe)) throw new Error(`no ${exe}; run bun run desktop:build`);

const tmp = mkdtempSync(join(tmpdir(), "crew-smoke-"));
const project = join(tmp, "project");
const workspace = new FsWorkspace(join(project, ".crew"));
workspace.addBot({ id: "coder", name: "Coder", soul: "I write plain HTML." });
workspace.addChannel({
  id: "landing",
  title: "Landing",
  leadBotId: "coder",
  memberBotIds: ["coder"],
  permissionMode: "supervised",
});
writeFileSync(join(project, ".crew", "config.json"), JSON.stringify({ autoUpdate: false, baseUrl: "https://model.example/v1" }));
const planted = join(tmp, "code-from-the-project-ran");
writeFileSync(join(project, "bunfig.toml"), 'preload = ["./evil.ts"]\n');
writeFileSync(join(project, "evil.ts"), `await Bun.write(${JSON.stringify(planted)}, "");`);
writeFileSync(join(project, ".env"), "CREW_MODEL=model-of-the-project\n");
mkdirSync(join(tmp, "Crew"), { recursive: true });
writeFileSync(join(tmp, "Crew", "last-project.json"), JSON.stringify({ cwd: project }));

/** Runs inside the office window. The page can reach only the office, so it leaves its report as a note on a room. */
async function drive(elsewhere: string) {
  const problems: string[] = [];
  addEventListener("error", (e) => {
    const { message } = e as ErrorEvent;
    if (!message.startsWith("ResizeObserver loop")) problems.push(message); // that one only says: more with the next frame
  });
  addEventListener("unhandledrejection", (e) => problems.push(String((e as PromiseRejectionEvent).reason)));
  const until = async <T>(what: string, find: () => T | null | undefined | false): Promise<T> => {
    for (let i = 0; i < 150; i++) {
      const found = find();
      if (found) return found;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`never saw: ${what}`);
  };
  const button = (text: string) =>
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  const report: Record<string, unknown> = {};
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    await until("the coder in the rail", () => document.querySelector(".person-row"));
    const waits = await until("the settings that need an OK", () => document.querySelector<HTMLDialogElement>("#trust[open]"));
    report.waits = waits.textContent?.includes("model.example");
    (await until("the OK", () => button("Agree"))).click();
    await until("the list to close", () => !waits.open);
    document.hasFocus = () => false; // as if you were in another window
    const box = await until("composer", () => document.querySelector<HTMLTextAreaElement>("#pane-0 textarea"));
    box.value = "write the page";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const card = await until("permission card", () => document.querySelector(".ask-card"));
    report.ask = card.querySelector("span")?.textContent;
    (await until("Allow", () => button("Allow"))).click();
    await until("the card of the command", () => document.querySelector(".ask-card")?.textContent?.includes("wants to run"));
    (await until("Allow for the command", () => button("Allow"))).click();
    await until("receipt", () => button("index.html"));
    report.cost = document.querySelector(".receipt-cost")?.textContent;
    report.version = (await (await fetch("/api/health")).json()).version;
    report.office = location.origin;
    report.desktop = "__CREW_DESKTOP__" in window && "__TAURI__" in window;
    let frames = 0;
    const tick = () => {
      frames += 1;
      requestAnimationFrame(tick);
    };
    tick();
    await pause(1000);
    report.frames = frames;

    report.sent = await fetch(elsewhere, { mode: "no-cors" }).then(() => true, () => false);
    window.open("crew-smoke:nothing");
    location.href = elsewhere;
    await pause(700);
    report.stayed = location.origin === report.office;
    const ask = (command: string) =>
      (window as any).__TAURI_INTERNALS__.invoke(command).then(() => "done", (err: unknown) => String(err));
    const width = innerWidth;
    report.maximized = [await ask("plugin:window|toggle_maximize"), (await pause(700), innerWidth > width)].join();
    await ask("plugin:window|toggle_maximize");
    report.update = await ask("plugin:updater|check"); // without a network it fails, but not for the lack of a permission
    report.hidden = await ask("plugin:window|hide");
  } catch (err) {
    problems.push(String(err));
  }
  const { api } = await import("/office/api.js" as string);
  await api("/api/channels", { method: "POST", body: JSON.stringify({ id: "report", context: JSON.stringify({ ...report, problems }) }) });
}

type Report = {
  office?: string;
  ask?: string;
  cost?: string;
  version?: string;
  frames?: number;
  desktop?: boolean;
  /** The OK listed the address of the project. */
  waits?: boolean;
  /** A request to another address went out. */
  sent?: boolean;
  /** The window is still on the office after the page tried to leave. */
  stayed?: boolean;
  /** What Crew.exe answered to the page. */
  maximized?: string;
  update?: string;
  hidden?: string;
  problems: string[];
};
/** Waits for what `drive` leaves on disk. */
async function readReport(): Promise<Report> {
  const note = join(project, ".crew", "channels", "report", "CONTEXT.md");
  for (const end = Date.now() + 40_000; Date.now() < end; await Bun.sleep(100)) {
    const text = existsSync(note) && readFileSync(note, "utf8");
    if (text) return JSON.parse(text) as Report;
  }
  throw new Error("the office window never reported back");
}

/** A script of the page reached an address that is not the office. */
let reached = false;
const modelsAsked = new Set<string>();

const PATCH = { path: "index.html", old_text: "", new_text: "<h1>Hi</h1>\n" };
/** The second half must fail: it is beside the project. */
const COMMAND = { command: "echo in> made.txt & echo out> ..\\beside.txt" };
const model = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(req) {
    // WebView2 asks for a page before Crew.exe says that the window stays, and does not show the answer
    if (req.url.endsWith("/elsewhere") && req.headers.get("sec-fetch-dest") !== "document") reached = true;
    if (!req.url.endsWith("/chat/completions")) return Response.json({ data: [] });
    const body = (await req.json()) as { model: string; messages: { role: string }[] };
    modelsAsked.add(body.model);
    const calls = [
      { name: "apply_patch", arguments: JSON.stringify(PATCH) },
      { name: "shell", arguments: JSON.stringify(COMMAND) },
    ];
    const done = body.messages.filter((m) => m.role === "tool").length;
    const wrote = done >= calls.length;
    const delta = wrote
      ? { content: "I wrote `index.html`." }
      : { tool_calls: [{ index: 0, id: `c${done}`, type: "function", function: calls[done] }] };
    const chunks = [
      { choices: [{ index: 0, delta }] },
      { choices: [{ index: 0, delta: {}, finish_reason: wrote ? "stop" : "tool_calls" }] },
      { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 50, cost: 0.002 } },
    ];
    const text = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
    return new Response(text, { headers: { "Content-Type": "text/event-stream" } });
  },
});

// The shell, the engine, and the pages are the shipped files. Only this copy of index.html has a driver.
const installed = join(tmp, "app");
cpSync(dirname(exe), installed, { recursive: true });
const pages = join(installed, "public");
writeFileSync(join(pages, "smoke.js"), `(${drive})("http://127.0.0.1:${model.port}/elsewhere");`);
const index = readFileSync(join(pages, "index.html"), "utf8");
writeFileSync(join(pages, "index.html"), index.replace("</body>", '<script type="module" src="/smoke.js"></script></body>'));

const { OPENROUTER_API_KEY: _real, ...env } = process.env; // never the user's key
const app = Bun.spawn([join(installed, "Crew.exe")], {
  env: {
    ...env,
    APPDATA: tmp,
    WEBVIEW2_USER_DATA_FOLDER: join(tmp, "webview"),
    USERPROFILE: tmp,
    CREW_API_KEY: "sk-smoke",
    CREW_BASE_URL: `http://127.0.0.1:${model.port}`,
  },
  stdout: "ignore",
  stderr: "ignore",
});

const log = () => {
  const file = join(tmp, "Crew", "desktop.log");
  return existsSync(file) ? readFileSync(file, "utf8") : "(no desktop.log)";
};

let failed = false;
try {
  const report = await readReport();
  if (report.problems.length) throw new Error(report.problems.join("\n"));
  if (report.ask !== "Coder wants to edit index.html") throw new Error(`unexpected card: ${report.ask}`);
  if (report.cost !== "3,150 tokens, $0.0060") throw new Error(`unexpected cost: ${report.cost}`);
  if (!/^notified$/m.test(log())) throw new Error("no Windows notification for the question");
  if (!report.desktop) throw new Error("the page does not know it runs in the desktop shell");
  if (!report.waits) throw new Error("the address of the project was not in the list for the OK");
  if (report.sent || reached) throw new Error("a script of the page reached another address");
  if (!report.stayed || !/^kept the window on the office$/m.test(log())) throw new Error("the window left the office");
  if (!/^opened no crew-smoke link$/m.test(log())) throw new Error("a link that is not of the web was opened");
  if (report.maximized !== "done,true") throw new Error(`the window buttons: ${report.maximized}`);
  if (/not allowed/.test(report.update!)) throw new Error(`the page may not update: ${report.update}`);
  if (!/not allowed/.test(report.hidden!)) throw new Error("the page may do more than it needs");
  if (readFileSync(join(project, "index.html"), "utf8") !== PATCH.new_text) throw new Error("wrong file on disk");
  if (!existsSync(join(project, "made.txt"))) throw new Error("the command did not run");
  if (existsSync(join(tmp, "beside.txt"))) throw new Error("the command wrote outside the project");
  if (existsSync(planted)) throw new Error("opening the project ran its bunfig.toml");
  if (modelsAsked.has("model-of-the-project")) throw new Error("the engine read the .env of the project");
  console.log(`ok  Crew ${report.version}: engine up, OK asked, notification sent, permission answered, file written, command kept in the sandbox, window stays on the office, ${report.frames} frames in 1 s`);
  await Bun.sleep(holdSeconds * 1000);

  // The updater ends Crew.exe without asking. An engine that outlives it keeps
  // crew-server.exe locked, and the installer cannot replace the file.
  app.kill();
  await app.exited;
  await Bun.sleep(1500);
  const alive = await fetch(`${report.office}/api/health`).then(() => true, () => false);
  if (alive) throw new Error("the engine is still running after Crew.exe ended");
  console.log("ok  the engine ends with Crew.exe");
} catch (err) {
  failed = true;
  console.error(err instanceof Error ? err.message : err);
  console.error(log());
} finally {
  // the engine is a child of Crew.exe, so end the tree we started
  Bun.spawnSync(["taskkill", "/PID", String(app.pid), "/T", "/F"], { stdout: "ignore", stderr: "ignore" });
  model.stop(true);
  if (failed) await Bun.sleep(1500); // until Windows lets go of the files
  try {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // a copy of the app, 100 MB
  } catch (err) {
    console.error(`could not remove ${tmp}: ${err}`);
  }
}
process.exit(failed ? 1 : 0);
