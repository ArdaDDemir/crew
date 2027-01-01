// The empty room: floor, walls, windows, doors, and what hangs on the walls.
// It changes only with the hour, the doors, and the sign, so it is painted once and kept.

import { COLS, ROWS, TABLE, TILE_W, boardSpan } from "./floor-iso.js";
import { ROOM, SLAB, WALL_H, at3, box, disc, drawShadow, fade, glow, hash01, line, onTop, onWall, poly, trace } from "./floor-paint.js";

export const DOOR = { w: 36, h: 66 };
/** The left edge of each window on the side wall, in tiles. */
export const WINDOWS = [3.4, 7.4];
const WINDOW = { w: 62, h: 46, z: 88 };
/** Wall lamps: which wall, where, and how high. */
const SCONCE_Z = 62;

const rgb = (c, a = 1) => `rgba(${c.join()},${a})`;

export function sconces(doors) {
  const sign = boardSpan(doors);
  const free = (t) => doors.every((d) => Math.abs(d.x + 0.5 - t) > 0.85) && !(sign && t > sign.from - 0.3 && t < sign.to + 0.3);
  const back = [4.5, 6.5, 8.5, 10.5, 12.45].filter(free).map((t) => ({ wall: "back", t }));
  return [...back, { wall: "side", t: 0.8 }, { wall: "side", t: 8.55 }].map(({ wall, t }) => {
    const p = wall === "back" ? at3(t, 0, SCONCE_Z) : at3(0, t, SCONCE_Z);
    return { wall, t, ...p };
  });
}

/** The outline of the whole room. */
export function traceRoom(g) {
  const T = 0.28;
  trace(g, [
    at3(-T, ROWS, WALL_H),
    at3(-T, -T, WALL_H),
    at3(COLS, -T, WALL_H),
    at3(COLS, -T, -SLAB),
    at3(COLS, ROWS, -SLAB),
    at3(-T, ROWS, -SLAB),
  ]);
}

function drawFloor(g) {
  // the edge of the building, cut open
  box(g, 0, 0, COLS, ROWS, -SLAB, 0, { top: ROOM.planks[0], left: ROOM.slabLeft, right: ROOM.slabRight });
  for (const [z, color] of [[-4, "rgba(40,20,8,0.4)"], [-SLAB + 2.5, "rgba(20,10,6,0.45)"]]) {
    line(g, [at3(0, ROWS, z), at3(COLS, ROWS, z), at3(COLS, 0, z)], color, 1);
  }
  // long boards, two to a tile, with staggered joints
  for (let row = 0; row < ROWS * 2; row++) {
    const y0 = row / 2;
    let x = 0;
    let n = 0;
    while (x < COLS) {
      const len = n === 0 ? 1 + Math.floor(hash01(row, 7) * 3) : 3 + Math.floor(hash01(row, n) * 3);
      const end = Math.min(COLS, x + len);
      const pick = hash01(row * 3 + 1, n * 5 + 2);
      poly(g, [at3(x, y0), at3(end, y0), at3(end, y0 + 0.5), at3(x, y0 + 0.5)], ROOM.planks[Math.floor(pick * ROOM.planks.length)]);
      // the grain
      for (let k = 0; k < 3; k++) {
        const gy = y0 + 0.1 + k * 0.14;
        const from = x + hash01(row + k * 13, n + 5) * (end - x) * 0.4;
        const to = end - hash01(row + k * 7, n + 9) * (end - x) * 0.35;
        line(g, [at3(from, gy), at3((from + to) / 2, gy + 0.025), at3(to, gy)], "rgba(96,54,22,0.16)", 0.6);
      }
      line(g, [at3(x + 0.03, y0 + 0.03), at3(end - 0.03, y0 + 0.03)], "rgba(255,232,190,0.2)", 0.7);
      line(g, [at3(x, y0 + 0.5), at3(end, y0 + 0.5), at3(end, y0)], "rgba(78,42,18,0.42)", 0.8);
      x = end;
      n += 1;
    }
  }
}

