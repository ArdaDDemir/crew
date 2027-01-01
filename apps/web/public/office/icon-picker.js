// Picking an icon for a channel or a person.

import { paintFace } from "./faces.js";
import { state } from "./state.js";

const ICONS = ["λ","◆","✦","※","▣","●","▲","■","★","⚙","✎","⌂","⚑","◎","◇","△","▶","⌘","∞","#","@","Σ","Ω","μ","π","◉"];

export const iconPickers = {};

function bindIconPicker(kind, fallback, auto) {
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
    btn.textContent = v || auto;
    paintFace(face, currentId(), v || fallback);
    for (const b of menu.querySelectorAll("button")) {
      b.classList.toggle("on", (b.dataset.icon || "") === v);
    }
  }
  menu.replaceChildren();
  for (const g of ["", ...ICONS]) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.icon = g;
    b.textContent = g || auto;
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

bindIconPicker("ch", "#", "#");
bindIconPicker("bot", "", "Character");

document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".icon-dd")) {
    document.querySelectorAll(".icon-dd-menu").forEach((m) => {
      m.hidden = true;
    });
  }
});
