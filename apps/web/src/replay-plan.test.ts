import { expect, test } from "bun:test";
import { clock, jobsIn, planJob } from "../public/office/replay-plan.js";

type Row = { type: string; ts: string; who?: string; botId?: string; text?: string };
const at = (seconds: number) => new Date(Date.UTC(2027, 0, 1, 9, 0, seconds)).toISOString();
const you = (text: string, s: number): Row => ({ type: "message", who: "you", text, ts: at(s) });
const bot = (type: string, s: number, text = ""): Row => ({ type, botId: "coder", text, ts: at(s) });

test("a job is one message of yours and everything it set off", () => {
  const rows = [you("one", 0), bot("tool", 1), bot("message", 2), you("two", 60), bot("message", 61)];
  expect(jobsIn(rows).map((job: Row[]) => job.length)).toEqual([3, 2]);
});

test("a chat between two people has no message of yours, and is one job", () => {
  expect(jobsIn([bot("message", 0), bot("message", 5)]).length).toBe(1);
  expect(jobsIn([])).toEqual([]);
});

test("steps keep their order, and a long wait becomes a short one", () => {
  const job = [you("go", 0), bot("start", 0), bot("tool", 1), bot("message", 600, "done")];
  const { steps, length, real } = planJob(job);
  expect(steps.map((s: { row: Row }) => s.row)).toEqual(job);
  const times = steps.map((s: { at: number }) => s.at);
  expect(times[0]).toBe(0);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  expect(length).toBeLessThan(15_000);
  expect(real).toBe(600_000);
});

test("a person who will still speak is not done when the turn ends", () => {
  const types = (job: Row[]) => planJob(job).steps.map((s: { row: Row }) => s.row.type);
  const other = { ...bot("message", 2), botId: "designer" };
  expect(types([bot("end", 1), other, bot("message", 3)])).toEqual(["message", "message"]);
  expect(types([bot("end", 1), other])).toEqual(["end", "message"]);
  expect(types([bot("end", 1), bot("start", 2), bot("message", 3)])).toEqual(["end", "start", "message"]);
});

test("slower work stays slower, and a long answer gets time to be read", () => {
  const wait = (seconds: number) => planJob([bot("tool", 0), bot("receipt", seconds)]).steps[1].at;
  expect(wait(30)).toBeGreaterThan(wait(0));
  const read = (text: string) => planJob([bot("message", 0, text)]).length;
  expect(read("x".repeat(150))).toBeGreaterThan(read("ok"));
  expect(read("x".repeat(9000))).toBe(read("x".repeat(5000)));
});

test("a row without a usable time does not break the plan", () => {
  const { length, real } = planJob([{ type: "message", ts: "" }, bot("message", 1)]);
  expect(Number.isFinite(length) && Number.isFinite(real)).toBe(true);
});

test("clock reads like a player", () => {
  expect([0, 7400, 65_000, 3_600_000].map(clock)).toEqual(["0:00", "0:07", "1:05", "60:00"]);
});
