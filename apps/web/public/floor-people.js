// The people of the office. The floor shows them whole, and the rest of the page
// shows their faces. Drawn once per look, pose, and direction, then reused.

const SKINS = {
  light: { base: "#f8d2ac", shade: "#e2a87c", line: "#b9784f" },
  mid: { base: "#d9a273", shade: "#b87e4e", line: "#8a5630" },
  dark: { base: "#9d6a46", shade: "#794b2e", line: "#52301b" },
};
const HAIR = {
  short: { base: "#5b4334", shade: "#38281e", shine: "#846551" },
  ponytail: { base: "#a06c3d", shade: "#6f4726", shine: "#cf9a62" },
  buzz: { base: "#40352e", shade: "#2b231e", shine: "#5d4f45" },
  curly: { base: "#372b26", shade: "#1f1815", shine: "#5c4a41" },
  none: null,
};
const TOPS = {
  hoodie: { base: "#6790d2", shade: "#426297", mark: "#e6eefa" },
  tee: { base: "#eef2f5", shade: "#b4c0cb", mark: "#c9d3dc" },
  polo: { base: "#78b873", shade: "#4c8350", mark: "#eef6ea" },
  sweater: { base: "#c67d87", shade: "#8f525c", mark: "#f0d3aa" },
};
const TROUSERS = { base: "#46536f", shade: "#2e374c" };
const SHOES = { base: "#2a303d", sole: "#d9d4c6" };

/** Size of a character, in its own units. Feet stand on FOOT. */
export const SPRITE_W = 64;
export const SPRITE_H = 96;
export const SPRITE_FOOT = 90;
export const WALK_FRAMES = 8;
/** Pixels for one unit, for pictures that the page scales by itself. */
const PX = 5;
/** Enough for a busy room at one zoom. Zooming makes new sizes, and the old ones go. */
const MOST_SPRITES = 500;

/** Where the face looks, and which way is forward on the screen. `face` looks at you. */
const TURN = {
  face: { look: 0, x: 0, y: 1 },
  front: { look: -3, x: -1, y: 0.5 },
  "side-r": { look: 3, x: 1, y: 0.5 },
  "side-l": { look: -6, x: -1, y: -0.5 },
  back: { look: null, x: 1, y: -0.5 },
};

function lookColors(look) {
  const l = look || {};
  return {
    skin: SKINS[l.skin] || SKINS.mid,
    hair: l.hair === "none" ? null : HAIR[l.hair] || HAIR.short,
    top: TOPS[l.top] || TOPS.tee,
  };
}

/** Light comes from the windows, so the right side is darker. */
function shaded(g, x0, x1, { base, shade }) {
  const fill = g.createLinearGradient(x0, 0, x1, 6);
  fill.addColorStop(0.25, base);
  fill.addColorStop(1, shade);
  return fill;
}

function oval(g, x, y, rx, ry, fill, turn = 0) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  g.fill();
}

function limb(g, points, width, color) {
  const [a, b, c] = points;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.quadraticCurveTo(b.x, b.y, c.x, c.y);
  g.stroke();
}

function drawLegs(g, pose, turn, frame) {
  const step = pose === "walk" ? (frame / WALK_FRAMES) * Math.PI * 2 : 0;
  for (const side of [1, -1]) {
    const hip = { x: 32 + side * 5, y: 66 };
    let knee = { x: hip.x + side * 0.5, y: 75 };
    let foot = { x: hip.x + side * 0.6, y: 84 };
    if (pose === "walk") {
      const swing = Math.sin(step) * side;
      const lift = Math.max(0, Math.cos(step) * side);
      knee = { x: hip.x + turn.x * (swing * 3 + lift * 3), y: 75 - lift * 2 };
      foot = { x: hip.x + turn.x * swing * 6, y: 84 + turn.y * swing * 4 - lift * 4 };
    } else if (pose !== "idle") {
      knee = { x: hip.x + turn.x * 9, y: 70 + turn.y * 8 };
      foot = { x: hip.x + turn.x * 7, y: 80 + turn.y * 3 };
    }
    limb(g, [hip, knee, foot], 8.4, side === 1 ? TROUSERS.shade : TROUSERS.base);
    oval(g, foot.x + turn.x * 1.6, foot.y + 4.6, 5.6, 3, SHOES.sole);
    oval(g, foot.x + turn.x * 1.4, foot.y + 3.1, 5.4, 3.3, SHOES.base);
  }
}

