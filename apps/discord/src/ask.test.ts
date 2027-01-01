import { expect, test } from "bun:test";
import {
  askCardPayload,
  decisionFromCustomId,
  decideAskClick,
} from "./ask";

test("ask card has Allow Always Deny custom ids", () => {
  const body = askCardPayload("coder", "apply_patch", { path: "index.html" }, "a1");
  expect(body.content).toMatch(/@coder/);
  expect(body.content).toMatch(/apply_patch/);
  expect(body.content).toMatch(/index.html/);
  const ids = body.components[0]?.components.map((c) => c.custom_id);
  expect(ids).toEqual(["crew:allow:a1", "crew:always:a1", "crew:deny:a1"]);
});

test("a button carries the decision and the ask it belongs to", () => {
  expect(decisionFromCustomId("crew:allow:a1")).toEqual({ decision: "allow", askId: "a1" });
  expect(decisionFromCustomId("crew:always:a1")).toEqual({ decision: "always", askId: "a1" });
  expect(decisionFromCustomId("crew:deny:a2")).toEqual({ decision: "deny", askId: "a2" });
  expect(decisionFromCustomId("crew:allow")).toBeUndefined();
  expect(decisionFromCustomId("nope")).toBeUndefined();
});

test("ask click only the waking human may decide", () => {
  expect(
    decideAskClick({
      customId: "crew:allow:a1",
      clickerId: "222",
      authorId: "222",
    }),
  ).toEqual({ decision: "allow", askId: "a1" });
  expect(
    decideAskClick({
      customId: "crew:deny:a1",
      clickerId: "999",
      authorId: "222",
    }),
  ).toBeUndefined();
});