/** A woven rug with a brass border and a row of diamonds. */
function drawRug(g, x0, y0, x1, y1, main, border, motif) {
  g.save();
  g.filter = "blur(3px)";
  poly(g, [at3(x0, y0, -2), at3(x1, y0, -2), at3(x1, y1, -2), at3(x0, y1, -2)], "rgba(40,18,8,0.4)");
  g.restore();
  const inset = (d) => [at3(x0 + d, y0 + d), at3(x1 - d, y0 + d), at3(x1 - d, y1 - d), at3(x0 + d, y1 - d)];
  // the fringe, on the two short ends
  for (let y = y0 + 0.06; y < y1; y += 0.12) {
    line(g, [at3(x0, y), at3(x0 - 0.13, y)], "#e7d8b4", 1.1);
    line(g, [at3(x1, y), at3(x1 + 0.13, y)], "#d8c7a0", 1.1);
  }
  poly(g, inset(0), main);
  poly(g, inset(0.1), border);
  poly(g, inset(0.18), main);
  g.save();
  trace(g, inset(0));
  g.clip();
  for (let y = y0; y < y1; y += 0.09) line(g, [at3(x0, y), at3(x1, y)], "rgba(255,225,200,0.07)", 0.6);
  g.restore();
  if (!motif) return;
  trace(g, inset(0.62));
  g.strokeStyle = border;
  g.lineWidth = 0.9;
  g.stroke();
  const diamond = (x, y) => poly(g, [at3(x - 0.15, y), at3(x, y - 0.11), at3(x + 0.15, y), at3(x, y + 0.11)], motif);
  const nx = Math.round((x1 - x0 - 0.8) / 0.55);
  for (let i = 0; i <= nx; i++) {
    const x = x0 + 0.4 + ((x1 - x0 - 0.8) * i) / nx;
    diamond(x, y0 + 0.4);
    diamond(x, y1 - 0.4);
  }
  const ny = Math.round((y1 - y0 - 0.8) / 0.55);
  for (let i = 1; i < ny; i++) {
    const y = y0 + 0.4 + ((y1 - y0 - 0.8) * i) / ny;
    diamond(x0 + 0.4, y);
    diamond(x1 - 0.4, y);
  }
}

/** The small blue rug from the furniture list, around the tile you chose. */
export function drawSmallRug(g, { x, y }) {
  drawRug(g, x - 0.5, y - 0.4, x + 1.5, y + 1.4, "#3f7391", "#e9dfc4");
}

