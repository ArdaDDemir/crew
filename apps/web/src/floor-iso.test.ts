import { expect, test } from "bun:test";
import {
  boardSpan,
  assignDesks,
  buildBlocked,
  deskSlot,
  doorSlots,
  findPath,
  clampToRoom,
  inRoom,
  iso,
  placeLabels,
  ROWS,
  COLS,
  screenToTile,
  seatSlot,
  tableThings,
  lightFor,
  TABLE,
  tableSlot,
  youHome,
} from "../public/floor-iso.js";
import { sconces } from "../public/floor-room.js";

test("iso projection and inverse pick roundtrip on tile centers", () => {
  for (const [x, y] of [
    [0, 0],
    [5, 3],
    [12, 8],
  ] as const) {
    const s = iso(x, y);
    const t = screenToTile(s.x + 0, s.y + 8); // +half tile height = tile center
    expect(t.x).toBe(x);
    expect(t.y).toBe(y);
  }
});

test("inRoom bounds the grid", () => {
  expect(inRoom(0, 0)).toBe(true);
  expect(inRoom(12, 8)).toBe(true);
  expect(inRoom(13, 8)).toBe(false);
  expect(inRoom(-1, 2)).toBe(false);
});

test("desk slots are unique per member index", () => {
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    const s = deskSlot(i);
    const key = `${s.x},${s.y}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
  }
});

test("table slots stay inside the glass bay and do not collide with desks", () => {
  const desks = new Set();
  for (let i = 0; i < 10; i++) desks.add(`${deskSlot(i).x},${deskSlot(i).y}`);
  for (let i = 0; i < 5; i++) {
    const s = tableSlot(i)!;
    expect(desks.has(`${s.x},${s.y}`)).toBe(false);
    expect(s.x).toBeGreaterThan(6);
  }
});

test("door slots stay on the back row and do not overlap", () => {
  const slots = doorSlots(4);
  expect(slots.length).toBe(4);
  const seen = new Set();
  for (const s of slots) {
    expect(s.y).toBe(0);
    expect(seen.has(s.x)).toBe(false);
    seen.add(s.x);
  }
});

test("findPath walks around desks to reach the goal", () => {
  const members = assignDesks(["a", "b", "c"]).map((row) => ({ ...row }));
  const blocked = buildBlocked({ members: members.map((m) => ({ desk: m.desk })) });
  const path = findPath({ x: 5, y: 1 }, { x: 1, y: 6 }, blocked);
  if (!path) throw new Error("no path");
  expect(path[0]).toEqual({ x: 5, y: 1 });
  expect(path.at(-1)).toEqual({ x: 1, y: 6 });
  for (const step of path) {
    expect(blocked.has(`${step.x},${step.y}`)).toBe(false);
  }
});

test("findPath returns null for an unreachable or out-of-room goal", () => {
  const blocked = buildBlocked({ members: [], furniture: [{ x: 1, y: 0 }, { x: 0, y: 1 }], doors: [{ x: 2, y: 0 }] });
  const cornered = { x: 0, y: 0 };
  expect(findPath(cornered, { x: 50, y: 50 }, blocked)).toBeNull();
  expect(findPath(cornered, { x: 0, y: 0 }, blocked)).toEqual([cornered]);
});

test("assignDesks is stable across member order", () => {
  const a = assignDesks(["b", "a"]);
  const b = assignDesks(["a", "b"]);
  expect(a.map((r) => r.id)).toEqual(["a", "b"]);
  expect(a.map((r) => r.desk.x)).toEqual(b.map((r) => r.desk.x));
});

const onTable = (p: { x: number; y: number }) =>
  p.x >= TABLE.x0 && p.x < TABLE.x1 && p.y >= TABLE.y0 && p.y < TABLE.y1;

test("every person gets their own seat, off the table and off the door row", () => {
  const seen = new Set([`${youHome(4).x},${youHome(4).y}`]);
  for (let i = 0; i < 40; i++) {
    const seat = seatSlot(i);
    const key = `${seat.x},${seat.y}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    expect(inRoom(seat.x, seat.y)).toBe(true);
    expect(onTable(seat)).toBe(false);
    expect(seat.y).toBeGreaterThan(0);
  }
});

