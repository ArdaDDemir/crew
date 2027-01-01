// Crew office floor: an isometric cutaway of one room, drawn on a canvas (ADR-0063, ADR-0076).
// The loop, the camera, labels, and input. The pictures come from floor-room.js,
// floor-things.js and floor-people.js. Layout and pathing live in floor-iso.js.

import {
  COLS,
  ROWS,
  TABLE,
  buildBlocked,
  clampZoom,
  doorSlots,
  findPath,
  inRoom,
  iso,
  lightFor,
  placeLabels,
  screenToTile,
  seatSlot,
  walkDuration,
  youHome,
} from "./floor-iso.js";
import { ROOM, SLAB, WALL_H, at3, disc, drawShadow, glow, poly, roundRect, spot } from "./floor-paint.js";
import { SPRITE_FOOT, SPRITE_W, WALK_FRAMES, charSprite } from "./floor-people.js";
import { DOOR, drawBeams, drawRoom, drawSmallRug, sconces, traceRoom } from "./floor-room.js";
import { POSE_LIGHT, drawChair, drawFurniture, drawGlows, drawKneeLaptop, drawTable, lightsOf } from "./floor-things.js";

/** The fixed bookshelf stands on these tiles. */
const DECOR_TILES = [
  { x: 1, y: 0 },
  { x: 2, y: 0 },
];

/** World size of one unit of a character. */
const CELL = 0.72;
const HEAD_TOP = (SPRITE_FOOT - 7) * CELL;

const LABEL_FONT = '600 11px "IBM Plex Sans", system-ui, sans-serif';
const BUBBLE_FONT = '500 12px "IBM Plex Sans", system-ui, sans-serif';

