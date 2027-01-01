// Picking an icon for a channel or a person.

import { faceFor } from "./people.js";
import { state } from "./state.js";

export function paintFace(el, glyph, id) {
  const face = faceFor(id);
  el.textContent = glyph || face.glyph;
  el.style.background = face.bg;
  el.style.color = face.fg;
}

const ICONS = ["λ","◆","✦","※","▣","●","▲","■","★","⚙","✎","⌂","⚑","◎","◇","△","▶","⌘","∞","#","@","Σ","Ω","μ","π","◉"];

export const iconPickers = {};

function bindIconPicker(kind, fallback) {
  const hidden = document.getElementById(`${kind}-icon`);
  const btn = document.getElementById(`${kind}-icon-btn`);
  const menu = document.getElementById(`${kind}-icon-menu`);
  const face = document.getElementById(`${kind}-face`);
  function currentId() {
    return kind === "bot" ? state.editBotId : (state.editChannelId || state.id);
  }
  function set(value) {
    const v = (value ?? "").trim();
    hidden.value = v;
    btn.textContent = v || "Auto";
    paintFace(face, v || fallback, currentId());
    for (const b of menu.querySelectorAll("button")) {
      b.classList.toggle("on", (b.dataset.icon || "") === v);
    }
  }
  menu.replaceChildren();
  const auto = document.createElement("button");
  auto.type = "button";
  auto.dataset.icon = "";
  auto.textContent = "A";
  auto.title = "Auto";
  auto.onclick = () => {
    set("");
    menu.hidden = true;
  };
  menu.append(auto);
  for (const g of ICONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.icon = g;
    b.textContent = g;
    b.onclick = () => {
      set(g);
      menu.hidden = true;
    };
    menu.append(b);
  }
  btn.onclick = (ev) => {
    ev.preventDefault();
    const open = menu.hidden;
    document.querySelectorAll(".icon-dd-menu").forEach((m) => {
      m.hidden = true;
    });
    menu.hidden = !open;
  };
  iconPickers[kind] = { set };
}

bindIconPicker("ch", "#");
bindIconPicker("bot", "");

document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".icon-dd")) {
    document.querySelectorAll(".icon-dd-menu").forEach((m) => {
      m.hidden = true;
    });
  }
});
