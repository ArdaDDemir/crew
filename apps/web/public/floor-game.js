// Crew office floor: an isometric cutaway of one room, drawn on a canvas (ADR-0063).
// Rendering and input only. Layout, pathing, and label placement live in floor-iso.js.

import {
  COLS,
  ROWS,
  TABLE,
  TILE_W,
  TILE_H,
  buildBlocked,
  clampZoom,
  doorSlots,
  findPath,
  inRoom,
  iso,
  placeLabels,
  screenToTile,
  seatSlot,
  skyFor,
  walkDuration,
  youHome,
} from "./floor-iso.js";

const SKINS = {
  light: { base: "#f6cba0", shade: "#dba878" },
  mid: { base: "#d19a6a", shade: "#b07a48" },
  dark: { base: "#9a6642", shade: "#7a4c2e" },
};
const HAIR = {
  short: { base: "#4a382c", shade: "#33261d" },
  ponytail: { base: "#8a5d36", shade: "#6a4526" },
  buzz: { base: "#3a302a", shade: "#2a221d" },
  curly: { base: "#2c2420", shade: "#1c1613" },
  none: null,
};
const TOPS = {
  hoodie: { base: "#5b84c2", shade: "#45679b", mark: "#dfe8f5" },
  tee: { base: "#d8e0e8", shade: "#b3bfca", mark: "#b3bfca" },
  polo: { base: "#6aa668", shade: "#4f8350", mark: "#e8f2e4" },
  sweater: { base: "#b5737c", shade: "#93575f", mark: "#e9c9a0" },
};

// The room, lit by brass lamps. It shares its greens with the interface around it.
const ROOM = {
  planks: ["#c4915a", "#bb8750", "#cc9a63", "#b6824c"],
  seam: "rgba(84,48,22,0.34)",
  slabLeft: "#7a4f2c",
  slabRight: "#5e3b20",
  backWall: "#5b8a74",
  sideWall: "#477262",
  backWood: "#8d623b",
  sideWood: "#744e2d",
  cap: "#86ad98",
  trim: "#e6d6ad",
  brass: "#e6b656",
  wood: { top: "#94643b", left: "#7a4f2c", right: "#5e3b20" },
  darkWood: { top: "#6e4727", left: "#57371e", right: "#432915" },
};

const POSE_COLORS = { thinking: "#c3a3ef", working: "#7cc4f2", writing: "#f2c46b" };
const WALL_H = 98;
const SLAB = 12;
const DOOR = { w: 36, h: 66 };
/** The fixed bookshelf stands on these tiles. */
const DECOR_TILES = [
  { x: 1, y: 0 },
  { x: 2, y: 0 },
];

const SPRITE_W = 16;
const SPRITE_H = 24;
const SPRITE_PX = 4;
/** World size of one sprite cell. */
const CELL = 2.7;
const HEAD_TOP = SPRITE_H * CELL - 8;

const LABEL_FONT = '600 11px "IBM Plex Sans", system-ui, sans-serif';
const BUBBLE_FONT = '500 12px "IBM Plex Sans", system-ui, sans-serif';

function lookColors(look) {
  const l = look || {};
  return {
    skin: SKINS[l.skin] || SKINS.mid,
    hair: l.hair === "none" ? null : HAIR[l.hair] || HAIR.short,
    top: TOPS[l.top] || TOPS.tee,
  };
}