function drawArm(g, side, pose, turn, frame, colors, longSleeve) {
  const { skin, top } = colors;
  const shoulder = { x: 32 + side * 10.6, y: 46.5 };
  let elbow = { x: 32 + side * 15.5, y: 56 };
  let hand = { x: 32 + side * 14, y: 65 };
  if (pose === "walk") {
    const swing = -Math.sin((frame / WALK_FRAMES) * Math.PI * 2) * side;
    hand = { x: hand.x + turn.x * swing * 6, y: 64 + turn.y * swing * 3 - Math.abs(swing) };
  } else if (pose === "type") {
    const tap = [0, 2.4, 0.6, 1.6][(frame + (side === 1 ? 0 : 2)) % 4];
    elbow = { x: 32 + side * 15, y: 57 };
    hand = { x: 32 + side * 6.5 + turn.x * 7, y: 58.5 + turn.y * 4 - tap };
  } else if (pose === "sit") {
    hand = { x: 32 + side * 7 + turn.x * 4, y: 62 + turn.y * 2 };
  }
  const arm = [shoulder, elbow, hand];
  const sleeve = side === 1 ? top.shade : top.base;
  limb(g, arm, 6.2, side === 1 ? skin.shade : skin.base);
  // the part of the same curve that is covered
  const t = longSleeve ? 0.86 : 0.4;
  const mid = (a, b) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const ab = mid(shoulder, elbow);
  limb(g, [shoulder, ab, mid(ab, mid(elbow, hand))], 7.8, sleeve);
  oval(g, hand.x, hand.y, 3.5, 3.5, side === 1 ? skin.shade : skin.base);
}

function drawBody(g, look, colors, away) {
  const { top, skin } = colors;
  g.fillStyle = skin.shade;
  g.fillRect(28.4, 36, 7.2, 8);
  g.fillStyle = shaded(g, 22, 44, top);
  const torso = () => {
    g.beginPath();
    g.moveTo(27, 41.5);
    g.quadraticCurveTo(20.5, 42, 20.4, 49);
    g.lineTo(21.4, 67);
    g.quadraticCurveTo(32, 71.5, 42.6, 67);
    g.lineTo(43.6, 49);
    g.quadraticCurveTo(43.5, 42, 37, 41.5);
    g.quadraticCurveTo(32, 44.5, 27, 41.5);
    g.closePath();
  };
  torso();
  g.fill();
  g.save();
  torso();
  g.clip();
  if (look?.top === "sweater") {
    g.strokeStyle = top.mark;
    for (const [y, w] of [[53, 2.6], [57.4, 1.2]]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(18, y);
      g.quadraticCurveTo(32, y + 3, 46, y);
      g.stroke();
    }
  }
  // the hem
  g.strokeStyle = "rgba(20,16,24,0.2)";
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(20, 66.2);
  g.quadraticCurveTo(32, 70.6, 44, 66.2);
  g.stroke();
  if (!away && look?.top === "hoodie") {
    g.fillStyle = "rgba(20,24,50,0.18)";
    g.beginPath();
    g.moveTo(26, 58);
    g.lineTo(38, 58);
    g.lineTo(41, 66);
    g.lineTo(23, 66);
    g.closePath();
    g.fill();
  }
  g.restore();
  if (away) {
    if (look?.top === "hoodie") oval(g, 32, 45, 9, 5, top.shade);
    return;
  }
  if (look?.top === "hoodie") {
    g.strokeStyle = top.shade;
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(24.5, 42.5);
    g.quadraticCurveTo(32, 50, 39.5, 42.5);
    g.stroke();
    g.strokeStyle = top.mark;
    g.lineWidth = 1.3;
    for (const x of [29.4, 34.6]) {
      g.beginPath();
      g.moveTo(x, 47);
      g.lineTo(x, 54);
      g.stroke();
    }
  } else if (look?.top === "polo") {
    g.fillStyle = top.mark;
    for (const s of [1, -1]) {
      g.beginPath();
      g.moveTo(32, 45.5);
      g.lineTo(32 + s * 6.4, 40.8);
      g.lineTo(32 + s * 6.8, 46.6);
      g.closePath();
      g.fill();
    }
    for (const y of [49.5, 53]) oval(g, 32, y, 0.8, 0.8, top.mark);
  } else {
    g.strokeStyle = top.mark;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(26.6, 42);
    g.quadraticCurveTo(32, 46.6, 37.4, 42);
    g.stroke();
  }
}