function drawWalls(g) {
  const T = 0.28; // thickness, in tiles
  const walls = [
    ["back", ROOM.backWall, ROOM.backWood, COLS],
    ["side", ROOM.sideWall, ROOM.sideWood, ROWS],
  ];
  for (const [wall, paint, wood, len] of walls) {
    onWall(g, wall, wall === "back" ? 0 : len, WALL_H, () => {
      const w = len * (TILE_W / 2);
      g.fillStyle = paint;
      g.fillRect(0, 0, w, WALL_H);
      // wallpaper: a stripe you only see up close
      g.fillStyle = "rgba(255,255,255,0.035)";
      for (let x = 0; x < w; x += 15.5) g.fillRect(x, 0, 7.75, WALL_H - 32);
      g.fillStyle = fade(g, 0, WALL_H, "rgba(255,244,214,0.14)", "rgba(16,34,30,0.2)");
      g.fillRect(0, 0, w, WALL_H);
      // moulding under the ceiling
      g.fillStyle = ROOM.trim;
      g.fillRect(0, 0, w, 3.4);
      g.fillStyle = "rgba(40,26,12,0.24)";
      g.fillRect(0, 3.4, w, 1.8);
      // panels
      const y = WALL_H - 31;
      g.fillStyle = wood;
      g.fillRect(0, y, w, 31);
      for (let x = 0; x < w; x += TILE_W / 2) {
        g.fillStyle = "rgba(32,16,6,0.24)";
        g.fillRect(x + 4, y + 6, TILE_W / 2 - 8, 15.5);
        g.fillStyle = "rgba(255,226,178,0.13)";
        g.fillRect(x + 5.2, y + 7.4, TILE_W / 2 - 9.6, 14.1);
        g.fillStyle = "rgba(255,232,196,0.3)";
        g.fillRect(x + 4, y + 21.5, TILE_W / 2 - 8, 0.8);
      }
      g.fillStyle = ROOM.trim;
      g.fillRect(0, y - 2.4, w, 3.2);
      g.fillStyle = "rgba(36,18,8,0.34)";
      g.fillRect(0, y + 0.8, w, 1.6);
      g.fillStyle = ROOM.darkWood.left;
      g.fillRect(0, WALL_H - 5.5, w, 5.5);
      g.fillStyle = "rgba(255,226,178,0.25)";
      g.fillRect(0, WALL_H - 5.5, w, 0.8);
    });
  }
  // it is darker where the two walls meet
  for (const wall of ["back", "side"]) {
    onWall(g, wall, wall === "back" ? 0 : 1.6, WALL_H, () => {
      const w = 1.6 * (TILE_W / 2);
      const fill = g.createLinearGradient(wall === "back" ? 0 : w, 0, wall === "back" ? w : 0, 0);
      fill.addColorStop(0, "rgba(14,26,22,0.34)");
      fill.addColorStop(1, "rgba(14,26,22,0)");
      g.fillStyle = fill;
      g.fillRect(0, 0, w, WALL_H);
    });
  }
  // the cut edge on top, and the two ends
  const cut = [at3(0, 0, WALL_H), at3(COLS, 0, WALL_H), at3(COLS, -T, WALL_H), at3(-T, -T, WALL_H), at3(-T, ROWS, WALL_H), at3(0, ROWS, WALL_H)];
  poly(g, cut, ROOM.cap);
  line(g, [at3(0, ROWS, WALL_H), at3(0, 0, WALL_H), at3(COLS, 0, WALL_H)], "rgba(255,250,230,0.55)", 0.9);
  poly(g, [at3(COLS, 0, WALL_H), at3(COLS, -T, WALL_H), at3(COLS, -T, -SLAB), at3(COLS, 0, -SLAB)], "#3c6253");
  poly(g, [at3(0, ROWS, WALL_H), at3(-T, ROWS, WALL_H), at3(-T, ROWS, -SLAB), at3(0, ROWS, -SLAB)], "#57856f");
  // shade where the walls meet the floor
  for (const [d, a] of [[0.55, 0.1], [0.34, 0.12], [0.16, 0.16]]) {
    poly(g, [at3(0, 0), at3(COLS, 0), at3(COLS, d), at3(d, d), at3(d, ROWS), at3(0, ROWS)], `rgba(44,20,8,${a})`);
  }
}

/** What is outside: sky, clouds or stars, and the roofs across the street. */
function drawView(g, light, seed) {
  const { w, h } = WINDOW;
  g.fillStyle = fade(g, 0, h, rgb(light.top), rgb(light.bottom));
  g.fillRect(0, 0, w, h);
  if (light.night) {
    for (let i = 0; i < 16; i++) {
      disc(g, hash01(i, seed) * w, hash01(i, seed + 3) * h * 0.6, 0.7, 0.7, `rgba(255,246,216,${0.4 + hash01(i, 5) * 0.6})`);
    }
    if (seed === 1) {
      glow(g, 46, 12, 15, "236,238,255", 0.5);
      disc(g, 46, 12, 5, 5, "#f6f1dc");
      disc(g, 48, 11, 4.2, 4.2, rgb(light.top));
    }
  } else {
    for (const [x, y, s] of seed ? [[14, 13, 1], [47, 20, 0.7]] : [[40, 11, 0.9], [11, 21, 0.6]]) {
      for (const [dx, dy, r] of [[0, 0, 5], [5.5, -2.4, 6.4], [11.5, 0, 4.8]]) {
        disc(g, x + dx * s, y + dy * s, r * s * 1.25, r * s * 0.8, "rgba(255,255,255,0.7)");
      }
    }
  }
  const far = light.night ? "#1d2c4c" : "rgba(92,128,142,0.6)";
  const near = light.night ? "#121d33" : "rgba(58,92,94,0.85)";
  for (const [color, base, k] of [[far, 15, 11], [near, 8, 23]]) {
    let x = -3;
    for (let i = 0; x < w; i++) {
      const bw = 8 + hash01(i, k + seed) * 9;
      const bh = base + hash01(i, k + seed + 1) * 9;
      g.fillStyle = color;
      g.fillRect(x, h - bh, bw + 0.5, bh);
      if (light.lamps > 0.5) {
        g.fillStyle = "rgba(255,214,130,0.85)";
        for (let wy = h - bh + 2.5; wy < h - 2; wy += 4) {
          for (let wx = x + 2; wx < x + bw - 2; wx += 3.6) if (hash01(Math.round(wx * 9), Math.round(wy * 7)) > 0.62) g.fillRect(wx, wy, 1.4, 1.8);
        }
      }
      x += bw;
    }
  }
}