function hashFrame(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// ---------- people ----------

/** How long a note is in the air. */
const NOTE_MS = 850;
const NOTE_GAP_MS = 160;

/** A folded note on its way from one desk to another. `k` is how far it is, from 0 to 1. */
function drawNote(g, a, b, k) {
  const ease = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
  const lift = 34 + Math.sin(Math.PI * ease) * 46;
  const x = a.x + (b.x - a.x) * ease;
  const ground = a.y + (b.y - a.y) * ease;
  drawShadow(g, x, ground, 6);
  g.save();
  g.translate(x, ground - lift);
  g.rotate(Math.sin(k * 9) * 0.22);
  g.fillStyle = "#f7f1de";
  g.fillRect(-8, -5.5, 16, 11);
  g.strokeStyle = "#b9ad8c";
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(-8, -5.5);
  g.lineTo(0, 1);
  g.lineTo(8, -5.5);
  g.stroke();
  g.fillStyle = ROOM.brass;
  g.fillRect(-1.5, -0.5, 3, 3);
  g.restore();
}

/** One pixel of the sprite is one pixel of the screen, so faces stay sharp at every zoom. */
function drawSprite(g, look, pose, dir, frame, p, sink = 0) {
  const { a: scale, e, f } = g.getTransform();
  const sprite = charSprite(look ?? {}, pose, dir, frame, Math.round(CELL * scale * 100) / 100);
  const x = Math.round((p.x - (SPRITE_W / 2) * CELL) * scale + e);
  const y = Math.round((p.y - SPRITE_FOOT * CELL + 2 + sink) * scale + f);
  g.drawImage(sprite, (x - e) / scale, (y - f) / scale, sprite.width / scale, sprite.height / scale);
}

function plain(text) {
  return String(text).replace(/[`*#>|]/g, "").replace(/\s+/g, " ").trim();
}

export function createFloor(canvas, handlers = {}) {
  // An opaque canvas. The room is darkened with "multiply", which needs something under every pixel.
  const ctx = canvas.getContext("2d", { alpha: false });
  const paper = getComputedStyle(document.body).backgroundColor;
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
    notes: [],
    dragging: null,
  };
  let sizedFor = "";
  let userMoved = false;
  let dpr = 1;
  /** How many pixels of the screen the canvas covers, as the browser says. */
  let covers = null;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    // The CSS size gives a number that is often off by one, and then every pixel is a mix of two.
    const pixels = (css, exact) => {
      const guess = Math.max(1, Math.round(css * dpr));
      return Math.abs(exact - guess) <= 2 ? exact : guess;
    };
    canvas.width = pixels(canvas.clientWidth || 300, covers?.inlineSize);
    canvas.height = pixels(canvas.clientHeight || 240, covers?.blockSize);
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
    const measured = [canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio, covers?.inlineSize, covers?.blockSize].join();
    if (measured === sizedFor) return;
    sizedFor = measured;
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

  const size = { w: bounds.right - bounds.left, h: bounds.bottom - bounds.top };
  /** A picture of the whole room, painted again only when `key` or the scale changes. */
  function kept() {
    const image = document.createElement("canvas");
    let last = "";
    return (g0, key, scale, paint) => {
      const put = () => g0.drawImage(image, bounds.left, bounds.top, image.width / scale, image.height / scale);
      if (`${scale}|${key}` === last) return put();
      last = `${scale}|${key}`;
      image.width = Math.ceil(size.w * scale);
      image.height = Math.ceil(size.h * scale);
      const g = image.getContext("2d");
      g.scale(scale, scale);
      g.translate(-bounds.left, -bounds.top);
      paint(g);
      put();
    };
  }
  const shell = kept();
  const darkness = kept();

  /** The hour in steps of five minutes: the light moves, but not in every frame. */
  function clockHour() {
    const now = new Date();
    return now.getHours() + Math.floor(now.getMinutes() / 5) / 12;
  }

  function drawShell(g0, hour, light) {
    const hoverDoor = S.hover?.kind === "door" ? S.hover.id : "";
    const fonts = document.fonts?.status ?? "";
    const rugs = S.furniture.filter((f) => f.kind === "rug");
    const at = rugs.map((r) => `${r.x},${r.y}`);
    const key = [S.doors.map((d) => d.id).join(), hoverDoor, S.roomLabel, hour, fonts, ...at].join("|");
    shell(g0, key, g0.getTransform().a, (g) => drawRoom(g, { light, hour, doors: S.doors, hoverDoor, label: S.roomLabel || "Crew", rugs }));
  }

  /** What the light leaves of each colour. White changes nothing, so it is white outside the room. */
  function drawShade(g0, hour, light, lights) {
    const lit = lights.filter((l) => l.always || light.lamps > 0);
    const key = [hour, ...lit.map((l) => `${l.x},${l.y},${l.rgb}`)].join("|");
    darkness(g0, key, 1, (g) => {
      g.fillStyle = "#fff";
      g.fillRect(bounds.left, bounds.top, size.w, size.h);
      traceRoom(g);
      g.fillStyle = g.strokeStyle = `rgb(${light.ambient.join()})`;
      // over the edge and fading out, or the walls get a pale outline at night
      for (const [width, alpha] of [[14, 0.12], [10, 0.2], [6, 0.35], [3, 1]]) {
        g.globalAlpha = alpha;
        g.lineWidth = width;
        g.stroke();
      }
      g.fill();
      g.globalCompositeOperation = "lighter";
      for (const l of lit) glow(g, l.x, l.y, l.r, l.rgb, l.power * (l.always ? 0.6 : light.lamps), l.flat ?? 1);
    });
  }

  // ---------- people ----------

  function restFrame(id, now) {
    if (still) return 0;
    const t = now + (hashFrame(id) % 5000);
    if (t % 4300 < 130) return 2; // a blink
    return Math.floor(t / 900) % 2;
  }

  function drawMember(g, m, now, beat) {
    const p = spot(m.at);
    const chair = drawChair(g, m.at, m.dir);
    chair.under();
    const busy = m.pose !== "idle";
    const frame = busy && !still ? Math.floor(now / 130 + hashFrame(m.id)) % 4 : busy ? 0 : restFrame(m.id, now);
    drawSprite(g, m.look, busy ? "type" : "sit", m.dir, frame, p, 2);
    if (busy && !m.atTable) drawKneeLaptop(g, m, beat);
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
    disc(g, p.x, p.y + 1, 20, 10, "rgba(230,182,86,0.24)");
    g.strokeStyle = "#f6cf7c";
    g.lineWidth = 1.8;
    g.beginPath();
    g.ellipse(p.x, p.y + 1, 20, 10, 0, 0, Math.PI * 2);
    g.stroke();
    drawShadow(g, p.x, p.y + 1, 13);
    const frame = y.path ? Math.floor(now / 75) % WALK_FRAMES : restFrame("you", now);
    drawSprite(g, y.look, y.path ? "walk" : "idle", y.face, frame, p);
  }

  function deskOf(id) {
    return id === "you" ? S.you.at : S.members.find((m) => m.id === id)?.at;
  }

  function drawNotes(g, now) {
    S.notes = S.notes.filter((note) => now < note.t0 + NOTE_MS);
    for (const { from, to, t0 } of S.notes) {
      const [a, b] = [deskOf(from), deskOf(to)];
      if (a && b && now >= t0) drawNote(g, spot(a), spot(b), (now - t0) / NOTE_MS);
    }
  }

  /** Work is handed over with a mention, so a mention is what flies. Not one inside code (ADR-0043). */
  function sendNotes(from, text, sent) {
    const named = [...text.replace(/`[^`]*`/g, " ").matchAll(/@([a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase());
    const everyone = named.includes("everyone");
    let to = S.members.filter((m) => everyone || named.includes(m.id));
    if (from === "you" && !named.length) to = S.members.filter((m) => m.lead || S.members.length === 1);
    for (const { id } of to) {
      if (id === from || sent.has(id)) continue;
      S.notes.push({ from, to: id, t0: performance.now() + sent.size * NOTE_GAP_MS });
      sent.add(id);
    }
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
    g.save();
    g.shadowColor = "rgba(6,14,11,0.5)";
    g.shadowBlur = 5;
    g.shadowOffsetY = 1;
    g.fillStyle = tag.fill;
    roundRect(g, box.x, box.y, box.w, box.h, 6);
    g.fill();
    g.restore();
    if (tag.dot) disc(g, box.x + 9, box.y + box.h / 2, 3, 3, `rgb(${tag.dot})`);
    g.fillStyle = tag.color;
    g.textAlign = "center";
    g.fillText(tag.text, box.x + (box.w + (tag.dot ? 9 : 0)) / 2, box.y + 12.5);
  }

  function drawBubble(g, box, bubble) {
    g.font = BUBBLE_FONT;
    const tipX = Math.max(box.x + 12, Math.min(box.x + box.w - 12, bubble.x));
    g.save();
    g.shadowColor = "rgba(6,14,11,0.45)";
    g.shadowBlur = 10;
    g.shadowOffsetY = 3;
    g.fillStyle = "#fbf7ea";
    roundRect(g, box.x, box.y, box.w, box.h, 9);
    g.moveTo(tipX - 5, box.y + box.h - 0.5);
    g.lineTo(tipX, box.y + box.h + 5.5);
    g.lineTo(tipX + 5, box.y + box.h - 0.5);
    g.fill();
    g.restore();
    g.fillStyle = "#1c2b24";
    g.textAlign = "left";
    bubble.lines.forEach((line, i) => g.fillText(line, box.x + 9, box.y + 17 + i * 15));
  }

  function drawLabels(g, now) {
    const tags = [];
    const bubbles = [];
    const dark = "rgba(16,32,26,0.86)";
    g.font = LABEL_FONT;
    const tag = (p, text, color, fill = dark, dot = "") =>
      tags.push({ x: p.x, y: p.y, w: g.measureText(text).width + (dot ? 22 : 13), h: 18, text, color, fill, dot });
    for (const d of S.doors) tag(toScreen(at3(d.slot.x + 0.5, 0, DOOR.h + 4)), `#${d.label}`, "#f4f1e6");
    const people = S.members.map((m) => ({ m, p: spot(m.at) })).sort((a, b) => b.p.y - a.p.y);
    for (const { m, p } of people) {
      const hovered = S.hover?.kind === "person" && S.hover.id === m.id;
      const ink = hovered ? "#1c2b24" : m.lead ? "#f1cf8b" : "#eef2ea";
      tag(toScreen({ x: p.x, y: p.y - HEAD_TOP }), m.name, ink, hovered ? "#fbf7ea" : dark, POSE_LIGHT[m.pose]);
    }
    const you = spot(S.you.at);
    tag(toScreen({ x: you.x, y: you.y - HEAD_TOP - 4 }), "You", "#241a05", ROOM.brass);

    g.font = BUBBLE_FONT;
    const small = canvas.clientWidth < 520;
    // the more people talk, the less room there is for each
    const most = small ? 1 : S.bubbles.size > 2 ? 2 : 3;
    for (const { m, p } of [...people, { m: { id: "you", activityShort: "" }, p: you }]) {
      const said = S.bubbles.get(m.id);
      const age = said ? now - said.t0 : Infinity;
      let text = m.activityShort;
      if (said && age < said.keepMs) text = still ? said.text : said.text.slice(0, Math.ceil((age / 1000) * 45));
      if (!text) continue;
      const lines = wrap(g, text, small ? 124 : 190, most);
      const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 18;
      const top = toScreen({ x: p.x, y: p.y - HEAD_TOP });
      bubbles.push({ x: top.x, y: top.y - 23, w, h: lines.length * 15 + 9, lines });
    }

    const room = { width: canvas.clientWidth, height: canvas.clientHeight };
    const boxes = placeLabels([...tags, ...bubbles], room);
    tags.forEach((t, i) => drawTag(g, boxes[i], t));
    bubbles.forEach((b, i) => drawBubble(g, boxes[tags.length + i], b));
  }

  // ---------- frame ----------

  let lastFrameAt = 0;
  let lastPaintAt = 0;
  let inTick = false;
  let nextFrame = 0;
  function tick(now) {
    if (inTick) return;
    inTick = true;
    lastFrameAt = now;
    try {
      // People at rest move twice a second, and a bubble is typed at 45 letters a second.
      // Only what crosses the floor needs every frame, and a screen may ask for 180 of them.
      const moves = S.you.path || S.dragging || S.dirty || S.notes.length;
      if (moves || now - lastPaintAt > (S.bubbles.size ? 30 : 90)) {
        lastPaintAt = now;
        S.dirty = false;
        tickInner(now);
      }
    } catch (err) {
      console.error("floor game error", err);
    }
    inTick = false;
    // The watchdog ends up here too. Without this, a tab in the background gets one more loop every second.
    cancelAnimationFrame(nextFrame);
    nextFrame = requestAnimationFrame(tick);
  }

  // rAF is throttled or paused in some WebView2 states (occluded window, hidden
  // tab, headless). A watchdog keeps the scene alive regardless.
  setInterval(() => {
    if (!inTick && performance.now() - lastFrameAt > 250) tick(performance.now());
  }, 32);

  function tickInner(now) {
    resizeIfNeeded();
    const g = ctx;
    g.fillStyle = paper;
    g.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    for (const [id, b] of S.bubbles) if (now - b.t0 > b.keepMs) S.bubbles.delete(id);
    stepYou(now);

    g.save();
    // the room starts on a whole pixel, so its picture is copied and not stretched
    const corner = toScreen({ x: bounds.left, y: bounds.top });
    g.translate(Math.round(corner.x * dpr) / dpr, Math.round(corner.y * dpr) / dpr);
    g.scale(S.cam.z, S.cam.z);
    g.translate(-bounds.left, -bounds.top);
    const hour = clockHour();
    const light = lightFor(hour);
    const scene = { lamps: light.lamps, sway: still ? 0 : Math.sin(now / 1400) * 0.025, beat: still ? 0 : Math.floor(now / 420) };
    const lights = lightsOf({ members: S.members, you: S.you.at, furniture: S.furniture, sconces: sconces(S.doors.map((d) => d.slot)) });
    g.imageSmoothingQuality = "high";
    // the ground the room stands on
    const foot = at3(COLS / 2, ROWS / 2, -SLAB);
    glow(g, foot.x, foot.y + 22, 380, "3,9,7", 0.85, 0.5);
    drawShell(g, hour, light);

    if (S.hover?.kind === "tile") {
      const { x, y } = S.hover;
      g.globalAlpha = 0.65;
      if (S.hold === "rug") drawSmallRug(g, S.hover);
      g.globalAlpha = 1;
      poly(g, [at3(x, y), at3(x + 1, y), at3(x + 1, y + 1), at3(x, y + 1)], S.hold ? "rgba(230,182,86,0.45)" : "rgba(255,240,205,0.28)");
    }

    // Painter's order. The table is long, so it goes between what is behind it and what is in front.
    const things = [
      ...S.furniture.filter((f) => f.kind !== "rug").map((f) => ({ at: f, draw: () => drawFurniture(g, f, scene) })),
      ...S.members.map((m) => ({ at: m.at, draw: () => drawMember(g, m, now, scene.beat) })),
      { at: S.you.at, draw: () => drawYou(g, now) },
    ].sort((a, b) => a.at.x + a.at.y - (b.at.x + b.at.y));
    const behindTable = ({ at }) => at.x + 0.5 < TABLE.x0 || at.y + 0.5 < TABLE.y0;
    for (const t of things.filter(behindTable)) t.draw();
    drawTable(g, S.members, scene);
    for (const t of things.filter((t) => !behindTable(t))) t.draw();

    if (S.hold && S.hold !== "rug" && S.hover?.kind === "tile") {
      g.globalAlpha = 0.65;
      drawFurniture(g, { kind: S.hold, x: S.hover.x, y: S.hover.y }, scene);
      g.globalAlpha = 1;
    }
    drawNotes(g, now);
    // light last: it falls on people and furniture alike
    g.globalCompositeOperation = "multiply";
    drawShade(g, hour, light, lights);
    g.globalCompositeOperation = "source-over";
    traceRoom(g);
    g.clip();
    drawBeams(g, light);
    drawGlows(g, lights, light.lamps);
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
  nextFrame = requestAnimationFrame(tick);
  if ("devicePixelContentBoxSize" in ResizeObserverEntry.prototype) {
    new ResizeObserver(([entry]) => {
      covers = entry.devicePixelContentBoxSize[0];
      S.dirty = true;
      tick(performance.now()); // now, because a new size empties the canvas
    }).observe(canvas, { box: "device-pixel-content-box" });
  }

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
      const goesOn = prev && clean.startsWith(prev.text);
      const sent = goesOn ? prev.sent : new Set();
      S.bubbles.set(id, { text: clean, t0: goesOn ? prev.t0 : performance.now(), keepMs: 7000, sent });
      if (!still) sendNotes(id, text, sent);
    },
    /** Everyone stops talking. */
    hush() {
      S.bubbles.clear();
      S.notes = [];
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
        notes: S.notes.map(({ from, to }) => ({ from, to })),
        bubbles: [...S.bubbles.keys()],
      };
    },
    /** The middle of a tile, in canvas pixels. */
    debugWorldToScreen(x, y) {
      return toScreen(spot({ x, y }));
    },
  };
}
