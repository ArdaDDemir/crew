import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dir, "../.github/workflows");

test.each(readdirSync(dir))("%s runs fixed code and can only read the repository", (file) => {
  const text = readFileSync(join(dir, file), "utf8");
  const workflow = Bun.YAML.parse(text) as { permissions?: object; on: object; jobs: Record<string, { permissions?: object }> };
  expect(workflow.permissions).toEqual({ contents: "read" });
  expect(Object.values(workflow.jobs).filter((job) => job.permissions)).toEqual([]);
  expect(Object.keys(workflow.on)).not.toContain("pull_request_target"); // it runs with the rights of the owner
  // A tag can be moved to other code. The comment is for people and for Dependabot.
  for (const [, action] of text.matchAll(/uses: *(.+)/g)) expect(action).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  expect(text.match(/actions\/checkout@/g)?.length).toBe(text.match(/persist-credentials: false/g)?.length);
});
