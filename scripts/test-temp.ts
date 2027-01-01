/** Loaded before every test (bunfig.toml). A run has one temporary folder, and it is gone afterwards. */
import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "crew-test-"));
for (const name of ["TMPDIR", "TEMP", "TMP"]) process.env[name] = folder;

afterAll(() => {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Windows keeps a file that is still open. That is no reason to fail the tests.
  }
});
