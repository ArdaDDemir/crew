import { expect, test } from "bun:test";
import { homedir, tmpdir } from "node:os";
import { defaultHome } from "../apps/web/src/config";

test("a test has a home folder of its own, so it cannot read your key or change your settings", () => {
  expect(defaultHome()).toStartWith(tmpdir());
  expect(homedir()).toStartWith(tmpdir());
});
