// Skin, hair, and clothes on the floor.

import { api } from "./api.js";
import { renderPresence } from "./presence.js";
import { state } from "./state.js";
import { addMessage } from "./turns.js";

const LOOK_SKIN = { light: "#f0d0b0", mid: "#c48a5a", dark: "#6b4423" };

const LOOK_TOP = { hoodie: "#3a5a8c", tee: "#c45c5c", polo: "#2f8a5b", sweater: "#6b3a5a" };

export function lookFor(id) {
  const looks = state.looks || { bots: {}, humans: {} };
  if (id === "you") return looks.humans[state.whoId || "human"];
  return looks.bots?.[id];
}

function paintLookSwatches() {
  for (const group of document.querySelectorAll("[data-look]")) {
    const sel = document.getElementById(`look-${group.dataset.look}`);
    const v = sel?.value;
    for (const b of group.querySelectorAll(".floor-swatch")) {
      b.classList.toggle("on", b.dataset.value === v);
    }
  }
}

function fillYouLookSelects() {
  const look = lookFor("you") || { skin: "mid", hair: "short", top: "tee" };
  const skin = document.getElementById("look-skin");
  const hair = document.getElementById("look-hair");
  const top = document.getElementById("look-top");
  if (skin) skin.value = look.skin;
  if (hair) hair.value = look.hair;
  if (top) top.value = look.top;
  paintLookSwatches();
}

export async function refreshLooks() {
  try {
    const who = await (await api("/api/who")).json();
    state.whoId = who.id || "human";
    state.looks = await (await api("/api/looks")).json();
  } catch {
    state.whoId = "human";
    state.looks = { bots: {}, humans: {} };
  }
  fillYouLookSelects();
}

let lookTimer = 0;

async function flushYouLook() {
  try {
    state.looks = await (
      await api("/api/looks", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skin: document.getElementById("look-skin")?.value,
          hair: document.getElementById("look-hair")?.value,
          top: document.getElementById("look-top")?.value,
        }),
      })
    ).json();
    renderPresence();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

function saveYouLook() {
  const look = {
    skin: document.getElementById("look-skin")?.value || "mid",
    hair: document.getElementById("look-hair")?.value || "short",
    top: document.getElementById("look-top")?.value || "tee",
  };
  state.looks = state.looks || { bots: {}, humans: {} };
  state.looks.humans = state.looks.humans || {};
  state.looks.humans[state.whoId || "human"] = look;
  renderPresence();
  clearTimeout(lookTimer);
  lookTimer = setTimeout(() => {
    flushYouLook();
  }, 180);
}

function bindFloorLook() {
  const box = document.getElementById("floor-look");
  if (!box || box.dataset.bound) return;
  box.dataset.bound = "1";
  box.addEventListener("change", () => saveYouLook());
  box.addEventListener("click", (ev) => {
    const sw = ev.target.closest(".floor-swatch");
    if (!sw) return;
    const group = sw.closest("[data-look]");
    const sel = document.getElementById(`look-${group?.dataset.look}`);
    if (!sel) return;
    sel.value = sw.dataset.value;
    paintLookSwatches();
    saveYouLook();
  });
}
