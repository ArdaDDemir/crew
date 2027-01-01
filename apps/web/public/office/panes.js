// One or two rooms side by side, and the desk next to them.

import { renderContextChip } from "./context.js";
import { dmWith, latestHumanDm, parseDm } from "./people.js";
import { renderPresence } from "./presence.js";
import { renderWorkChip } from "./run.js";
import { bindPane, state } from "./state.js";
import { openThread } from "./thread.js";

export function markActivePane(i) {
  document.getElementById("pane-0")?.classList.toggle("active", i === 0);
  document.getElementById("pane-1")?.classList.toggle("active", i === 1 && state.split !== "none");
}

export function activatePane(i) {
  const idx = i === 1 ? 1 : 0;
  state.activePane = idx;
  bindPane(idx);
  const p = state.panes[idx];
  if (p) {
    state.kind = p.kind;
    state.id = p.id;
  }
  markActivePane(idx);
  renderPresence();
  renderWorkChip();
  renderContextChip();
}

function threadStillExists(kind, id) {
  if (!kind || !id) return false;
  if (kind === "channel") {
    return Boolean(state.bootstrap?.channels?.some((c) => c.id === id));
  }
  if (kind === "dm") {
    if (state.bootstrap?.dms?.some((d) => d.id === id)) return true;
    return parseDm(id).withHuman;
  }
  return false;
}

export function saveSplit() {
  try {
    sessionStorage.setItem(
      "crew.split",
      JSON.stringify({ split: state.split, panes: state.panes }),
    );
  } catch {
    /* ignore quota */
  }
}

export function applySplitClass(how) {
  const host = document.getElementById("panes");
  if (!host) return;
  host.classList.remove("split-none", "split-right", "split-below");
  host.classList.add(`split-${how}`);
  host.style.gridTemplateColumns = "";
  host.style.gridTemplateRows = "";
  const extra = document.getElementById("pane-1");
  const handle = document.getElementById("split-handle");
  if (handle) {
    handle.hidden = false;
    handle.removeAttribute("hidden");
  }
  if (how === "none") {
    if (extra) extra.hidden = true;
    extra?.classList.remove("vacant");
    host.style.gridTemplateColumns = "";
  } else {
    if (extra) {
      extra.hidden = false;
      extra.removeAttribute("hidden");
    }
  }
  applyDesk();
}

export function setPaneVacant(on) {
  const extra = document.getElementById("pane-1");
  const empty = document.getElementById("pane-1-empty");
  extra?.classList.toggle("vacant", on);
  if (empty) empty.hidden = !on;
}

export function applyDesk() {
  const stage = document.querySelector(".stage");
  stage?.classList.toggle("desk-off", !state.deskOpen);
  stage?.classList.toggle("desk-wide", state.deskWide);
  const grow = document.getElementById("desk-grow");
  if (grow) {
    const label = state.deskWide ? "Make the floor smaller" : "Make the floor bigger";
    grow.title = label;
    grow.setAttribute("aria-label", label);
    grow.setAttribute("aria-pressed", String(state.deskWide));
  }
  const btn = document.getElementById("desk-toggle");
  if (btn) btn.setAttribute("aria-pressed", state.deskOpen ? "true" : "false");
  try {
    sessionStorage.setItem("crew.deskOpen", state.deskOpen ? "1" : "0");
    localStorage.setItem("crew.deskWide", state.deskWide ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export function closeSplit() {
  state.split = "none";
  state.panes[1] = null;
  state.activePane = 0;
  state.deskOpen = true;
  setPaneVacant(false);
  applySplitClass("none");
  bindPane(0);
  const p = state.panes[0];
  if (p) {
    state.kind = p.kind;
    state.id = p.id;
  }
  markActivePane(0);
  renderPresence();
  renderWorkChip();
  renderContextChip();
  saveSplit();
}

export function resolvePaneTarget(kind, id) {
  if (kind === "person") {
    return { kind: "dm", id: latestHumanDm(id)?.id || dmWith(id) };
  }
  return { kind, id };
}

export function paneOpen(index, kind, id) {
  const i = index === 1 ? 1 : 0;
  const next = resolvePaneTarget(kind, id);
  state.panes[i] = { kind: next.kind, id: next.id };
  if (i === 1) setPaneVacant(false);
  state.activePane = i;
  bindPane(i);
  markActivePane(i);
  saveSplit();
  return openThread(next.kind, next.id);
}

export function splitOpen(kind, id, how) {
  const next = resolvePaneTarget(kind, id);
  if (how === "right" || how === "below") {
    if (state.split === "none" && how === "right") state.deskOpen = false;
    state.split = how;
    applySplitClass(how);
    saveSplit();
    return paneOpen(1, next.kind, next.id);
  }
  return paneOpen(state.activePane, next.kind, next.id);
}

export function splitCurrent(how) {
  const p = state.panes[state.activePane] || { kind: state.kind, id: state.id };
  if (!p?.kind || !p?.id) return;
  return splitOpen(p.kind, p.id, how);
}

export async function restoreSplit() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem("crew.split") || "null");
  } catch {
    saved = null;
  }
  if (!saved || (saved.split !== "right" && saved.split !== "below")) return;
  const primary = saved.panes?.[0];
  const extra = saved.panes?.[1];
  if (primary && threadStillExists(primary.kind, primary.id)) {
    await paneOpen(0, primary.kind, primary.id);
  }
  if (extra && threadStillExists(extra.kind, extra.id)) {
    await splitOpen(extra.kind, extra.id, saved.split);
  } else {
    closeSplit();
  }
}

document.getElementById("desk-toggle")?.addEventListener("click", () => {
  state.deskOpen = !state.deskOpen;
  applyDesk();
});
document.getElementById("desk-grow")?.addEventListener("click", () => {
  state.deskWide = !state.deskWide;
  applyDesk();
});
