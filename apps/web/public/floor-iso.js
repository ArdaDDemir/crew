// Pure isometric floor math. No DOM, no canvas — bun-testable.

export const COLS = 13;
export const ROWS = 9;
export const TILE_W = 62;
export const TILE_H = 31;
export const ORIGIN_X = 40;
export const ORIGIN_Y = 46;

export function iso(x, y) {
  return {
    x: ORIGIN_X + (x - y) * (TILE_W / 2),
    y: ORIGIN_Y + (x + y) * (TILE_H / 2),
  };
}

export function screenToTile(px, py) {
  const dx = px - ORIGIN_X;
  const dy = py - ORIGIN_Y;
  const fx = (dy / (TILE_H / 2) + dx / (TILE_W / 2)) / 2;
  const fy = (dy / (TILE_H / 2) - dx / (TILE_W / 2)) / 2;
  return { x: Math.floor(fx), y: Math.floor(fy) };
}

export function inRoom(x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < COLS && y < ROWS;
}

// Desk arc: members sit in a row on the middle-left, facing down-right (toward camera).
export function deskSlot(i) {
  const x = 2 + (i % 5);
  const y = 4 + Math.floor(i / 5);
  return { x, y };
}

// Table slot inside the glass bay for the currently-active member (writing/typing).
export function tableSlot(i) {
  const spots = [
    { x: 9, y: 5 },
    { x: 10, y: 5 },
    { x: 9, y: 6 },
    { x: 10, y: 6 },
    { x: 9, y: 4 },
  ];
  return spots[i % spots.length];
}

export function youHome(_memberCount) {
  return { x: 3, y: 7 };
}

// The meeting table, in grid units.
export const TABLE = { x0: 5, y0: 4, x1: 10, y1: 6, height: 24 };

// Around the table first, then chairs along the walls. `dir` is where the person looks.
const SEATS = [
  { x: 5, y: 3, dir: "front" },
  { x: 8, y: 3, dir: "front" },
  { x: 4, y: 5, dir: "side-r" },
  { x: 7, y: 6, dir: "back" },
  { x: 10, y: 4, dir: "side-l" },
  { x: 9, y: 6, dir: "back" },
  { x: 11, y: 2, dir: "front" },
  { x: 1, y: 6, dir: "side-r" },
  { x: 4, y: 1, dir: "front" },
  { x: 11, y: 7, dir: "side-l" },
  { x: 5, y: 8, dir: "back" },
  { x: 7, y: 1, dir: "front" },
];

let overflow;
/** Any other free tile, nearest the camera first. */
function overflowSeats() {
  if (overflow) return overflow;
  const home = youHome(0);
  const taken = new Set([...SEATS, home].map((s) => `${s.x},${s.y}`));
  overflow = [];
  for (let y = ROWS - 1; y > 0; y--) {
    for (let x = COLS - 1; x >= 0; x--) {
      const table = x >= TABLE.x0 && x < TABLE.x1 && y >= TABLE.y0 && y < TABLE.y1;
      if (!table && !taken.has(`${x},${y}`)) overflow.push({ x, y, dir: "front" });
    }
  }
  return overflow;
}

export function seatSlot(i) {
  if (i < SEATS.length) return SEATS[i];
  const rest = overflowSeats();
  return rest[(i - SEATS.length) % rest.length];
}

/** Between the seats, where no screen hides it. */
export const DESK_LAMP = { x: TABLE.x0 + 2.9, y: TABLE.y0 + 0.72 };
export const LAPTOP_W = 0.64;

/**
 * Where a laptop stands: on the table, or on the knees of someone who has no place there.
 * `from` is where it starts along the hinge. `edge` is the side of the person.
 */