test("the first six sit around the table, far enough apart to tell them apart", () => {
  const spots = [0, 1, 2, 3, 4, 5].map((i) => iso(seatSlot(i).x, seatSlot(i).y));
  for (const [i, a] of spots.entries()) {
    for (const b of spots.slice(i + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(50);
    }
  }
});

test("furniture saved outside the grid is pulled back into the room", () => {
  expect(clampToRoom({ x: 15, y: 7 })).toEqual({ x: COLS - 1, y: 7 });
  expect(clampToRoom({ x: -2, y: 99 })).toEqual({ x: 0, y: ROWS - 1 });
});

test("labels never overlap and stay inside the canvas", () => {
  const size = { width: 300, height: 200 };
  const items = [
    { x: 100, y: 120, w: 90, h: 16 },
    { x: 110, y: 122, w: 90, h: 16 },
    { x: 120, y: 118, w: 120, h: 30 },
    { x: 2, y: 120, w: 60, h: 16 },
    { x: 299, y: 5, w: 60, h: 16 },
  ];
  const boxes = placeLabels(items, size);
  expect(boxes.length).toBe(items.length);
  for (const [i, a] of boxes.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + a.w).toBeLessThanOrEqual(size.width);
    for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      expect(apart).toBe(true);
    }
  }
});

test("the room is bright by day and lit by its lamps at night", () => {
  const sum = (rgb: number[]) => rgb.reduce((a, b) => a + b, 0);
  const [noon, evening, night] = [lightFor(12), lightFor(19), lightFor(23)];
  expect(sum(noon.ambient)).toBeGreaterThan(sum(evening.ambient));
  expect(sum(evening.ambient)).toBeGreaterThan(sum(night.ambient));
  expect(night.lamps).toBeGreaterThan(evening.lamps);
  expect(evening.lamps).toBeGreaterThan(noon.lamps);
  expect([noon.night, night.night, lightFor(3).night]).toEqual([false, true, true]);
});

test("the light changes without a jump, also at midnight", () => {
  for (let m = 0; m < 24 * 60; m += 5) {
    const [a, b] = [lightFor(m / 60), lightFor(((m + 5) % (24 * 60)) / 60)];
    for (let i = 0; i < 3; i += 1) expect(Math.abs(a.ambient[i]! - b.ambient[i]!)).toBeLessThan(8);
    expect(Math.abs(a.lamps - b.lamps)).toBeLessThan(0.05);
  }
});

test("the sign never hangs behind a door", () => {
  for (let count = 0; count <= 6; count += 1) {
    const doors = doorSlots(count);
    const sign = boardSpan(doors);
    if (sign) for (const door of doors) expect(sign.to).toBeLessThan(door.x);
  }
  expect(boardSpan(doorSlots(0))).toEqual({ from: 3.5, to: 7.4 });
  expect(boardSpan(doorSlots(5))).toBeNull();
});

test("what stands on the table stays on it, and nothing stands in anything else", () => {
  const things = tableThings([0, 1, 2, 3, 4, 5].map(seatSlot));
  expect(things.length).toBe(13); // a laptop and a mug each, and the lamp
  for (const a of things) {
    expect(a.x0 >= TABLE.x0 && a.x1 <= TABLE.x1 && a.y0 >= TABLE.y0 && a.y1 <= TABLE.y1).toBe(true);
    for (const b of things) {
      if (a !== b) expect({ a, b, overlap: a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 }).toMatchObject({ overlap: false });
    }
  }
});

test("wall lamps hang clear of every door and of the sign", () => {
  for (let n = 0; n <= 6; n++) {
    const doors = doorSlots(n);
    const sign = boardSpan(doors);
    const onBackWall = sconces(doors).filter((s) => s.wall === "back");
    expect(onBackWall.length).toBeGreaterThan(1);
    for (const { t } of onBackWall) {
      for (const door of doors) expect(Math.abs(door.x + 0.5 - t)).toBeGreaterThan(0.8);
      if (sign) expect(t < sign.from || t > sign.to).toBe(true);
    }
  }
});