function drawFace(g, skin, look, blink) {
  const x = 32 + look;
  for (const s of [1, -1]) oval(g, x + s * 8.6, 31, 2.9, 1.9, "rgba(232,104,84,0.26)");
  g.strokeStyle = "#2b211d";
  g.lineCap = "round";
  for (const s of [1, -1]) {
    const ex = x + s * 5.5;
    if (blink) {
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(ex - 1.9, 27.4);
      g.quadraticCurveTo(ex, 28.6, ex + 1.9, 27.4);
      g.stroke();
    } else {
      oval(g, ex, 27, 1.95, 2.75, "#2b211d");
      oval(g, ex - 0.6, 25.9, 0.75, 0.85, "rgba(255,255,255,0.9)");
    }
  }
  g.strokeStyle = skin.line;
  g.lineWidth = 1.25;
  g.beginPath();
  g.moveTo(x - 2.5, 32.6);
  g.quadraticCurveTo(x, 34.9, x + 2.5, 32.6);
  g.stroke();
}

const curls = (list) => list.map(([x, y, r]) => ({ x, y, r }));
const CURLS = curls([
  [18, 25, 4.4], [17, 19, 5], [20, 13, 5.4], [26, 9, 5.6], [33, 7.6, 5.8], [40, 9.4, 5.6],
  [45, 14, 5.2], [47, 20, 4.9], [46, 26, 4.2], [25, 14.5, 4.6], [32, 13.4, 4.8], [39, 14.6, 4.6],
]);

