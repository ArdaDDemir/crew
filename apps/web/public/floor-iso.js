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
  { x: 10, y: 5, dir: "side-l" },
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

/** What the office windows show at an hour of the day (0-23). */
export function skyFor(hour) {
  if (hour >= 8 && hour < 18) return { name: "day", top: "#8cc7e6", bottom: "#dff0f2", light: "rgba(255,240,190,0.20)" };
  if (hour === 6 || hour === 7 || (hour >= 18 && hour < 21)) {
    return { name: "dusk", top: "#5b6aa0", bottom: "#f0a26b", light: "rgba(255,170,100,0.17)" };
  }
  return { name: "night", top: "#0e1a33", bottom: "#27406b", light: "rgba(140,170,230,0.07)" };
}

// Doors along the back wall (y = -1 visually), one per other channel.
export function doorSlots(count) {
  const out = [];
  const start = Math.max(1, COLS - 2 - (count - 1) * 2);
  for (let i = 0; i < count; i++) out.push({ x: start + i * 2, y: 0 });
  return out;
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