export function laptopSpot({ x, y, dir }, atTable = true) {
  const along = dir === "front" || dir === "back";
  const inward = dir === "front" || dir === "side-r" ? 1 : -1;
  const side = { front: TABLE.y0, back: TABLE.y1, "side-r": TABLE.x0, "side-l": TABLE.x1 }[dir];
  const edge = atTable ? side + inward * 0.14 : (along ? y : x) + 0.5 + inward * 0.1;
  return { along, inward, edge, hinge: edge + inward * 0.46, from: (along ? x : y) + 0.18, z: atTable ? TABLE.height : 19 };
}

/** Everything that stands on the table, as boxes in tiles, the far side first. */
export function tableThings(seats) {
  const round = (kind, i, { x, y }, r) => ({ kind, i, x, y, x0: x - r, y0: y - r, x1: x + r, y1: y + r });
  const things = [round("lamp", 0, DESK_LAMP, 0.2)];
  for (const [i, seat] of seats.entries()) {
    const { along, edge, hinge, from } = laptopSpot(seat);
    const [near, far] = [Math.min(edge, hinge), Math.max(edge, hinge)];
    const to = from + LAPTOP_W;
    things.push({ kind: "laptop", i, ...(along ? { x0: from, y0: near, x1: to, y1: far } : { x0: near, y0: from, x1: far, y1: to }) });
    const mug = {
      front: { x: seat.x + 1.02, y: TABLE.y0 + 0.28 },
      back: { x: seat.x + 0.05, y: TABLE.y1 - 0.5 },
      "side-r": { x: TABLE.x0 + 0.28, y: seat.y - 0.1 },
      "side-l": { x: TABLE.x1 - 0.26, y: seat.y + 1.02 },
    }[seat.dir];
    things.push(round("mug", i, mug, 0.1));
  }
  const depth = (t) => t.x0 + t.x1 + t.y0 + t.y1;
  return things.sort((a, b) => depth(a) - depth(b));
}

export function clampToRoom({ x, y }) {
  return { x: Math.min(COLS - 1, Math.max(0, x)), y: Math.min(ROWS - 1, Math.max(0, y)) };
}

/**
 * Places labels above their anchor (`x` centre, `y` bottom), in order. A label
 * that would cover an earlier one moves up, then down if the top is full.
 */
export function placeLabels(items, size) {
  const gap = 2;
  const placed = [];
  for (const { x, y, w, h } of items) {
    const left = Math.max(0, Math.min(size.width - w, x - w / 2));
    const clash = (top) =>
      placed.find((b) => left < b.x + b.w && left + w > b.x && top < b.y + b.h && top + h > b.y);
    const start = Math.max(0, y - h);
    let top = start;
    let hit = clash(top);
    while (hit && top >= 0) {
      top = hit.y - h - gap;
      hit = clash(top);
    }
    if (top < 0) {
      top = start;
      while ((hit = clash(top))) top = hit.y + hit.h + gap;
    }
    placed.push({ x: left, y: top, w, h });
  }
  return placed;
}

/**
 * The light at some hours of the day. `ambient` tints everything, `sun` comes through
 * the windows, and `lamps` says how much the lamps add. Between two hours it blends.
 */
const DAY = [
  { at: 0, top: [13, 24, 52], bottom: [38, 62, 104], ambient: [112, 122, 172], sun: [150, 178, 238], beam: 0.1, lamps: 1 },
  { at: 5, top: [24, 38, 78], bottom: [84, 92, 136], ambient: [124, 130, 174], sun: [170, 180, 230], beam: 0.1, lamps: 0.95 },
  { at: 7, top: [110, 136, 192], bottom: [248, 190, 146], ambient: [226, 204, 200], sun: [255, 196, 138], beam: 0.3, lamps: 0.5 },
  { at: 9, top: [120, 190, 228], bottom: [222, 241, 245], ambient: [255, 251, 244], sun: [255, 238, 196], beam: 0.3, lamps: 0.14 },
  { at: 16, top: [122, 188, 224], bottom: [230, 240, 236], ambient: [255, 249, 238], sun: [255, 234, 186], beam: 0.3, lamps: 0.14 },
  { at: 18.5, top: [96, 112, 178], bottom: [247, 158, 100], ambient: [238, 194, 168], sun: [255, 164, 96], beam: 0.34, lamps: 0.55 },
  { at: 20.5, top: [36, 48, 94], bottom: [142, 94, 122], ambient: [150, 138, 176], sun: [190, 150, 190], beam: 0.12, lamps: 0.92 },
  { at: 22, top: [13, 24, 52], bottom: [38, 62, 104], ambient: [112, 122, 172], sun: [150, 178, 238], beam: 0.1, lamps: 1 },
];

