// What stands in the room: the table and what is on it, chairs, and the furniture you place.

import { DESK_LAMP, LAPTOP_W, TABLE, laptopSpot, tableThings } from "./floor-iso.js";
import { ROOM, at3, box, disc, drawShadow, fade, glow, hash01, line, onTop, poly, roundRect, spot } from "./floor-paint.js";
import { drawShelf } from "./floor-room.js";

export const POSE_LIGHT = { thinking: "195,163,239", working: "124,196,242", writing: "242,196,107" };
const MUGS = ["#c8574a", "#4f7fb8", "#e6b656", "#5f9a6a", "#8d6aa8", "#d98a5a"];

function drawPlant(g, x, y, sway) {
  drawShadow(g, x, y, 15);
  // leaves behind the pot's rim first, so the front ones overlap them
  const leaf = (turn, len, width, dark, light) => {
    g.save();
    g.translate(x, y - 18);
    g.rotate(turn + sway * (0.5 + len / 60));
    line(g, [{ x: 0, y: 0 }, { x: 0, y: -len * 0.4 }], "#3c6b47", 1.4);
    const fill = g.createLinearGradient(-width, 0, width, 0);
    fill.addColorStop(0, light);
    fill.addColorStop(0.5, light);
    fill.addColorStop(0.5, dark);
    fill.addColorStop(1, dark);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, -len * 0.25);
    g.bezierCurveTo(-width * 1.3, -len * 0.45, -width * 0.9, -len * 0.85, 0, -len);
    g.bezierCurveTo(width * 0.9, -len * 0.85, width * 1.3, -len * 0.45, 0, -len * 0.25);
    g.fill();
    line(g, [{ x: 0, y: -len * 0.28 }, { x: 0, y: -len * 0.92 }], "rgba(220,244,200,0.45)", 0.7);
    g.restore();
  };
  leaf(-1.25, 27, 6, "#2f6a48", "#3d8159");
  leaf(1.25, 27, 6, "#2c6344", "#3a7b54");
  leaf(-0.15, 46, 6.6, "#34724e", "#458a61");
  leaf(-0.72, 37, 6.8, "#3a7f57", "#4f9a6d");
  leaf(0.66, 38, 6.8, "#367751", "#4a9367");
  leaf(-0.38, 30, 6.4, "#46906a", "#63b183");
  leaf(0.3, 32, 6.4, "#418a63", "#5aa87a");
  const pot = g.createLinearGradient(x - 11, 0, x + 11, 0);
  pot.addColorStop(0, "#e6a878");
  pot.addColorStop(0.4, "#d08e5e");
  pot.addColorStop(1, "#8f5632");
  g.fillStyle = pot;
  g.beginPath();
  g.moveTo(x - 9.5, y - 15);
  g.lineTo(x + 9.5, y - 15);
  g.lineTo(x + 7, y);
  g.quadraticCurveTo(x, y + 4, x - 7, y);
  g.fill();
  roundRect(g, x - 10.8, y - 19, 21.6, 5, 2);
  g.fill();
  g.fillStyle = "rgba(60,26,8,0.3)";
  g.fillRect(x - 9.4, y - 14, 18.8, 1.4);
  disc(g, x, y - 18.4, 8.4, 1.7, "#4a2c18");
}

function drawLamp(g, x, y, lamps) {
  drawShadow(g, x, y, 11);
  disc(g, x, y, 9, 4.5, ROOM.brassDark);
  disc(g, x, y - 1.6, 9, 4.5, ROOM.brass);
  disc(g, x - 2, y - 2.4, 4, 1.6, "rgba(255,244,210,0.6)");
  g.fillStyle = ROOM.brassDark;
  g.fillRect(x - 1.5, y - 58, 3, 56);
  g.fillStyle = "#f8dc9c";
  g.fillRect(x - 1.5, y - 58, 1.1, 56);
  const shade = g.createLinearGradient(x - 14, 0, x + 14, 0);
  const lit = lamps > 0.3;
  shade.addColorStop(0, lit ? "#fff3cf" : "#f4e6c2");
  shade.addColorStop(0.45, lit ? "#ffedbb" : "#eedcb0");
  shade.addColorStop(1, lit ? "#f0c678" : "#cdb17e");
  g.fillStyle = shade;
  g.beginPath();
  g.moveTo(x - 7.5, y - 76);
  g.lineTo(x + 7.5, y - 76);
  g.lineTo(x + 14, y - 56);
  g.quadraticCurveTo(x, y - 51.6, x - 14, y - 56);
  g.fill();
  disc(g, x, y - 76, 7.5, 1.8, "#fffbe9");
  line(g, [{ x: x - 13.6, y: y - 56.4 }, { x: x - 6, y: y - 54.2 }, { x: x + 6, y: y - 54.2 }, { x: x + 13.6, y: y - 56.4 }], ROOM.brassDark, 1);
}