function drawHair(g, look, hair, turn) {
  const style = look?.hair;
  const fill = shaded(g, 18, 48, hair);
  const away = turn.look === null;
  const lean = turn.look ?? 0;
  const shine = (x, y, w) => {
    g.strokeStyle = hair.shine;
    g.lineWidth = 1.9;
    g.lineCap = "round";
    g.globalAlpha = 0.75;
    g.beginPath();
    g.moveTo(x - w, y + 2.6);
    g.quadraticCurveTo(x - w * 0.2, y - 1.4, x + w * 0.7, y);
    g.stroke();
    g.globalAlpha = 1;
  };
  g.fillStyle = fill;
  if (style === "curly") {
    for (const c of CURLS) oval(g, c.x, c.y, c.r, c.r, fill);
    if (away) {
      g.fillRect(18, 14, 28, 18);
      for (const [x, y] of [[20, 31], [26, 34], [32, 35], [38, 34], [44, 31]]) oval(g, x, y, 4.4, 4.4, fill);
    }
    for (const [x, y] of [[21, 11], [28, 7.4], [36, 7.4], [23, 18]]) {
      g.strokeStyle = hair.shine;
      g.lineWidth = 1.1;
      g.beginPath();
      g.arc(x, y, 2.3, Math.PI * 0.9, Math.PI * 1.8);
      g.stroke();
    }
    return;
  }
  if (away) {
    const bottom = style === "buzz" ? 30 : 36;
    g.beginPath();
    g.roundRect(16.8, 7.6, 30.4, bottom - 7.6, [15, 15, 9, 9]);
    g.fill();
    shine(28, 12, 6);
    if (style === "ponytail") {
      limb(g, [{ x: 32, y: 22 }, { x: 35, y: 34 }, { x: 31, y: 46 }], 8, hair.shade);
      limb(g, [{ x: 31.4, y: 22 }, { x: 34, y: 33 }, { x: 30.6, y: 44 }], 4, hair.base);
      oval(g, 32, 21, 4, 2.6, "#e6b656");
    }
    return;
  }
  g.beginPath();
  if (style === "buzz") {
    g.moveTo(17.2, 24);
    g.bezierCurveTo(16, 10.5, 23, 8.2, 32, 8.2);
    g.bezierCurveTo(41, 8.2, 48, 10.5, 46.8, 24);
    g.bezierCurveTo(45.6, 17.6, 42, 16.4, 32 + lean, 16.2);
    g.bezierCurveTo(22, 16.4, 18.4, 17.6, 17.2, 24);
  } else if (style === "ponytail") {
    g.moveTo(16.6, 33);
    g.bezierCurveTo(13.6, 12, 21, 5.4, 32, 5.6);
    g.bezierCurveTo(43, 5.4, 50.4, 12, 47.4, 33);
    g.bezierCurveTo(45.4, 29, 45.4, 22, 41 + lean * 0.5, 16.6);
    g.quadraticCurveTo(36 + lean, 21, 29 + lean, 15.4);
    g.quadraticCurveTo(24 + lean, 21.4, 20, 22.4);
    g.bezierCurveTo(18.8, 26, 18.4, 30, 16.6, 33);
  } else {
    g.moveTo(16.8, 26.5);
    g.bezierCurveTo(13.8, 9.4, 23, 4.2, 33.5, 5.2);
    g.bezierCurveTo(44.5, 4.6, 50.2, 12.4, 47.2, 26.5);
    g.quadraticCurveTo(46.2, 20.8, 43.4, 17.4);
    g.bezierCurveTo(38 + lean, 20.4, 28 + lean, 19.8, 24 + lean * 0.6, 14.8);
    g.bezierCurveTo(22.6, 18.6, 19, 20.6, 16.8, 26.5);
  }
  g.closePath();
  g.fill();
  shine(27 + lean * 0.4, style === "buzz" ? 11.4 : 9.6, 6);
}

function drawFigure(g, look, pose, dir, frame) {
  const colors = lookColors(look);
  const { skin, hair } = colors;
  const turn = TURN[dir] ?? TURN.front;
  const away = turn.look === null;
  const blink = frame === 2 && (pose === "idle" || pose === "sit");
  const breath = pose === "walk" ? -Math.abs(Math.sin((frame / WALK_FRAMES) * Math.PI * 2)) * 1.4 : frame === 1 && pose !== "type" ? 0.8 : 0;
  const long = look?.top === "hoodie" || look?.top === "sweater";
  // whoever sits with their back to us has their legs behind the seat
  const seated = pose === "sit" || pose === "type";
  if (!seated || turn.y > 0) drawLegs(g, pose, turn, frame);
  g.translate(0, breath);
  // the tail hangs behind, on the side the face turns from
  if (hair && look?.hair === "ponytail" && !away) {
    const s = turn.look > 0 ? -1 : 1;
    limb(g, [{ x: 32 + s * 12, y: 17 }, { x: 32 + s * 22, y: 26 }, { x: 32 + s * 17, y: 42 }], 7.4, hair.shade);
    oval(g, 32 + s * 14, 18, 2.6, 2.6, "#e6b656");
  }
  const arms = () => {
    for (const side of [1, -1]) drawArm(g, side, pose, turn, frame, colors, long);
  };
  // hands at work are in front of the chest, so a back hides them
  if (turn.y < 0) arms();
  drawBody(g, look, colors, away);
  if (turn.y >= 0) arms();

  const ears = away ? [1, -1] : turn.look > 0 ? [-1] : turn.look < 0 ? [1] : [1, -1];
  for (const s of ears) {
    oval(g, 32 + s * 14.6, 27.4, 2.8, 3.6, s === 1 ? skin.shade : skin.base);
    oval(g, 32 + s * 14.6, 27.6, 1.2, 1.9, skin.line);
  }
  g.fillStyle = shaded(g, 20, 54, skin);
  g.beginPath();
  g.roundRect(17.6, 10.4, 28.8, 28, 13);
  g.fill();
  if (!away) {
    g.save();
    g.clip();
    drawFace(g, skin, turn.look, blink);
    g.restore();
  }
  if (hair) drawHair(g, look, hair, turn);
  else oval(g, 26, 15.4, 5, 2.4, "rgba(255,255,255,0.34)", -0.35);
}

