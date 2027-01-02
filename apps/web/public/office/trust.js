// What the files of a project turn on, and the owner's OK to it (ADR-0078).

import { api } from "./api.js";
import { toast } from "./dom.js";
import { state } from "./state.js";

const dialog = document.getElementById("trust");
const chip = document.getElementById("trust-open");
/** What the list shows. The OK is for these, not for what was added while you read. */
let shown = [];

const waiting = () => state.bootstrap?.powers ?? [];

export function paintTrust() {
  chip.hidden = !waiting().length;
  if (!waiting().length) dialog.close();
}

function section(heading) {
  const title = document.createElement("h2");
  title.textContent = heading;
  const list = document.createElement("ul");
  const texts = shown.filter((power) => power.heading === heading).map((power) => power.text);
  for (const text of new Set(texts)) list.append(Object.assign(document.createElement("li"), { textContent: text }));
  const el = document.createElement("section");
  el.append(title, list);
  return el;
}

/** Opens the list if something waits for the owner, and says if it did. */
export function askTrust() {
  shown = waiting();
  if (!shown.length) return false;
  const later = state.bootstrap.agreedBefore;
  document.getElementById("trust-title").textContent = later ? "New since you agreed" : "Before anyone works here";
  document.getElementById("trust-why").textContent = later
    ? "The files of this project changed. Nobody works here until you agree."
    : "This is what the files of this project turn on. Until you agree, nobody works here and none of it starts. If the project is not yours, read each line.";
  document.getElementById("trust-list").replaceChildren(...[...new Set(shown.map((power) => power.heading))].map(section));
  if (!dialog.open) dialog.showModal();
  return true;
}

async function agree() {
  const headers = { "Content-Type": "application/json" };
  const body = JSON.stringify({ ids: shown.map((power) => power.id) });
  const { powers } = await (await api("/api/trust", { method: "POST", headers, body })).json();
  state.bootstrap.powers = powers;
  paintTrust();
  askTrust();
}

chip.addEventListener("click", askTrust);
document.getElementById("trust-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  agree().catch((err) => toast(err.message));
});
