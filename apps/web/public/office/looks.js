// Your own skin, hair, and clothes.

import { api } from "./api.js";
import { lookFor, lookPicker, repaintFaces } from "./faces.js";
import { renderPresence } from "./presence.js";
import { state } from "./state.js";
import { addMessage } from "./turns.js";

const SAVE_AFTER_MS = 180;
let saveTimer = 0;

const picker = lookPicker(document.getElementById("floor-look"), (look) => {
  state.looks.humans[state.whoId] = look;
  renderPresence();
  repaintFaces();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(look), SAVE_AFTER_MS);
});

async function save(look) {
  try {
    const headers = { "Content-Type": "application/json" };
    state.looks = await (await api("/api/looks", { method: "PUT", headers, body: JSON.stringify(look) })).json();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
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
  picker.set(lookFor("you"));
  repaintFaces();
}
