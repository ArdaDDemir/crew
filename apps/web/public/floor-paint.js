// The brushes of the floor: isometric boxes, soft shadows, and light.

import { TILE_H, TILE_W, iso } from "./floor-iso.js";

// The room shares its greens and its brass with the interface around it.
export const ROOM = {
  planks: ["#c8955e", "#c08b53", "#cf9d67", "#ba8550", "#c49060"],
  slabLeft: "#845530",
  slabRight: "#643f22",
  backWall: "#64967f",
  sideWall: "#4f7d6b",
  backWood: "#93673f",
  sideWood: "#7a5230",
  cap: "#93b8a4",
  trim: "#ecdcb4",
  brass: "#e6b656",
  brassDark: "#b07f2c",
  wood: { top: "#9f6c42", left: "#835530", right: "#643f22" },
  darkWood: { top: "#764d2b", left: "#5e3c21", right: "#472c17" },
};

export const WALL_H = 98;
export const SLAB = 13;

export function hash01(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Grid position plus height, in world pixels. */
export function at3(x, y, z = 0) {
  const p = iso(x, y);
  return { x: p.x, y: p.y - z };
}

/** The middle of a tile: where things and people stand. */
export const spot = (tile) => iso(tile.x + 0.5, tile.y + 0.5);

export function trace(g, points) {
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
}

export function poly(g, points, fill) {
  trace(g, points);
  g.fillStyle = fill;
  g.fill();
}

export function line(g, points, color, width = 1) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = "round";
  g.lineCap = "round";
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.stroke();
}

/** A gradient from top to bottom, for paint and for shade. */
export function fade(g, y0, y1, from, to) {
  const fill = g.createLinearGradient(0, y0, 0, y1);
  fill.addColorStop(0, from);
  fill.addColorStop(1, to);
  return fill;
}

/** An isometric box: the three faces the camera sees, darker toward the floor, with lit edges. */
export function box(g, x0, y0, x1, y1, z0, z1, { top, left, right }) {
  const faces = [
    [[at3(x0, y1, z1), at3(x1, y1, z1), at3(x1, y1, z0), at3(x0, y1, z0)], left],
    [[at3(x1, y1, z1), at3(x1, y0, z1), at3(x1, y0, z0), at3(x1, y1, z0)], right],
  ];
  for (const [points, color] of faces) {
    poly(g, points, color);
    const ys = points.map((p) => p.y);
    g.fillStyle = fade(g, Math.min(...ys), Math.max(...ys), "rgba(24,12,10,0)", "rgba(24,12,10,0.3)");
    g.fill();
  }
  poly(g, [at3(x0, y0, z1), at3(x1, y0, z1), at3(x1, y1, z1), at3(x0, y1, z1)], top);
  line(g, [at3(x0, y1, z1), at3(x1, y1, z1), at3(x1, y0, z1)], "rgba(255,236,200,0.32)", 0.8);
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function disc(g, x, y, rx, ry, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

/** Draws in a wall's own plane. Local x runs along the wall, local y runs down. */
export function onWall(g, wall, tile, z, draw) {
  const p = wall === "back" ? at3(tile, 0, z) : at3(0, tile, z);
  g.save();
  g.transform(1, wall === "back" ? 0.5 : -0.5, 0, 1, p.x, p.y);
  draw(g);
  g.restore();
}

/** Draws flat on a surface of height z: local x and y are tiles. */
export function onTop(g, x, y, z, draw) {
  const p = at3(x, y, z);
  g.save();
  g.transform(TILE_W / 2, TILE_H / 2, -TILE_W / 2, TILE_H / 2, p.x, p.y);
  draw(g);
  g.restore();
}

/** Dark under the thing, soft at the edge. `w` is the half width of what stands there. */
export function drawShadow(g, x, y, w, alpha = 0.42) {
  g.save();
  g.translate(x + w * 0.12, y + w * 0.04);
  g.scale(1, 0.5);
  const r = w * 1.35;
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, r);
  fill.addColorStop(0, `rgba(38,18,10,${alpha})`);
  fill.addColorStop(0.55, `rgba(38,18,10,${alpha * 0.72})`);
  fill.addColorStop(1, "rgba(38,18,10,0)");
  g.fillStyle = fill;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
}

/** A round light. `flat` squeezes it onto the floor. */
export function glow(g, x, y, r, rgb, alpha, flat = 1) {
  g.save();
  g.translate(x, y);
  g.scale(1, flat);
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, r);
  fill.addColorStop(0, `rgba(${rgb},${alpha})`);
  fill.addColorStop(0.45, `rgba(${rgb},${alpha * 0.45})`);
  fill.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fill;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
}
