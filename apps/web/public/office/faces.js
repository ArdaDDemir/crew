// The face of a person: the same character that sits on the floor, or a symbol they chose.

import { SPRITE_H, SPRITE_W, charSprite, lookOf, portrait } from "../floor-people.js";
import { faceFor } from "./people.js";
import { state } from "./state.js";

export function lookFor(id) {
  const looks = state.looks;
  if (id === "you") return looks?.humans?.[state.whoId || "human"] ?? { skin: "mid", hair: "short", top: "tee" };
  return looks?.bots?.[id] ?? lookOf(id);
}

/** `glyph` wins over the character. Channels have one, and people who picked a symbol. */
export function paintFace(el, id, glyph = faceFor(id).icon, look = lookFor(id)) {
  const { bg, fg } = faceFor(id);
  el.dataset.face = id;
  el.style.background = bg;
  el.style.color = fg;
  el.textContent = glyph || "";
  // A lighter wall, so dark hair and skin stand out from it.
  if (!glyph) el.style.background = `${portrait(look)} center / cover, color-mix(in oklab, ${fg} 42%, ${bg})`;
}

/** After someone changed their look. */
export function repaintFaces() {
  for (const el of document.querySelectorAll(".avatar[data-face]")) paintFace(el, el.dataset.face);
  for (const el of document.querySelectorAll("canvas[data-figure]")) paintFigure(el, lookFor(el.dataset.figure));
}

/** The whole character, standing. */
export function paintFigure(canvas, look) {
  const sprite = charSprite(look, "idle", "face", 0);
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  canvas.getContext("2d").drawImage(sprite, 0, 0);
  canvas.style.aspectRatio = `${SPRITE_W} / ${SPRITE_H}`;
}

const PARTS = {
  skin: ["Skin", ["light", "mid", "dark"]],
  hair: ["Hair", ["short", "ponytail", "buzz", "curly", "none"]],
  top: ["Top", ["hoodie", "tee", "polo", "sweater"]],
};

/** Swatches for skin, hair, and clothes. Returns how to read and set the look. */
export function lookPicker(box, onChange) {
  const look = {};
  const buttons = [];
  const paint = () => {
    for (const [part, value, btn] of buttons) btn.setAttribute("aria-pressed", String(look[part] === value));
  };
  for (const [part, [label, values]] of Object.entries(PARTS)) {
    const row = document.createElement("div");
    row.className = "look-group";
    const name = document.createElement("span");
    name.textContent = label;
    const swatches = document.createElement("div");
    swatches.className = "floor-swatches";
    for (const value of values) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `floor-swatch ${part}-${value}`;
      btn.title = value;
      btn.setAttribute("aria-label", `${label}: ${value}`);
      btn.onclick = () => {
        look[part] = value;
        paint();
        onChange({ ...look });
      };
      buttons.push([part, value, btn]);
      swatches.append(btn);
    }
    row.append(name, swatches);
    box.append(row);
  }
  return {
    read: () => ({ ...look }),
    set(next) {
      Object.assign(look, next);
      paint();
    },
  };
}