function drawCurtain(g, x, w, flip) {
  const folds = 4;
  for (let i = 0; i < folds; i++) {
    const fx = x + (w / folds) * i;
    const fill = g.createLinearGradient(fx, 0, fx + w / folds, 0);
    fill.addColorStop(0, "#a8554a");
    fill.addColorStop(0.45, "#c67463");
    fill.addColorStop(1, "#86403a");
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(fx, -6);
    g.lineTo(fx + w / folds + 0.3, -6);
    g.lineTo(fx + w / folds + 0.3 + flip * 0.8, WINDOW.h + 8 - (i % 2));
    g.lineTo(fx + flip * 0.8, WINDOW.h + 8 - ((i + 1) % 2));
    g.closePath();
    g.fill();
  }
}

function drawWindow(g, tile, light, seed) {
  const { w, h, z } = WINDOW;
  onWall(g, "side", tile, z, () => {
    g.fillStyle = "rgba(20,30,24,0.28)";
    g.fillRect(-3, 2, w + 9, h + 6);
    g.fillStyle = ROOM.trim;
    g.fillRect(-3.5, -3.5, w + 7, h + 7);
    g.save();
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    drawView(g, light, seed);
    // the wall is thick, so the frame throws a shade on the glass
    g.fillStyle = "rgba(16,26,30,0.26)";
    g.fillRect(0, 0, w, 2.6);
    g.fillRect(0, 0, 2.6, h);
    g.fillStyle = "rgba(255,255,255,0.13)";
    for (const [x, bw] of [[12, 9], [25, 4]]) {
      g.beginPath();
      g.moveTo(x + 14, 0);
      g.lineTo(x + 14 + bw, 0);
      g.lineTo(x + bw - 8, h);
      g.lineTo(x - 8, h);
      g.fill();
    }
    g.restore();
    g.fillStyle = ROOM.trim;
    g.fillRect(w / 2 - 1.4, 0, 2.8, h);
    g.fillRect(0, h * 0.42 - 1.2, w, 2.4);
    g.fillStyle = "rgba(60,40,20,0.25)";
    g.fillRect(w / 2 + 1.4, 0, 0.8, h);
    g.fillRect(0, h * 0.42 + 1.2, w, 0.8);
    // sill
    g.fillStyle = "#f6ead0";
    g.fillRect(-6, h + 2.4, w + 12, 3.2);
    g.fillStyle = "rgba(40,24,10,0.34)";
    g.fillRect(-5, h + 5.6, w + 10, 1.6);
    drawCurtain(g, -10, 12, -1);
    drawCurtain(g, w - 2, 12, 1);
    g.fillStyle = ROOM.brassDark;
    g.fillRect(-14, -8.6, w + 28, 2.6);
    g.fillStyle = "#f6d48a";
    g.fillRect(-14, -8.6, w + 28, 0.9);
    for (const x of [-14, w + 14]) disc(g, x, -7.3, 2.4, 2.4, ROOM.brass);
  });
}

