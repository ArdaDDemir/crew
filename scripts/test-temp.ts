/**
 * Loaded before every test (bunfig.toml). A run has one temporary folder, and it is gone afterwards.
 * The home folder is in there too: a test must never read your key or change your settings.
 */
import { afterAll } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "crew-test-"));
for (const name of ["TMPDIR", "TEMP", "TMP"]) process.env[name] = folder;

const home = join(folder, "home");
mkdirSync(home);
process.env.REAL_HOME = process.env.USERPROFILE ?? process.env.HOME;
for (const name of ["HOME", "USERPROFILE"]) process.env[name] = home;
for (const name of Object.keys(process.env)) if (/_(API_KEY|TOKEN)$/.test(name)) delete process.env[name];

afterAll(() => {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Windows keeps a file that is still open. That is no reason to fail the tests.
  }
});