function drawSofa(g, { x, y }) {
  const cloth = { top: "#c06a5e", left: "#a04d45", right: "#7e3a34" };
  const frame = { top: "#b35a50", left: "#8f423b", right: "#70322d" };
  const mid = spot({ x, y });
  drawShadow(g, mid.x + 2, mid.y + 4, 34);
  for (const [fx, fy] of [[0.12, 1.24], [0.9, 1.24], [0.9, -0.26]]) box(g, x + fx, y + fy, x + fx + 0.08, y + fy + 0.08, 0, 4, ROOM.darkWood);
  box(g, x + 0.04, y - 0.35, x + 0.32, y + 1.35, 3, 33, frame);
  box(g, x + 0.3, y - 0.35, x + 1, y - 0.12, 3, 22, frame);
  box(g, x + 0.3, y - 0.12, x + 0.98, y + 1.12, 3, 9, frame);
  // two seat cushions
  for (const c of [-0.1, 0.51]) box(g, x + 0.3, y + c, x + 1, y + c + 0.59, 9, 16, cloth);
  const p = at3(x + 0.44, y + 0.12, 22);
  g.save();
  g.translate(p.x, p.y);
  g.rotate(-0.25);
  g.fillStyle = fade(g, -8, 8, "#f0cf86", "#c99a47");
  roundRect(g, -8, -8, 15, 14, 4);
  g.fill();
  line(g, [{ x: -5, y: -1 }, { x: 4, y: -1 }], "rgba(120,80,20,0.35)", 1);
  g.restore();
  box(g, x + 0.3, y + 1.12, x + 1, y + 1.35, 3, 22, frame);
}

export function drawFurniture(g, item, { lamps = 0, sway = 0 } = {}) {
  const p = spot(item);
  if (item.kind === "plant") {
    drawPlant(g, p.x, p.y + 4, sway);
  } else if (item.kind === "lamp") {
    drawLamp(g, p.x, p.y, lamps);
  } else if (item.kind === "sofa") {
    drawSofa(g, item);
  } else if (item.kind === "shelf") {
    drawShelf(g, item.x + 0.05, item.y + 0.1, item.x + 0.95, 56);
  }
}

// ---------- the table ----------

function drawDeskLamp(g, x, y, lamps) {
  const p = at3(x, y, TABLE.height);
  disc(g, p.x + 1, p.y + 0.8, 7, 3.4, "rgba(38,18,8,0.3)");
  disc(g, p.x, p.y, 6, 3, ROOM.brassDark);
  disc(g, p.x, p.y - 1, 6, 3, ROOM.brass);
  g.fillStyle = ROOM.brassDark;
  g.fillRect(p.x - 1, p.y - 18, 2, 17);
  g.fillStyle = "#f8dc9c";
  g.fillRect(p.x - 1, p.y - 18, 0.8, 17);
  g.fillStyle = lamps > 0.3 ? "#fff0bd" : "#f3e3b6";
  g.beginPath();
  g.ellipse(p.x, p.y - 16.2, 11.4, 3, 0, 0, Math.PI * 2);
  g.fill();
  const glass = g.createLinearGradient(p.x - 12, 0, p.x + 12, 0);
  glass.addColorStop(0, "#4fa37c");
  glass.addColorStop(0.3, "#8ad0ac");
  glass.addColorStop(0.5, "#388463");
  glass.addColorStop(1, "#1f5740");
  g.fillStyle = glass;
  g.beginPath();
  g.ellipse(p.x, p.y - 16.6, 12.4, 8, 0, Math.PI, 0);
  g.fill();
  disc(g, p.x, p.y - 24.6, 1.5, 1.5, ROOM.brass);
}