function layer(px) {
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(SPRITE_W * px);
  cv.height = Math.ceil(SPRITE_H * px);
  const g = cv.getContext("2d");
  g.scale(px, px);
  return [cv, g];
}

const sprites = new Map();

/** `frame`: 0 and 1 breathe and 2 blinks, 0-3 type, 0-7 walk. `px`: pixels for one unit. */
export function charSprite(look, pose, dir, frame, px = PX) {
  const key = `${look?.skin}|${look?.hair}|${look?.top}|${pose}|${dir}|${frame}|${px}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const [figure, fg] = layer(px);
  drawFigure(fg, look, pose, dir, frame);
  // a dark edge all around keeps people apart from the furniture
  const [edge, eg] = layer(px);
  const [w, h] = [figure.width / px, figure.height / px];
  eg.drawImage(figure, 0, 0, w, h);
  eg.globalCompositeOperation = "source-in";
  eg.fillStyle = "#2a1c16";
  eg.fillRect(0, 0, w, h);
  const [cv, g] = layer(px);
  g.globalAlpha = 0.8;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.drawImage(edge, Math.cos(a) * 0.9, Math.sin(a) * 0.9, w, h);
  }
  g.globalAlpha = 1;
  g.drawImage(figure, 0, 0, w, h);
  if (sprites.size >= MOST_SPRITES) sprites.clear();
  sprites.set(key, cv);
  return cv;
}

/** Head and shoulders, as a picture for a face in the page. */
const faces = new Map();
export function portrait(look) {
  const key = `${look.skin}|${look.hair}|${look.top}`;
  if (!faces.has(key)) {
    const size = 46;
    const cv = document.createElement("canvas");
    cv.width = cv.height = size * 4;
    const g = cv.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(charSprite(look, "idle", "face", 0), 9 * PX, 2.6 * PX, size * PX, size * PX, 0, 0, cv.width, cv.height);
    faces.set(key, `url(${cv.toDataURL()})`);
  }
  return faces.get(key);
}

const SKIN_IDS = Object.keys(SKINS);
const HAIR_IDS = Object.keys(HAIR);
const TOP_IDS = Object.keys(TOPS);

/** Gives the usual team (lead, coder, designer, tester) four different looks. */
const LOOK_SEED = 649;

/** A look for someone who never chose one. It follows from the id, so it stays. */
export function lookOf(id) {
  let n = LOOK_SEED;
  for (const ch of String(id)) n = Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0;
  n = (n ^ (n >>> 15)) >>> 0;
  return {
    skin: SKIN_IDS[n % SKIN_IDS.length],
    hair: HAIR_IDS[Math.floor(n / 3) % HAIR_IDS.length],
    top: TOP_IDS[Math.floor(n / 15) % TOP_IDS.length],
  };
}