function hash01(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hashFrame(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Grid position plus height, in world pixels. */
function at3(x, y, z = 0) {
  const p = iso(x, y);
  return { x: p.x, y: p.y - z };
}

/** The middle of a tile: where things and people stand. */
const spot = (tile) => iso(tile.x + 0.5, tile.y + 0.5);

function poly(g, points, fill) {
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** An isometric box. Only the three faces the camera sees. */
function box(g, x0, y0, x1, y1, z0, z1, { top, left, right }) {
  poly(g, [at3(x0, y1, z1), at3(x1, y1, z1), at3(x1, y1, z0), at3(x0, y1, z0)], left);
  poly(g, [at3(x1, y1, z1), at3(x1, y0, z1), at3(x1, y0, z0), at3(x1, y1, z0)], right);
  poly(g, [at3(x0, y0, z1), at3(x1, y0, z1), at3(x1, y1, z1), at3(x0, y1, z1)], top);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** Draws in a wall's own plane. Local x runs along the wall, local y runs down. */
function onWall(g, wall, tile, z, draw) {
  const p = wall === "back" ? at3(tile, 0, z) : at3(0, tile, z);
  g.save();
  g.transform(1, wall === "back" ? 0.5 : -0.5, 0, 1, p.x, p.y);
  draw(g);
  g.restore();
}

function drawShadow(g, x, y, w) {
  g.fillStyle = "rgba(40,20,8,0.30)";
  g.beginPath();
  g.ellipse(x, y, w, w * 0.5, 0, 0, Math.PI * 2);
  g.fill();
}

function glow(g, x, y, r, rgb, alpha) {
  const fill = g.createRadialGradient(x, y, 0, x, y, r);
  fill.addColorStop(0, `rgba(${rgb},${alpha})`);
  fill.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fill;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------- the room ----------

function drawFloorSlab(g) {
  poly(g, [at3(0, ROWS), at3(COLS, ROWS), at3(COLS, ROWS, -SLAB), at3(0, ROWS, -SLAB)], ROOM.slabLeft);
  poly(g, [at3(COLS, ROWS), at3(COLS, 0), at3(COLS, 0, -SLAB), at3(COLS, ROWS, -SLAB)], ROOM.slabRight);
  // long boards, two to a tile, with staggered joints
  for (let row = 0; row < ROWS * 2; row++) {
    const y0 = row / 2;
    let x = 0;
    let n = 0;
    while (x < COLS) {
      const len = n === 0 ? 1 + Math.floor(hash01(row, 7) * 3) : 3 + Math.floor(hash01(row, n) * 3);
      const end = Math.min(COLS, x + len);
      const shade = ROOM.planks[Math.floor(hash01(row * 3 + 1, n * 5 + 2) * ROOM.planks.length)];
      poly(g, [at3(x, y0), at3(end, y0), at3(end, y0 + 0.5), at3(x, y0 + 0.5)], shade);
      g.strokeStyle = ROOM.seam;
      g.lineWidth = 0.8;
      g.beginPath();
      const a = at3(x, y0 + 0.5);
      const b = at3(end, y0 + 0.5);
      const c = at3(end, y0);
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(c.x, c.y);
      g.stroke();
      x = end;
      n += 1;
    }
  }
}

function drawRug(g, x0, y0, x1, y1, main, border) {
  const inset = (d) => [at3(x0 + d, y0 + d), at3(x1 - d, y0 + d), at3(x1 - d, y1 - d), at3(x0 + d, y1 - d)];
  poly(g, inset(0), main);
  poly(g, inset(0.14), border);
  poly(g, inset(0.24), main);
}

function drawWalls(g) {
  const T = 0.28; // thickness, in tiles
  const faces = [
    ["back", ROOM.backWall, ROOM.backWood, COLS],
    ["side", ROOM.sideWall, ROOM.sideWood, ROWS],
  ];
  for (const [wall, paint, wood, len] of faces) {
    const p = (t, z) => (wall === "back" ? at3(t, 0, z) : at3(0, t, z));
    const band = (z0, z1, fill) => poly(g, [p(0, z1), p(len, z1), p(len, z0), p(0, z0)], fill);
    band(0, WALL_H, paint);
    band(0, 30, wood);
    band(30, 33, ROOM.trim);
    band(0, 5, ROOM.darkWood.right);
    g.strokeStyle = "rgba(40,22,10,0.28)";
    g.lineWidth = 1;
    for (let t = 1; t < len; t++) {
      g.beginPath();
      g.moveTo(p(t, 29).x, p(t, 29).y);
      g.lineTo(p(t, 5).x, p(t, 5).y);
      g.stroke();
    }
  }
  // the cut edge on top, and the two ends
  poly(
    g,
    [at3(0, 0, WALL_H), at3(COLS, 0, WALL_H), at3(COLS, -T, WALL_H), at3(-T, -T, WALL_H), at3(-T, ROWS, WALL_H), at3(0, ROWS, WALL_H)],
    ROOM.cap,
  );
  poly(g, [at3(COLS, 0, WALL_H), at3(COLS, -T, WALL_H), at3(COLS, -T, -SLAB), at3(COLS, 0, -SLAB)], "#3a5f51");
  poly(g, [at3(0, ROWS, WALL_H), at3(-T, ROWS, WALL_H), at3(-T, ROWS, -SLAB), at3(0, ROWS, -SLAB)], "#4f7d69");
  // shade where the walls meet the floor
  poly(g, [at3(0, 0), at3(COLS, 0), at3(COLS, 0.35), at3(0.35, 0.35), at3(0.35, ROWS), at3(0, ROWS)], "rgba(50,26,10,0.22)");
}

function drawWindow(g, tile, sky) {
  const w = 62;
  const h = 46;
  onWall(g, "side", tile, 88, () => {
    g.fillStyle = ROOM.trim;
    g.fillRect(-3, -3, w + 6, h + 6);
    const fill = g.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, sky.top);
    fill.addColorStop(1, sky.bottom);
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
    if (sky.name === "night") {
      g.fillStyle = "#f5ecd0";
      for (const [x, y] of [[9, 8], [22, 17], [41, 7], [52, 20], [30, 29]]) g.fillRect(x, y, 1.6, 1.6);
    } else {
      g.fillStyle = "rgba(255,255,255,0.75)";
      for (const [x, y, len] of [[8, 13, 16], [12, 10, 9], [37, 24, 18], [42, 21, 9]]) g.fillRect(x, y, len, 3.5);
    }
    g.fillStyle = ROOM.trim;
    g.fillRect(w / 2 - 1.5, 0, 3, h);
    g.fillRect(0, h / 2 - 1.5, w, 3);
  });
}

function drawSunlight(g, tile, sky) {
  // the window's shape, thrown across the floor
  poly(g, [at3(0.3, tile - 1.9), at3(0.3, tile - 0.1), at3(4.2, tile + 1.1), at3(4.2, tile - 0.7)], sky.light);
}

function drawBoard(g, label) {
  onWall(g, "back", 3.6, 90, () => {
    const w = 118;
    const h = 48;
    g.fillStyle = ROOM.wood.top;
    g.fillRect(-3, -3, w + 6, h + 6);
    g.fillStyle = "#f4f1e6";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#24463a";
    g.textAlign = "left";
    let size = 22;
    do {
      g.font = `700 ${size}px "Bricolage Grotesque", sans-serif`;
      size -= 1;
    } while (g.measureText(label).width > w - 16 && size > 7);
    g.fillText(label, 8, 24);
    for (const [color, y, len] of [["#c8574a", 31, 62], ["#4f7fb8", 38, 88]]) {
      g.fillStyle = color;
      g.fillRect(8, y, len, 2.4);
    }
    g.fillStyle = ROOM.darkWood.top;
    g.fillRect(0, h + 3, w, 3);
  });
}

function drawClock(g, hour) {
  onWall(g, "back", 8.1, 80, () => {
    g.fillStyle = ROOM.brass;
    g.beginPath();
    g.arc(0, 0, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#f4f1e6";
    g.beginPath();
    g.arc(0, 0, 9.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#24332c";
    g.lineWidth = 1.8;
    const hand = (turn, len) => {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.sin(turn * Math.PI * 2) * len, -Math.cos(turn * Math.PI * 2) * len);
      g.stroke();
    };
    hand(hour / 12, 5);
    hand(hour % 1, 7.5);
  });
}

function drawDoor(g, slot, hover) {
  onWall(g, "back", slot.x + 0.5, DOOR.h, () => {
    const { w, h } = DOOR;
    g.translate(-w / 2, 0);
    g.fillStyle = hover ? ROOM.brass : ROOM.trim;
    g.fillRect(-3, -3, w + 6, h + 3);
    g.fillStyle = hover ? "#8a5c35" : "#6f4828";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,225,170,0.14)";
    g.fillRect(5, 6, w - 10, 22);
    g.fillRect(5, 34, w - 10, 24);
    g.fillStyle = ROOM.brass;
    g.beginPath();
    g.arc(w - 5, 33, 2.2, 0, Math.PI * 2);
    g.fill();
  });
}

const BOOKS = ["#c8574a", "#4f7fb8", "#e6b656", "#7fb08a", "#b5737c", "#e9dfc4"];

function drawShelf(g, x0, y0, x1, height) {
  const y1 = y0 + 0.5;
  drawShadow(g, at3((x0 + x1) / 2, y1).x, at3((x0 + x1) / 2, y1).y, 22);
  box(g, x0, y0, x1, y1, 0, height, ROOM.darkWood);
  const width = (x1 - x0) * (TILE_W / 2);
  const rows = Math.floor((height - 4) / 17);
  const p = at3(x0, y1, height);
  g.save();
  g.transform(1, 0.5, 0, 1, p.x, p.y);
  for (let r = 0; r < rows; r++) {
    const top = 4 + r * 17;
    g.fillStyle = "#2c1a0c";
    g.fillRect(3, top, width - 6, 14);
    let x = 4;
    let n = 0;
    while (x < width - 8) {
      const pick = hash01(r * 7 + 3, n * 11 + Math.round(x0 * 5));
      const bw = 3 + Math.floor(pick * 3);
      const bh = 9 + Math.floor(pick * 40) % 5;
      if (pick > 0.12) {
        g.fillStyle = BOOKS[Math.floor(pick * 97) % BOOKS.length];
        g.fillRect(x, top + 14 - bh, bw, bh);
      }
      x += bw + 0.6;
      n += 1;
    }
  }
  g.restore();
}

function drawPlant(g, x, y, s = 1) {
  drawShadow(g, x, y, 13 * s);
  g.fillStyle = "#c98a5a";
  g.beginPath();
  g.moveTo(x - 9 * s, y - 15 * s);
  g.lineTo(x + 9 * s, y - 15 * s);
  g.lineTo(x + 6.5 * s, y + 2 * s);
  g.lineTo(x - 6.5 * s, y + 2 * s);
  g.closePath();
  g.fill();
  g.fillStyle = "#a86f43";
  g.fillRect(x - 10 * s, y - 17 * s, 20 * s, 4 * s);
  const leaf = (turn, len, color) => {
    g.save();
    g.translate(x, y - 17 * s);
    g.rotate(turn);
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(0, (-len / 2) * s, 5 * s, (len / 2) * s, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  leaf(-1.0, 25, "#3b7a52");
  leaf(1.0, 25, "#3b7a52");
  leaf(-0.5, 32, "#4d9465");
  leaf(0.55, 31, "#4d9465");
  leaf(0.02, 37, "#63ad79");
}

function drawLamp(g, x, y) {
  drawShadow(g, x, y, 11);
  g.fillStyle = ROOM.brass;
  g.fillRect(x - 1.5, y - 56, 3, 56);
  g.beginPath();
  g.ellipse(x, y, 8, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f7e5b4";
  g.beginPath();
  g.moveTo(x - 7, y - 72);
  g.lineTo(x + 7, y - 72);
  g.lineTo(x + 13, y - 54);
  g.lineTo(x - 13, y - 54);
  g.closePath();
  g.fill();
  glow(g, x, y - 58, 52, "255,221,150", 0.34);
}

function drawSofa(g, tile) {
  const { x, y } = tile;
  const cloth = { top: "#a4524a", left: "#8a4039", right: "#6f312b" };
  const back = { top: "#b25c53", left: "#96473f", right: "#7a3730" };
  drawShadow(g, spot(tile).x, spot(tile).y + 6, 30);
  box(g, x + 0.05, y - 0.35, x + 0.35, y + 1.35, 0, 30, back);
  box(g, x + 0.3, y - 0.35, x + 1, y - 0.1, 0, 21, back);
  box(g, x + 0.3, y - 0.1, x + 1, y + 1.1, 0, 14, cloth);
  box(g, x + 0.3, y + 1.1, x + 1, y + 1.35, 0, 21, back);
}

function drawFurniture(g, item) {
  const p = spot(item);
  if (item.kind === "rug") {
    drawRug(g, item.x - 0.5, item.y - 0.4, item.x + 1.5, item.y + 1.4, "#3c6f8a", "#e9dfc4");
  } else if (item.kind === "plant") {
    drawPlant(g, p.x, p.y + 4);
  } else if (item.kind === "lamp") {
    drawLamp(g, p.x, p.y);
  } else if (item.kind === "sofa") {
    drawSofa(g, item);
  } else if (item.kind === "shelf") {
    drawShelf(g, item.x + 0.05, item.y + 0.1, item.x + 0.95, 56);
  }
}

function drawDeskLamp(g, x, y) {
  const p = at3(x, y, TABLE.height);
  g.fillStyle = ROOM.brass;
  g.beginPath();
  g.ellipse(p.x, p.y, 6, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(p.x - 1, p.y - 17, 2, 17);
  glow(g, p.x, p.y - 6, 34, "255,221,150", 0.42);
  g.fillStyle = "#2f7a5a";
  g.beginPath();
  g.ellipse(p.x, p.y - 16, 12, 6.5, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = "#ffe9ae";
  g.fillRect(p.x - 12, p.y - 16, 24, 2);
}

function drawLaptop(g, seat, pose) {
  const z = TABLE.height;
  const lid = 15;
  const lit = POSE_COLORS[pose] ?? "#5f7a80";
  const { dir } = seat;
  // along: the hinge runs on x. Otherwise it runs on y.
  const along = dir === "front" || dir === "back";
  const u = (along ? seat.x : seat.y) + 0.2;
  const v = { front: TABLE.y0 + 0.62, back: TABLE.y1 - 0.62, "side-r": TABLE.x0 + 0.62, "side-l": TABLE.x1 - 0.62 }[dir];
  const edge = { front: TABLE.y0 + 0.12, back: TABLE.y1 - 0.12, "side-r": TABLE.x0 + 0.12, "side-l": TABLE.x1 - 0.12 }[dir];
  const p = (a, b, h) => (along ? at3(a, b, z + h) : at3(b, a, z + h));
  poly(g, [p(u, edge, 1), p(u + 0.6, edge, 1), p(u + 0.6, v, 1), p(u, v, 1)], "#aeb9b4");
  const faces = [p(u, v, lid), p(u + 0.6, v, lid), p(u + 0.6, v, 1), p(u, v, 1)];
  const screenToCamera = dir === "back" || dir === "side-l";
  poly(g, faces, screenToCamera ? "#22302b" : "#c9d3ce");
  if (screenToCamera) {
    poly(g, [p(u + 0.06, v, lid - 2), p(u + 0.54, v, lid - 2), p(u + 0.54, v, 3), p(u + 0.06, v, 3)], lit);
  }
  if (POSE_COLORS[pose]) {
    const mid = p(u + 0.3, v, 8);
    const rgb = { thinking: "195,163,239", working: "124,196,242", writing: "242,196,107" }[pose];
    glow(g, mid.x, mid.y, 24, rgb, 0.45);
  }
}

function drawTable(g, members) {
  const { x0, y0, x1, y1, height } = TABLE;
  const leg = (x, y) => box(g, x, y, x + 0.25, y + 0.25, 0, height - 4, ROOM.darkWood);
  poly(g, [at3(x0 + 0.1, y0 + 0.2), at3(x1 + 0.1, y0 + 0.2), at3(x1 + 0.1, y1 + 0.2), at3(x0 + 0.1, y1 + 0.2)], "rgba(40,20,8,0.28)");
  leg(x0 + 0.15, y1 - 0.4);
  leg(x1 - 0.4, y0 + 0.15);
  leg(x1 - 0.4, y1 - 0.4);
  box(g, x0, y0, x1, y1, height - 5, height, ROOM.wood);
  drawDeskLamp(g, x0 + 1.15, y0 + 0.95);
  drawDeskLamp(g, x1 - 1.15, y0 + 1.05);
  for (const m of members) if (m.atTable) drawLaptop(g, { ...m.at, dir: m.dir }, m.pose);
}

function drawChair(g, tile, dir) {
  const { x, y } = tile;
  const seat = { top: "#3f6f5c", left: "#325a4a", right: "#28493c" };
  const s = 0.2;
  const e = 0.8;
  const backrest = {
    front: [s, s, e, s + 0.12],
    back: [s, e - 0.12, e, e],
    "side-r": [s, s, s + 0.12, e],
    "side-l": [e - 0.12, s, e, e],
  }[dir];
  const rest = () => box(g, x + backrest[0], y + backrest[1], x + backrest[2], y + backrest[3], 12, 33, seat);
  return {
    under() {
      drawShadow(g, spot(tile).x, spot(tile).y + 2, 17);
      box(g, x + 0.42, y + 0.42, x + 0.58, y + 0.58, 0, 9, ROOM.darkWood);
      box(g, x + s, y + s, x + e, y + e, 9, 13, seat);
      if (dir === "front" || dir === "side-r") rest();
    },
    // a back turned to the camera hides part of the person
    over() {
      if (dir === "back" || dir === "side-l") rest();
    },
  };
}

// ---------- people ----------

const sprites = new Map();

function charSprite(look, pose, dir, frame) {
  const key = `${look?.skin}|${look?.hair}|${look?.top}|${pose}|${dir}|${frame}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const { skin, hair, top } = lookColors(look);
  const cv = document.createElement("canvas");
  cv.width = SPRITE_W * SPRITE_PX;
  cv.height = SPRITE_H * SPRITE_PX;
  const g = cv.getContext("2d");
  const sitting = pose === "sit" || pose === "type";
  const bob = (pose === "idle" || pose === "sit") && frame === 1 ? 1 : 0;
  const px = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x * SPRITE_PX, y * SPRITE_PX, w * SPRITE_PX, h * SPRITE_PX);
  };
  const up = (x, y, w, h, color) => px(x, y + bob, w, h, color);

  // legs
  if (sitting) {
    px(4, 17, 8, 3, "#313a4d");
  } else {
    const step = pose === "walk" ? [0, 1, 0, -1][frame] : 0;
    px(5, 17, 2, step > 0 ? 4 : 5, "#39435a");
    px(9, 17, 2, step < 0 ? 4 : 5, "#313a4d");
    px(4, 22 - Math.max(0, step), 3, 1, "#1f2530");
    px(9, 22 - Math.max(0, -step), 3, 1, "#1f2530");
  }

  // body
  up(4, 10, 8, 8, top.base);
  up(4, 10, 2, 8, top.shade);
  if (look?.top === "sweater") up(4, 13, 8, 1, top.mark);
  if (dir !== "back") {
    if (look?.top === "hoodie") {
      up(7, 11, 1, 2, top.mark);
      up(9, 11, 1, 2, top.mark);
      up(6, 15, 5, 2, top.shade);
    } else if (look?.top === "polo") {
      up(6, 10, 4, 1, top.mark);
      up(8, 11, 1, 2, top.mark);
    }
  }

  // arms
  if (pose === "type") {
    up(3, 11, 1, 4, top.shade);
    up(12, 11, 1, 4, top.shade);
    up(4, 15 - frame, 2, 2, skin.base);
    up(10, 14 + frame, 2, 2, skin.base);
  } else {
    const swing = pose === "walk" ? [0, 1, 0, -1][frame] : 0;
    up(3, 11, 1, 4, top.shade);
    up(12, 11, 1, 4, top.shade);
    up(3, 15 + Math.min(0, swing), 1, 2, skin.base);
    up(12, 15 - Math.max(0, swing), 1, 2, skin.base);
  }

  // head
  up(4, 2, 8, 8, skin.base);
  up(4, 9, 8, 1, skin.shade);
  const facing = dir === "back" ? [] : dir === "front" ? [6, 9] : dir === "side-l" ? [5, 8] : [7, 10];
  for (const x of facing) up(x, 5, 1, 2, "#22252e");
  if (facing.length) up(facing[0] + 1, 8, 2, 1, skin.shade);
  if (!hair) {
    up(5, 2, 3, 1, "rgba(255,255,255,0.28)");
  } else if (dir === "back") {
    up(4, 1, 8, look.hair === "buzz" ? 6 : 8, hair.base);
    up(4, 6, 8, 2, hair.shade);
  } else if (look.hair === "buzz") {
    up(4, 1, 8, 2, hair.base);
    up(4, 3, 1, 2, hair.shade);
    up(11, 3, 1, 2, hair.shade);
  } else {
    up(4, 0, 8, 3, hair.base);
    up(3, 1, 1, 5, hair.base);
    up(12, 1, 1, 5, hair.shade);
    up(4, 3, 3, 1, hair.base);
    up(5, 0, 4, 1, "rgba(255,255,255,0.14)");
  }
  if (look?.hair === "curly") {
    for (const [x, y] of [[2, 1], [2, 4], [13, 1], [13, 4], [4, -1], [7, -1], [10, -1]]) up(x, y + 1, 2, 2, hair.shade);
    if (dir !== "back") up(4, 1, 8, 2, hair.base);
  } else if (look?.hair === "ponytail") {
    if (dir === "back") up(7, 8, 2, 6, hair.shade);
    else up(dir === "side-r" ? 2 : 13, 4, 1, 7, hair.shade);
  }
  sprites.set(key, cv);
  return cv;
}

function drawSprite(g, look, pose, dir, frame, p, sink = 0) {
  const w = SPRITE_W * CELL;
  const h = SPRITE_H * CELL;
  g.drawImage(charSprite(look ?? {}, pose, dir, frame), p.x - w / 2, p.y - h + 5 + sink, w, h);
}

function plain(text) {
  return String(text).replace(/[`*#>|]/g, "").replace(/\s+/g, " ").trim();
}

export function createFloor(canvas, handlers = {}) {
  const ctx = canvas.getContext("2d");
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const S = {
    members: [],
    doors: [],
    furniture: [],
    you: { look: {}, at: youHome(0), path: null, t0: 0, from: null, face: "front", dirX: 0, dirY: 0 },
    roomLabel: "",
    hold: "",
    hover: null,
    cam: { x: 0, y: 0, z: 1 },
    bubbles: new Map(),
    dragging: null,
  };
  let lastW = -1;
  let lastH = -1;
  let userMoved = false;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round((canvas.clientWidth || 300) * dpr));
    canvas.height = Math.max(1, Math.round((canvas.clientHeight || 240) * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const bounds = {
    left: iso(0, ROWS).x - 14,
    right: iso(COLS, 0).x + 14,
    top: iso(0, 0).y - WALL_H - 14,
    bottom: iso(COLS, ROWS).y + SLAB + 4,
  };

  function fitFloor(force) {
    if (!force && userMoved) return;
    if (canvas.clientWidth < 40) return;
    S.cam.z = clampZoom(
      Math.min(
        canvas.clientWidth / (bounds.right - bounds.left),
        canvas.clientHeight / (bounds.bottom - bounds.top),
      ),
    );
    S.cam.x = (bounds.left + bounds.right) / 2;
    S.cam.y = (bounds.top + bounds.bottom) / 2;
  }

  function resizeIfNeeded() {
    if (canvas.clientWidth === lastW && canvas.clientHeight === lastH) return;
    lastW = canvas.clientWidth;
    lastH = canvas.clientHeight;
    resize();
    fitFloor(false);
  }

  function toScreen(p) {
    return {
      x: (p.x - S.cam.x) * S.cam.z + canvas.clientWidth / 2,
      y: (p.y - S.cam.y) * S.cam.z + canvas.clientHeight / 2,
    };
  }

  function worldFromScreen(px, py) {
    return {
      x: (px - canvas.clientWidth / 2) / S.cam.z + S.cam.x,
      y: (py - canvas.clientHeight / 2) / S.cam.z + S.cam.y,
    };
  }

  // The room itself only changes with the doors, the sign, and the hour, so it is
  // painted once and reused every frame.
  const shell = { key: "", image: document.createElement("canvas") };
  const SHELL_SCALE = 2.5;
  function roomShell() {
    const now = new Date();
    const hour = now.getHours();
    const quarter = Math.floor(now.getMinutes() / 15);
    const hoverDoor = S.hover?.kind === "door" ? S.hover.id : "";
    const fonts = document.fonts?.status ?? "";
    const key = [S.doors.map((d) => d.id).join(), hoverDoor, S.roomLabel, hour, quarter, fonts].join("|");
    if (shell.key === key) return shell.image;
    shell.key = key;
    const { image } = shell;
    image.width = (bounds.right - bounds.left) * SHELL_SCALE;
    image.height = (bounds.bottom - bounds.top) * SHELL_SCALE;
    const g = image.getContext("2d");
    g.scale(SHELL_SCALE, SHELL_SCALE);
    g.translate(-bounds.left, -bounds.top);
    const sky = skyFor(hour);
    drawFloorSlab(g);
    drawRug(g, TABLE.x0 - 1.5, TABLE.y0 - 1.3, TABLE.x1 + 1.5, TABLE.y1 + 1.3, "#8c4038", ROOM.brass);
    drawWalls(g);
    for (const tile of [3.4, 7.4]) {
      drawWindow(g, tile, sky);
      drawSunlight(g, tile, sky);
    }
    drawBoard(g, S.roomLabel || "Crew");
    drawClock(g, hour + quarter / 4);
    for (const d of S.doors) drawDoor(g, d.slot, hoverDoor === d.id);
    drawShelf(g, 0.9, 0.05, 2.9, 73);
    return image;
  }

  // ---------- people ----------

  function memberFrame(m, now) {
    if (still) return 0;
    return Math.floor(now / (m.pose === "idle" ? 900 : 220) + hashFrame(m.id)) % 2;
  }

  function drawMember(g, m, now) {
    const p = spot(m.at);
    const chair = drawChair(g, m.at, m.dir);
    chair.under();
    drawSprite(g, m.look, m.pose === "idle" ? "sit" : "type", m.dir, memberFrame(m, now), p, 4);
    chair.over();
  }

  function stepYou(now) {
    const y = S.you;
    if (!y.path?.length) return;
    const k = Math.max(0, Math.min(1, (now - y.t0) / walkDuration(y.path.length)));
    if (k >= 1) {
      y.at = y.path.at(-1);
      y.path = null;
      return;
    }
    const seg = k * y.path.length;
    const i = Math.min(y.path.length - 1, Math.floor(seg));
    const a = i === 0 ? y.from : y.path[i - 1];
    const b = y.path[i];
    y.at = { x: a.x + (b.x - a.x) * (seg - i), y: a.y + (b.y - a.y) * (seg - i) };
    if (b.x !== a.x || b.y !== a.y) {
      y.face = b.x > a.x ? "side-r" : b.x < a.x ? "side-l" : b.y > a.y ? "front" : "back";
    }
  }

  function drawYou(g, now) {
    const y = S.you;
    const p = spot(y.at);
    g.strokeStyle = ROOM.brass;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(p.x, p.y + 1, 19, 9.5, 0, 0, Math.PI * 2);
    g.stroke();
    drawShadow(g, p.x, p.y + 1, 13);
    const frame = y.path ? Math.floor(now / 140) % 4 : still ? 0 : Math.floor(now / 900) % 2;
    drawSprite(g, y.look, y.path ? "walk" : "idle", y.face, frame, p);
  }

  // ---------- labels, in screen pixels so they stay readable at any zoom ----------

  function wrap(g, text, maxWidth, maxLines) {
    const lines = [];
    let cur = "";
    for (const word of text.split(" ")) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && g.measureText(next).width > maxWidth) {
        lines.push(cur);
        cur = word;
      } else cur = next;
    }
    lines.push(cur);
    const shown = lines.slice(0, maxLines).map((line) => {
      let s = line;
      while (s.length > 1 && g.measureText(s).width > maxWidth) s = s.slice(0, -1);
      return s;
    });
    if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1].replace(/[\s.,;:]+$/, "")}…`;
    return shown;
  }

  function drawTag(g, box, tag) {
    g.font = LABEL_FONT;
    g.fillStyle = tag.fill;
    roundRect(g, box.x, box.y, box.w, box.h, 5);
    g.fill();
    g.fillStyle = tag.color;
    g.textAlign = "center";
    g.fillText(tag.text, box.x + box.w / 2, box.y + 12);
  }

  function drawBubble(g, box, bubble) {
    g.font = BUBBLE_FONT;
    g.fillStyle = "#f4f1e6";
    roundRect(g, box.x, box.y, box.w, box.h, 7);
    g.fill();
    const tipX = Math.max(box.x + 10, Math.min(box.x + box.w - 10, bubble.x));
    poly(
      g,
      [
        { x: tipX - 5, y: box.y + box.h - 0.5 },
        { x: tipX + 5, y: box.y + box.h - 0.5 },
        { x: tipX, y: box.y + box.h + 5 },
      ],
      "#f4f1e6",
    );
    g.fillStyle = "#1c2b24";
    g.textAlign = "left";
    bubble.lines.forEach((line, i) => g.fillText(line, box.x + 9, box.y + 17 + i * 15));
  }

  function drawLabels(g, now) {
    const tags = [];
    const bubbles = [];
    const dark = "rgba(16,32,26,0.86)";
    g.font = LABEL_FONT;
    const tag = (p, text, color, fill = dark) =>
      tags.push({ x: p.x, y: p.y, w: g.measureText(text).width + 12, h: 17, text, color, fill });
    for (const d of S.doors) tag(toScreen(at3(d.slot.x + 0.5, 0, DOOR.h + 4)), `#${d.label}`, "#f4f1e6");
    const people = S.members.map((m) => ({ m, p: spot(m.at) })).sort((a, b) => b.p.y - a.p.y);
    for (const { m, p } of people) {
      tag(toScreen({ x: p.x, y: p.y - HEAD_TOP }), m.name, m.lead ? "#f1cf8b" : "#eef2ea");
    }
    const you = spot(S.you.at);
    tag(toScreen({ x: you.x, y: you.y - HEAD_TOP - 4 }), "You", "#241a05", ROOM.brass);

    g.font = BUBBLE_FONT;
    const small = canvas.clientWidth < 520;
    for (const { m, p } of [...people, { m: { id: "you", activityShort: "" }, p: you }]) {
      const said = S.bubbles.get(m.id);
      const age = said ? now - said.t0 : Infinity;
      let text = m.activityShort;
      if (said && age < said.keepMs) text = still ? said.text : said.text.slice(0, Math.ceil((age / 1000) * 45));
      if (!text) continue;
      const lines = wrap(g, text, small ? 124 : 190, small ? 1 : 3);
      const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 18;
      const top = toScreen({ x: p.x, y: p.y - HEAD_TOP });
      bubbles.push({ x: top.x, y: top.y - 23, w, h: lines.length * 15 + 9, lines });
    }

    const size = { width: canvas.clientWidth, height: canvas.clientHeight };
    const boxes = placeLabels([...tags, ...bubbles], size);
    tags.forEach((t, i) => drawTag(g, boxes[i], t));
    bubbles.forEach((b, i) => drawBubble(g, boxes[tags.length + i], b));
  }

  // ---------- frame ----------

  let lastFrameAt = 0;
  let lastPaintAt = 0;
  let inTick = false;
  function tick(now) {
    if (inTick) return;
    inTick = true;
    lastFrameAt = now;
    try {
      // People at rest move twice a second. Only walking and dragging need every frame.
      const lively = S.you.path || S.dragging || S.dirty || S.bubbles.size;
      if (lively || now - lastPaintAt > 90) {
        lastPaintAt = now;
        S.dirty = false;
        tickInner(now);
      }
    } catch (err) {
      console.error("floor game error", err);
    }
    inTick = false;
    requestAnimationFrame(tick);
  }

  // rAF is throttled or paused in some WebView2 states (occluded window, hidden
  // tab, headless). A watchdog keeps the scene alive regardless.
  setInterval(() => {
    if (!inTick && performance.now() - lastFrameAt > 250) tick(performance.now());
  }, 32);

  function tickInner(now) {
    resizeIfNeeded();
    const g = ctx;
    g.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    for (const [id, b] of S.bubbles) if (now - b.t0 > b.keepMs) S.bubbles.delete(id);
    stepYou(now);

    g.save();
    g.translate(canvas.clientWidth / 2, canvas.clientHeight / 2);
    g.scale(S.cam.z, S.cam.z);
    g.translate(-S.cam.x, -S.cam.y);
    g.drawImage(roomShell(), bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);

    const rugs = S.furniture.filter((f) => f.kind === "rug");
    for (const rug of rugs) drawFurniture(g, rug);

    if (S.hover?.kind === "tile") {
      const { x, y } = S.hover;
      poly(g, [at3(x, y), at3(x + 1, y), at3(x + 1, y + 1), at3(x, y + 1)], S.hold ? "rgba(230,182,86,0.45)" : "rgba(255,240,205,0.28)");
    }

    // Painter's order. The table is long, so it goes between what is behind it and what is in front.
    const things = [
      ...S.furniture.filter((f) => f.kind !== "rug").map((f) => ({ at: f, draw: () => drawFurniture(g, f) })),
      ...S.members.map((m) => ({ at: m.at, draw: () => drawMember(g, m, now) })),
      { at: S.you.at, draw: () => drawYou(g, now) },
    ].sort((a, b) => a.at.x + a.at.y - (b.at.x + b.at.y));
    const behindTable = ({ at }) => at.x + 0.5 < TABLE.x0 || at.y + 0.5 < TABLE.y0;
    for (const t of things.filter(behindTable)) t.draw();
    drawTable(g, S.members);
    for (const t of things.filter((t) => !behindTable(t))) t.draw();

    if (S.hold && S.hover?.kind === "tile") {
      g.globalAlpha = 0.65;
      drawFurniture(g, { kind: S.hold, x: S.hover.x, y: S.hover.y });
      g.globalAlpha = 1;
    }
    g.restore();
    drawLabels(g, now);
  }

  // ---------- input ----------

  function entityAt(w) {
    let best = null;
    let bestD = Infinity;
    for (const m of S.members) {
      const p = spot(m.at);
      const dx = Math.abs(w.x - p.x);
      const dy = p.y - w.y;
      if (dx < 20 && dy > -6 && dy < HEAD_TOP + 22 && dx < bestD) {
        bestD = dx;
        best = { kind: "person", id: m.id };
      }
    }
    if (best) return best;
    for (const d of S.doors) {
      const p = at3(d.slot.x + 0.5, 0);
      const dy = p.y + (w.x - p.x) / 2 - w.y;
      if (Math.abs(w.x - p.x) < DOOR.w / 2 + 3 && dy > -4 && dy < DOOR.h + 24) return { kind: "door", id: d.id };
    }
    if (S.hold) return null;
    for (const f of S.furniture) {
      const p = spot(f);
      const dy = p.y - w.y;
      const tall = f.kind === "rug" ? 8 : f.kind === "sofa" ? 30 : 60;
      if (Math.abs(w.x - p.x) < 16 && dy > -10 && dy < tall) return { kind: "furniture", id: f.id };
    }
    return null;
  }

  function pointer(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener("pointerdown", (e) => {
    const pt = pointer(e);
    S.dragging = { x0: pt.x, y0: pt.y, camx: S.cam.x, camy: S.cam.y, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    const pt = pointer(e);
    S.dirty = true;
    if (S.dragging) {
      const dx = pt.x - S.dragging.x0;
      const dy = pt.y - S.dragging.y0;
      if (Math.abs(dx) + Math.abs(dy) > 6) S.dragging.moved = true;
      if (S.dragging.moved) {
        userMoved = true;
        canvas.style.cursor = "grabbing";
        S.cam.x = S.dragging.camx - dx / S.cam.z;
        S.cam.y = S.dragging.camy - dy / S.cam.z;
      }
      return;
    }
    const w = worldFromScreen(pt.x, pt.y);
    const t = screenToTile(w.x, w.y);
    S.hover = entityAt(w);
    if (!S.hover && inRoom(t.x, t.y)) S.hover = { kind: "tile", x: t.x, y: t.y };
    canvas.style.cursor = S.hold ? "copy" : S.hover && S.hover.kind !== "tile" ? "pointer" : "default";
  });
  canvas.addEventListener("pointerup", (e) => {
    const drag = S.dragging;
    S.dragging = null;
    if (!drag || drag.moved) return;
    const pt = pointer(e);
    const w = worldFromScreen(pt.x, pt.y);
    const hit = entityAt(w);
    if (hit?.kind === "person") return handlers.onPersonClick?.(hit.id);
    if (hit?.kind === "door") return handlers.onDoorClick?.(hit.id);
    if (hit?.kind === "furniture") return handlers.onFurnitureClick?.(hit.id);
    const t = screenToTile(w.x, w.y);
    if (!inRoom(t.x, t.y)) return;
    if (S.hold) handlers.onPlace?.({ x: t.x, y: t.y });
    else handlers.onTileClick?.(t);
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      userMoved = true;
      S.dirty = true;
      const before = worldFromScreen(e.offsetX, e.offsetY);
      S.cam.z = clampZoom(S.cam.z * (e.deltaY < 0 ? 1.12 : 0.89));
      const after = worldFromScreen(e.offsetX, e.offsetY);
      S.cam.x += before.x - after.x;
      S.cam.y += before.y - after.y;
    },
    { passive: false },
  );
  canvas.addEventListener("dblclick", () => {
    userMoved = false;
    fitFloor(true);
  });
  canvas.addEventListener("pointerleave", () => {
    S.hover = null;
    S.dragging = null;
  });

  resize();
  fitFloor(true);
  requestAnimationFrame(tick);
  window.addEventListener("resize", resizeIfNeeded);

  return {
    /** Only the keys present in `next` change. */
    setState(next) {
      S.dirty = true;
      if (next.members) {
        S.members = next.members.map((m, i) => {
          const { x, y, dir } = seatSlot(i);
          return {
            ...m,
            at: { x, y },
            dir,
            atTable: i < 6,
            pose: m.pose || "idle",
            activityShort: plain(m.activity || ""),
          };
        });
      }
      if (next.doors) {
        const slots = doorSlots(next.doors.length);
        S.doors = next.doors.map((d, i) => ({ ...d, slot: slots[i] })).filter((d) => d.slot.x < COLS);
      }
      if (next.furniture) S.furniture = next.furniture;
      if (next.roomLabel !== undefined) S.roomLabel = next.roomLabel;
      if (next.you) S.you.look = next.you.look || {};
    },
    walkTo(tile) {
      if (!inRoom(tile.x, tile.y)) return;
      const from = { x: Math.round(S.you.at.x), y: Math.round(S.you.at.y) };
      const table = [];
      for (let x = TABLE.x0; x < TABLE.x1; x++) for (let y = TABLE.y0; y < TABLE.y1; y++) table.push({ x, y });
      const blocked = buildBlocked({
        members: S.members.map((m) => ({ seat: m.at })),
        furniture: [...S.furniture.filter((f) => f.kind !== "rug"), ...table, ...DECOR_TILES],
      });
      if (blocked.has(`${tile.x},${tile.y}`)) return;
      const path = findPath(from, tile, blocked);
      if (!path || path.length < 2) return;
      S.you.from = { ...S.you.at };
      S.you.path = path;
      S.you.t0 = performance.now();
    },
    say(id, text) {
      const clean = plain(text || "").slice(0, 160);
      if (!clean) return;
      const prev = S.bubbles.get(id);
      const t0 = prev && clean.startsWith(prev.text) ? prev.t0 : performance.now();
      S.bubbles.set(id, { text: clean, t0, keepMs: 7000 });
    },
    /** Everyone stops talking. */
    hush() {
      S.bubbles.clear();
      S.dirty = true;
    },
    setHold(kind) {
      S.hold = kind || "";
      S.dirty = true;
    },
    focus() {
      userMoved = false;
      fitFloor(true);
    },
    debugState() {
      return {
        members: S.members.map((m) => ({ id: m.id, at: m.at, pose: m.pose })),
        you: { at: S.you.at, path: Boolean(S.you.path) },
        furniture: S.furniture,
        doors: S.doors,
      };
    },
    /** The middle of a tile, in canvas pixels. */
    debugWorldToScreen(x, y) {
      return toScreen(spot({ x, y }));
    },
  };
}
