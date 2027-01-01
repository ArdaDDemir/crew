// The people of the office, drawn from small squares. The floor shows them whole,
// and the rest of the page shows their faces.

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

export const SPRITE_W = 16;
export const SPRITE_H = 24;
const SPRITE_PX = 4;

function lookColors(look) {
  const l = look || {};
  return {
    skin: SKINS[l.skin] || SKINS.mid,
    hair: l.hair === "none" ? null : HAIR[l.hair] || HAIR.short,
    top: TOPS[l.top] || TOPS.tee,
  };
}

const sprites = new Map();

export function charSprite(look, pose, dir, frame) {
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

/** Head and shoulders, as a picture for a face in the page. */
const faces = new Map();
export function portrait(look) {
  const key = `${look.skin}|${look.hair}|${look.top}`;
  if (!faces.has(key)) {
    const cells = 14;
    const cv = document.createElement("canvas");
    cv.width = cells * SPRITE_PX;
    cv.height = cells * SPRITE_PX;
    cv.getContext("2d").drawImage(charSprite(look, "sit", "front", 0), -SPRITE_PX, SPRITE_PX);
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