/** The panes, thrown across the floor. */
function drawSunlight(g, tile, light) {
  g.save();
  g.globalCompositeOperation = "lighter";
  g.filter = "blur(1.6px)";
  const [a, b] = [tile - 1.9, tile - 0.1];
  const reach = (k) => 0.5 + k * 3.9;
  const drift = (k) => k * 1.15;
  for (const [u0, u1] of [[0, 0.47], [0.53, 1]]) {
    for (const [v0, v1] of [[0, 0.55], [0.6, 1]]) {
      const p = (u, v) => at3(reach(v), a + (b - a) * u + drift(v));
      poly(g, [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)], rgb(light.sun, light.beam * 0.62));
    }
  }
  g.restore();
}

/** The air between a window and the floor. Painted over the people. */
export function drawBeams(g, light) {
  g.save();
  g.globalCompositeOperation = "screen";
  for (const tile of WINDOWS) {
    const top = at3(0, tile - 1.9, WINDOW.z);
    const fill = g.createLinearGradient(top.x - 20, top.y, top.x + 70, top.y + 130);
    fill.addColorStop(0, rgb(light.sun, light.beam * 0.42));
    fill.addColorStop(1, rgb(light.sun, 0));
    poly(
      g,
      [at3(0, tile, WINDOW.z), at3(0, tile - 1.95, WINDOW.z), at3(4.4, tile - 0.75), at3(4.4, tile + 1.05), at3(0.5, tile - 0.1)],
      fill,
    );
  }
  g.restore();
}

function drawBoard(g, label, { from, to }) {
  onWall(g, "back", from, 90, () => {
    const w = (to - from) * (TILE_W / 2);
    const h = 49;
    g.fillStyle = "rgba(20,32,26,0.3)";
    g.fillRect(-1, 2, w + 7, h + 6);
    g.fillStyle = ROOM.darkWood.top;
    g.fillRect(-3.4, -3.4, w + 6.8, h + 6.8);
    g.fillStyle = "rgba(255,226,178,0.35)";
    g.fillRect(-3.4, -3.4, w + 6.8, 1);
    g.fillStyle = fade(g, 0, h, "#fbf8ee", "#ece6d3");
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(30,20,10,0.14)";
    g.fillRect(0, 0, w, 1.8);
    g.fillStyle = "#24463a";
    g.textAlign = "left";
    let size = 21;
    do {
      g.font = `700 ${size}px "Bricolage Grotesque", sans-serif`;
      size -= 1;
    } while (g.measureText(label).width > w - 16 && size > 7);
    g.fillText(label, 8, 22);
    // today's list, and notes that someone stuck on
    for (const [y, len, color] of [[29.5, 0.34, "#c8574a"], [35.5, 0.46, "#4f7fb8"], [41.5, 0.28, "#5f9a6a"]]) {
      g.strokeStyle = color;
      g.lineWidth = 1;
      g.strokeRect(8.5, y - 1.6, 3.4, 3.4);
      g.fillStyle = color;
      g.globalAlpha = 0.85;
      g.fillRect(15, y - 0.8, w * len, 1.8);
      g.globalAlpha = 1;
    }
    const notes = [["#f3cf63", -0.06], ["#ef9f84", 0.05], ["#9fd0b4", -0.03]].slice(0, w > 90 ? 3 : 1);
    notes.forEach(([color, turn], i) => {
      g.save();
      g.translate(w - 14 - i * 15, 37 - (i % 2) * 3);
      g.rotate(turn);
      g.fillStyle = "rgba(30,20,10,0.2)";
      g.fillRect(-5, -4.6, 11.6, 11.6);
      g.fillStyle = color;
      g.fillRect(-6, -6, 11.6, 11.6);
      g.fillStyle = "rgba(50,36,16,0.4)";
      for (const dy of [-3, -0.4, 2.2]) g.fillRect(-4, dy, dy > 1 ? 4.6 : 7.4, 0.9);
      g.restore();
    });
    g.fillStyle = ROOM.darkWood.top;
    g.fillRect(4, h + 3.4, w - 8, 2.6);
    for (const [x, color] of [[w * 0.3, "#c8574a"], [w * 0.3 + 10, "#4f7fb8"]]) {
      g.fillStyle = color;
      g.fillRect(x, h + 1.8, 7.6, 1.8);
    }
  });
}