/** `beat` counts up while they work, so the lines on the screen move. */
function drawLaptop(g, { along, inward, edge, hinge, from: u, z }, pose, beat) {
  const lid = 16;
  const w = LAPTOP_W;
  const p = (a, b, h) => (along ? at3(a, b, z + h) : at3(b, a, z + h));
  const flat = (a0, a1, b0, b1, h) => [p(a0, b0, h), p(a1, b0, h), p(a1, b1, h), p(a0, b1, h)];
  poly(g, flat(u - 0.04, u + w + 0.06, edge + inward * 0.02, hinge + inward * 0.06, 0), "rgba(38,18,8,0.28)");
  const facesUs = inward < 0;
  poly(g, flat(u, u + w, edge, hinge, 1.2), facesUs ? "#c3ccc8" : "#a9b4af");
  if (facesUs) {
    poly(g, flat(u + 0.06, u + w - 0.06, edge + inward * 0.2, hinge - inward * 0.04, 1.3), "#59655f");
    poly(g, flat(u + 0.22, u + w - 0.22, edge + inward * 0.04, edge + inward * 0.16, 1.3), "#aab5b0");
  }
  // the lid leans back a little
  const top = hinge + inward * 0.12;
  const at = (a, h) => p(a, hinge + (top - hinge) * (h / lid), h);
  const pane = (a0, a1, h0, h1) => [at(a0, h1), at(a1, h1), at(a1, h0), at(a0, h0)];
  poly(g, pane(u, u + w, 1, lid), facesUs ? "#27352f" : "#c9d3ce");
  line(g, [at(u, lid), at(u + w, lid)], "rgba(255,255,255,0.6)", 0.8);
  const busy = POSE_LIGHT[pose];
  if (!facesUs) {
    const c = at(u + w / 2, lid * 0.55);
    disc(g, c.x, c.y, 1.9, 2.2, busy ? `rgb(${busy})` : "#aab5b0");
    return;
  }
  poly(g, pane(u + 0.04, u + w - 0.04, 2.6, lid - 1.4), busy ? "#1b2a38" : "#43575a");
  if (!busy) return;
  for (let row = 0; row < 4; row++) {
    const h = lid - 3.6 - row * 2.7;
    const len = 0.14 + hash01(row + beat, 3) * 0.34;
    const from = u + 0.09 + (hash01(row + beat, 8) > 0.6 ? 0.07 : 0);
    line(g, [at(from, h), at(Math.min(from + len, u + w - 0.1), h)], `rgba(${busy},0.95)`, 1.1);
  }
}

function drawMug(g, x, y, color) {
  const p = at3(x, y, TABLE.height);
  disc(g, p.x + 1, p.y + 0.5, 4.6, 2.2, "rgba(38,18,8,0.3)");
  g.strokeStyle = color;
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(p.x + 3.6, p.y - 3.4, 2, -1.3, 1.5);
  g.stroke();
  g.fillStyle = color;
  g.fillRect(p.x - 3.2, p.y - 6.4, 6.4, 6);
  disc(g, p.x, p.y - 0.4, 3.2, 1.5, color);
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fillRect(p.x - 2.6, p.y - 5.8, 1.1, 5);
  disc(g, p.x, p.y - 6.4, 3.2, 1.5, "#f4ecd9");
  disc(g, p.x, p.y - 6.3, 2.4, 1, "#5a3520");
}

function drawPapers(g, x, y, turn) {
  onTop(g, x, y, TABLE.height + 0.3, () => {
    for (const [dx, dy, r, color] of [[0.04, 0.04, 0.12, "rgba(38,18,8,0.28)"], [0, 0, 0.1, "#e9e2cd"], [0, 0, 0, "#fbf7ea"]]) {
      g.save();
      g.translate(dx, dy);
      g.rotate(turn + r);
      g.fillStyle = color;
      g.fillRect(-0.16, -0.22, 0.32, 0.44);
      g.restore();
    }
    g.rotate(turn);
    g.fillStyle = "rgba(60,80,90,0.55)";
    for (let i = 0; i < 5; i++) g.fillRect(-0.12, -0.16 + i * 0.07, i === 4 ? 0.12 : 0.23, 0.02);
  });
}

export function drawTable(g, members, { lamps, beat }) {
  const { x0, y0, x1, y1, height } = TABLE;
  for (const [d, a] of [[0.3, 0.1], [0.16, 0.14], [0, 0.18]]) {
    poly(g, [at3(x0 + 0.1 - d, y0 + 0.2 - d), at3(x1 + 0.15 + d, y0 + 0.2 - d), at3(x1 + 0.15 + d, y1 + 0.2 + d), at3(x0 + 0.1 - d, y1 + 0.2 + d)], `rgba(38,16,8,${a})`);
  }
  const leg = (x, y) => box(g, x, y, x + 0.22, y + 0.22, 0, height - 5, ROOM.darkWood);
  leg(x0 + 0.15, y1 - 0.38);
  leg(x1 - 0.38, y0 + 0.15);
  leg(x1 - 0.38, y1 - 0.38);
  box(g, x0 + 0.14, y0 + 0.14, x1 - 0.14, y1 - 0.14, height - 9, height - 5, ROOM.darkWood);
  box(g, x0, y0, x1, y1, height - 5, height, ROOM.wood);
  for (let i = 0; i < 15; i++) {
    const y = y0 + 0.08 + (i / 15) * (y1 - y0 - 0.1);
    const from = x0 + hash01(i, 4) * 1.6;
    const to = x1 - hash01(i, 9) * 1.6;
    line(g, [at3(from, y, height), at3((from + to) / 2, y + 0.03, height), at3(to, y, height)], i % 3 ? "rgba(84,46,20,0.18)" : "rgba(255,222,172,0.16)", 0.8);
  }
  drawPapers(g, x0 + 1.75, y0 + 0.85, 0.5);
  drawPapers(g, x0 + 3.6, y0 + 1.05, -0.25);
  const seated = members.filter((m) => m.atTable);
  const seats = seated.map((m) => ({ ...m.at, dir: m.dir }));
  for (const { kind, i, x, y } of tableThings(seats)) {
    if (kind === "lamp") drawDeskLamp(g, x, y, lamps);
    else if (kind === "mug") drawMug(g, x, y, MUGS[i % MUGS.length]);
    else drawLaptop(g, laptopSpot(seats[i]), seated[i].pose, beat);
  }
}

