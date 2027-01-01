import { expect, test } from "bun:test";
import { foldersIn } from "./folders";

test("folders come in name order, whatever order the disk gives", () => {
  const entry = (name: string, folder = true) => ({ name, isDirectory: () => folder });
  const disk = () => [entry("ops"), entry("notes.md", false), entry("landing"), entry("api")];
  expect(foldersIn("rooms", disk)).toEqual(["api", "landing", "ops"]);
});

test("a missing folder has none", () => {
  expect(foldersIn("/no/such/folder")).toEqual([]);
});
