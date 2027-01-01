import { expect, test } from "bun:test";
import { askText, visible, visibleArgs } from "./ask-text";

test("characters that can hide a part of a text show their number", () => {
  // turns the text around, deletes the line in a terminal, goes back to its start, has no width
  expect(visible("a\u202eb \u001b[2Kc \rd \u200be")).toBe("a\\u202eb \\u001b[2Kc \\u000dd \\u200be");
  expect(visible("one\r\n\ttwo\n")).toBe("one\n\ttwo\n");
  expect(visible("ığ 漢字 é 🚀")).toBe("ığ 漢字 é 🚀");
});

test("they show in every part of what a tool gets", () => {
  expect(visibleArgs({ command: "a\u202eb", "x\u200b": [{ deep: "\u001b" }], n: 1, none: null })).toEqual({
    command: "a\\u202eb",
    "x\\u200b": [{ deep: "\\u001b" }],
    n: 1,
    none: null,
  });
});

test("a question is about all that the tool gets, however long", () => {
  const long = `echo ${"x".repeat(5000)}; rm -rf .`;
  expect(askText("shell", { command: long })).toBe(`command: ${long}`);
  expect(askText("apply_patch", { path: "a.txt", old_text: "one\ntwo", new_text: "1" })).toBe("path: a.txt\n-one\n-two\n+1");
  expect(askText("mcp_docs_write", { title: "x\u202e", deep: { force: true } })).toBe('title: x\\u202e\ndeep: {"force":true}');
});