/** Whoever works away from the table has it on their knees. From behind you do not see it. */
export function drawKneeLaptop(g, { at, dir, pose }, beat) {
  const spot = laptopSpot({ ...at, dir }, false);
  if (spot.inward > 0) drawLaptop(g, spot, pose, beat);
}

export function drawChair(g, tile, dir) {
  const { x, y } = tile;
  const seat = { top: "#4d8570", left: "#386854", right: "#2a5041" };
  const s = 0.2;
  const e = 0.8;
  const backrest = {
    front: [s, s, e, s + 0.13],
    back: [s, e - 0.13, e, e],
    "side-r": [s, s, s + 0.13, e],
    "side-l": [e - 0.13, s, e, e],
  }[dir];
  const rest = () => {
    const [bx, by] = [x + (backrest[0] + backrest[2]) / 2, y + (backrest[1] + backrest[3]) / 2];
    box(g, bx - 0.05, by - 0.05, bx + 0.05, by + 0.05, 10, 18, ROOM.darkWood);
    box(g, x + backrest[0], y + backrest[1], x + backrest[2], y + backrest[3], 16, 37, seat);
  };
  return {
    under() {
      const p = spot(tile);
      drawShadow(g, p.x, p.y + 2, 19);
      for (const [dx, dy] of [[0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28]]) {
        line(g, [at3(x + 0.5, y + 0.5, 3), at3(x + 0.5 + dx, y + 0.5 + dy, 1)], "#2c2f2c", 2.2);
      }
      line(g, [at3(x + 0.5, y + 0.5, 2), at3(x + 0.5, y + 0.5, 10)], "#3c413d", 2.6);
      box(g, x + s, y + s, x + e, y + e, 9, 14, seat);
      if (dir === "front" || dir === "side-r") rest();
    },
    // a back turned to the camera hides part of the person
    over() {
      if (dir === "back" || dir === "side-l") rest();
    },
  };
}

// ---------- light ----------

/** Everything that shines. `soft` light has no bright core, and `always` light is there by day too. */
export function lightsOf({ members, you, furniture, sconces }) {
  const lights = sconces.map((s) => ({ x: s.x, y: s.y, r: 84, rgb: "255,206,132", power: 0.72 }));
  const desk = at3(DESK_LAMP.x, DESK_LAMP.y, TABLE.height);
  lights.push({ x: desk.x, y: desk.y - 6, r: 130, rgb: "255,214,142", power: 0.95, flat: 0.62 });
  // it reaches the whole table and the people around it
  const middle = at3((TABLE.x0 + TABLE.x1) / 2, (TABLE.y0 + TABLE.y1) / 2, 20);
  lights.push({ x: middle.x, y: middle.y, r: 250, rgb: "255,210,150", power: 0.6, flat: 0.6, soft: true });
  for (const f of furniture) {
    if (f.kind !== "lamp") continue;
    const p = spot(f);
    lights.push({ x: p.x, y: p.y - 62, r: 74, rgb: "255,216,150", power: 0.7 });
    lights.push({ x: p.x, y: p.y, r: 128, rgb: "255,206,132", power: 0.8, flat: 0.5 });
  }
  for (const at of [you, ...members.map((m) => m.at)]) {
    // nobody disappears in a dark corner
    const p = spot(at);
    lights.push({ x: p.x, y: p.y - 34, r: 58, rgb: "226,214,206", power: 0.42, soft: true });
  }
  for (const m of members) {
    if (!POSE_LIGHT[m.pose]) continue;
    const p = spot(m.at);
    lights.push({ x: p.x, y: p.y - 30, r: 42, rgb: POSE_LIGHT[m.pose], power: 0.55, always: true });
  }
  return lights;
}

/** The bright cores, added on top after the room is darkened. */
export function drawGlows(g, lights, lamps) {
  g.save();
  g.globalCompositeOperation = "screen";
  for (const l of lights) if (!l.soft) glow(g, l.x, l.y, l.r * 0.42, l.rgb, (l.always ? 0.42 : 0.5 * lamps) * l.power, l.flat ?? 1);
  g.restore();
}
