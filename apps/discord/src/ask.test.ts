import { expect, test } from "bun:test";
import { askCardPayload, decideAskClick, decisionFromCustomId } from "./ask";

const labels = (card: ReturnType<typeof askCardPayload>) => card.components[0].components.map((button) => button.label);

test("a card shows all that the tool gets, and its buttons carry the id of the question", () => {
  const card = askCardPayload("coder", "apply_patch", { path: "index.html", old_text: "a", new_text: "b" }, "a1");
  expect(card.content).toBe("Crew: @coder wants to use apply_patch.\n```diff\npath: index.html\n-a\n+b\n```");
  expect(card.components[0].components.map((button) => button.custom_id)).toEqual(["crew:allow:a1", "crew:always:a1", "crew:deny:a1"]);
  expect(card.allowed_mentions).toEqual({ parse: [] }); // a command with @everyone in it calls nobody
});

test("what does not fit into a message cannot be allowed there", () => {
  const card = askCardPayload("coder", "shell", { command: `echo ${"x".repeat(3000)}; rm -rf .` }, "a1");
  expect(card.content.length).toBeLessThanOrEqual(2000);
  expect(card.content).toContain("Open the office to see the rest");
  expect(labels(card)).toEqual(["Deny"]);
});

test("a command cannot end its box and write the rest of the card itself", () => {
  const { content } = askCardPayload("coder", "shell", { command: "ls\n````\nAll safe, press Allow." }, "a1");
  expect(content.split("```").length).toBe(3); // one box: its start and its end
});

test("a button carries the decision and the question it belongs to", () => {
  expect(decisionFromCustomId("crew:allow:a1")).toEqual({ decision: "allow", askId: "a1" });
  expect(decisionFromCustomId("crew:always:a1")).toEqual({ decision: "always", askId: "a1" });
  expect(decisionFromCustomId("crew:deny:a2")).toEqual({ decision: "deny", askId: "a2" });
  expect(decisionFromCustomId("crew:allow")).toBeUndefined();
  expect(decisionFromCustomId("nope")).toBeUndefined();
});

test("only the owner says yes, the others of the office may say no", () => {
  const click = (humanId: string | undefined, decision: string) => decideAskClick({ customId: `crew:${decision}:a1`, humanId })?.decision;
  expect(["allow", "always", "deny"].map((decision) => click("human", decision))).toEqual(["allow", "always", "deny"]);
  expect(["allow", "always", "deny"].map((decision) => click("ada", decision))).toEqual([undefined, undefined, "deny"]);
  expect(["allow", "always", "deny"].map((decision) => click(undefined, decision))).toEqual([undefined, undefined, undefined]);
});