/** @returns {{ top: number[], bottom: number[], ambient: number[], sun: number[], beam: number, lamps: number, night: boolean }} */
export function lightFor(hour) {
  const next = DAY.find((d) => d.at > hour) ?? { ...DAY[0], at: 24 };
  const from = DAY.findLast((d) => d.at <= hour);
  const k = (hour - from.at) / (next.at - from.at);
  const mix = (a, b) => (Array.isArray(a) ? a.map((v, i) => Math.round(mix(v, b[i]))) : a + (b - a) * k);
  const of = (key) => mix(from[key], next[key]);
  return {
    top: of("top"),
    bottom: of("bottom"),
    ambient: of("ambient"),
    sun: of("sun"),
    beam: of("beam"),
    lamps: of("lamps"),
    night: hour >= 20 || hour < 6,
  };
}

// Doors along the back wall (y = -1 visually), one per other channel.
export function doorSlots(count) {
  const out = [];
  const start = Math.max(1, COLS - 2 - (count - 1) * 2);
  for (let i = 0; i < count; i++) out.push({ x: start + i * 2, y: 0 });
  return out;
}

/** Where the sign hangs on the back wall: between the shelf and the first door. Null if there is no room. */
export function boardSpan(doors) {
  const from = 3.5;
  const to = Math.min(7.4, ...doors.map((d) => d.x - 0.4));
  return to - from >= 1.8 ? { from, to } : null;
}

/** @param {{ members: any[], furniture?: any[], doors?: any[] }} room */
export function buildBlocked({ members, furniture, doors }) {
  const blocked = new Set();
  for (const m of members) {
    if (m.desk) blocked.add(`${m.desk.x},${m.desk.y}`);
    if (m.seat) blocked.add(`${m.seat.x},${m.seat.y}`);
  }
  for (const f of furniture ?? []) blocked.add(`${f.x},${f.y}`);
  for (const d of doors ?? []) blocked.add(`${d.x},${d.y}`);
  return blocked;
}

export function findPath(start, goal, blocked) {
  const sk = `${start.x},${start.y}`;
  const gk = `${goal.x},${goal.y}`;
  if (sk === gk) return [start];
  if (!inRoom(goal.x, goal.y)) return null;
  const prev = new Map([[sk, null]]);
  const queue = [start];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const ck = `${cur.x},${cur.y}`;
    if (ck === gk) break;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = `${nx},${ny}`;
      if (!inRoom(nx, ny) || prev.has(nk)) continue;
      if (nk !== gk && blocked.has(nk)) continue;
      prev.set(nk, ck);
      queue.push({ x: nx, y: ny });
    }
  }
  if (!prev.has(gk)) return null;
  const path = [];
  let k = gk;
  while (k) {
    const [x, y] = k.split(",").map(Number);
    path.push({ x, y });
    k = prev.get(k);
  }
  return path.reverse();
}

// Keep the desk row stable when members change: sorted by id, not arrival order.
export function assignDesks(memberIds) {
  return [...memberIds].sort().map((id, i) => ({ id, desk: deskSlot(i) }));
}

export function clampZoom(z) {
  return Math.min(2.4, Math.max(0.35, z));
}

export function walkDuration(tiles) {
  return Math.max(160, tiles * 130);
}
