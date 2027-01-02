import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("the engine does not end when nobody reads what it prints: Crew.exe stops after the link", async () => {
  const free = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = free;
  await free.stop(true);
  const cwd = mkdtempSync(join(tmpdir(), "crew-engine-"));
  const engine = spawn(process.execPath, [join(import.meta.dir, "server.ts"), "--cwd", cwd, "--port", String(port)], {
    env: process.env,
    stdio: ["ignore", "pipe", "ignore"],
  });
  engine.stdout.destroy();
  const answers = () => fetch(`http://127.0.0.1:${port}/api/health`).then((res) => res.ok, () => false);
  try {
    for (let i = 0; i < 100 && !(await answers()); i++) await Bun.sleep(50);
    await Bun.sleep(300); // it listens first, and prints then
    expect(await answers()).toBe(true);
  } finally {
    engine.kill();
  }
});
