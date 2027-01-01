import { expect, test } from "bun:test";
import { lookOf } from "../public/floor-people.js";
import { parseLook, type Look } from "./looks";

test("someone who never chose a look always gets the same one", () => {
  expect(lookOf("coder")).toEqual(lookOf("coder"));
});

test("a default look is one that the server accepts", () => {
  for (const id of ["lead", "coder", "a", "someone-with-a-long-id"]) {
    expect(parseLook(lookOf(id))).toMatchObject(lookOf(id) as Look);
  }
});

test("the usual team does not look alike", () => {
  const team = ["lead", "coder", "designer", "tester", "researcher", "writer", "reviewer", "ops"].map((id) => lookOf(id));
  expect(new Set(team.map((look) => JSON.stringify(look))).size).toBe(team.length);
  expect(new Set(team.slice(0, 4).map((look) => look.hair)).size).toBe(4);
  expect(new Set(team.slice(0, 4).map((look) => look.top)).size).toBe(4);
});