function drawClock(g, hour) {
  onWall(g, "side", 4.62, 70, () => {
    disc(g, 1.4, 2, 12.6, 12.6, "rgba(20,30,24,0.3)");
    disc(g, 0, 0, 12.4, 12.4, ROOM.brassDark);
    disc(g, -0.5, -0.5, 11.6, 11.6, ROOM.brass);
    disc(g, 0, 0, 9.6, 9.6, "#f8f4e6");
    g.fillStyle = "#4b5b53";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      disc(g, Math.sin(a) * 7.8, -Math.cos(a) * 7.8, i % 3 ? 0.5 : 0.9, i % 3 ? 0.5 : 0.9, "#4b5b53");
    }
    const hand = (turn, len, width) => {
      const a = turn * Math.PI * 2;
      line(g, [{ x: 0, y: 0 }, { x: Math.sin(a) * len, y: -Math.cos(a) * len }], "#24332c", width);
    };
    hand(hour / 12, 4.6, 1.8);
    hand(hour % 1, 7, 1.2);
    disc(g, 0, 0, 1.2, 1.2, "#c8574a");
  });
}

function drawDoor(g, slot, hover) {
  // a mat, so you see where to step
  onTop(g, slot.x + 0.1, 0.1, 0, () => {
    g.fillStyle = "rgba(38,18,8,0.3)";
    g.fillRect(-0.02, 0.02, 0.86, 0.56);
    g.fillStyle = "#4c6a5b";
    g.fillRect(0, 0, 0.8, 0.52);
    g.strokeStyle = "rgba(236,220,180,0.7)";
    g.lineWidth = 0.03;
    g.strokeRect(0.06, 0.06, 0.68, 0.4);
  });
  onWall(g, "back", slot.x + 0.5, DOOR.h, () => {
    const { w, h } = DOOR;
    g.translate(-w / 2, 0);
    g.fillStyle = "rgba(20,32,26,0.28)";
    g.fillRect(-2, -1, w + 8, h + 1);
    g.fillStyle = hover ? "#ffd98a" : ROOM.trim;
    g.fillRect(-4, -4, w + 8, h + 4);
    g.fillStyle = "rgba(70,44,18,0.3)";
    g.fillRect(-1, -1, w + 2, h + 1);
    g.fillStyle = fade(g, 0, h, hover ? "#a87145" : "#8c5c38", hover ? "#87562f" : "#6b4426");
    g.fillRect(0, 0, w, h);
    // glass above, two panels below
    g.fillStyle = "#3a2413";
    g.fillRect(6, 6, w - 12, 22);
    g.fillStyle = fade(g, 7, 27, hover ? "#ffe7ae" : "#f4d592", hover ? "#ffd27a" : "#cf9f58");
    g.fillRect(7.4, 7.4, w - 14.8, 19.2);
    g.fillStyle = "rgba(255,255,255,0.3)";
    g.beginPath();
    g.moveTo(15, 7.4);
    g.lineTo(20, 7.4);
    g.lineTo(12, 26.6);
    g.lineTo(7.4, 26.6);
    g.fill();
    for (const x of [6, w / 2 + 1]) {
      g.fillStyle = "rgba(30,14,4,0.36)";
      g.fillRect(x, 34, w / 2 - 7, 25);
      g.fillStyle = "rgba(255,220,170,0.16)";
      g.fillRect(x + 1.3, 35.6, w / 2 - 8.3, 23.4);
    }
    disc(g, w - 4.4, 34.6, 2.5, 2.5, ROOM.brassDark);
    disc(g, w - 4.8, 34, 1.9, 1.9, "#f8d88e");
  });
}

function drawSconce(g, { wall, t }) {
  onWall(g, wall, t, SCONCE_Z, () => {
    disc(g, 0, 6.6, 3, 4, ROOM.brassDark);
    disc(g, -0.5, 6, 2.2, 3.2, ROOM.brass);
    g.fillStyle = ROOM.brassDark;
    g.fillRect(-4.6, 3.4, 9.2, 1.8);
    g.fillStyle = fade(g, -7, 4, "#fff6da", "#f0c879");
    g.beginPath();
    g.moveTo(-3.6, -7);
    g.lineTo(3.6, -7);
    g.lineTo(6, 4);
    g.lineTo(-6, 4);
    g.fill();
  });
}

const BOOKS = ["#c8574a", "#4f7fb8", "#e6b656", "#7fb08a", "#b5737c", "#e9dfc4", "#5d6f9c"];

export function drawShelf(g, x0, y0, x1, height) {
  const y1 = y0 + 0.5;
  const mid = at3((x0 + x1) / 2, y1);
  drawShadow(g, mid.x, mid.y, (x1 - x0) * 17);
  box(g, x0, y0, x1, y1, 0, height, ROOM.darkWood);
  const width = (x1 - x0) * (TILE_W / 2);
  const rows = Math.floor((height - 4) / 17);
  const p = at3(x0, y1, height);
  g.save();
  g.transform(1, 0.5, 0, 1, p.x, p.y);
  for (let r = 0; r < rows; r++) {
    const top = 4 + r * 17;
    g.fillStyle = fade(g, top, top + 14, "#1d1008", "#3c2512");
    g.fillRect(3, top, width - 6, 14);
    let x = 4.2;
    let n = 0;
    while (x < width - 8) {
      const pick = hash01(r * 7 + 3, n * 11 + Math.round(x0 * 5));
      const bw = 2.6 + Math.floor(pick * 3) * 0.9;
      const bh = 8.6 + (Math.floor(pick * 40) % 5);
      if (pick > 0.9) {
        // something that is not a book
        disc(g, x + 3, top + 10.6, 3, 3.4, ["#e6b656", "#8fc0a4"][n % 2]);
        x += 7;
      } else if (pick > 0.1) {
        g.fillStyle = BOOKS[Math.floor(pick * 97) % BOOKS.length];
        g.fillRect(x, top + 14 - bh, bw, bh);
        g.fillStyle = "rgba(255,255,255,0.22)";
        g.fillRect(x, top + 14 - bh, 0.8, bh);
        g.fillStyle = "rgba(255,240,200,0.55)";
        g.fillRect(x + 0.4, top + 16.4 - bh, bw - 0.8, 0.8);
      }
      x += bw + 0.5;
      n += 1;
    }
    g.fillStyle = "rgba(255,222,170,0.3)";
    g.fillRect(3, top + 14, width - 6, 0.9);
  }
  g.restore();
}

export function drawRoom(g, { light, hour, doors, hoverDoor, label, rugs }) {
  drawFloor(g);
  for (const tile of WINDOWS) drawSunlight(g, tile, light);
  drawRug(g, TABLE.x0 - 1.5, TABLE.y0 - 1.3, TABLE.x1 + 1.5, TABLE.y1 + 1.3, "#99463f", ROOM.brass, "#d9a154");
  for (const rug of rugs) drawSmallRug(g, rug);
  drawWalls(g);
  WINDOWS.forEach((tile, i) => drawWindow(g, tile, light, i));
  drawClock(g, hour);
  const slots = doors.map((d) => d.slot);
  const sign = boardSpan(slots);
  if (sign) drawBoard(g, label, sign);
  for (const s of sconces(slots)) drawSconce(g, s);
  for (const d of doors) drawDoor(g, d.slot, hoverDoor === d.id);
  drawShelf(g, 0.9, 0.05, 2.9, 73);
}
