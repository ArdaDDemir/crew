// Dragging a room into a split, and the divider.

import {
  applySplitClass,
  closeSplit,
  resolvePaneTarget,
  saveSplit,
  setPaneVacant,
  splitOpen,
} from "./panes.js";
import { displayName, dmHeadline } from "./people.js";
import { els, state } from "./state.js";

const THREAD_MIME = "application/x-crew-thread";

function hideDropGhosts() {
  const right = document.getElementById("drop-right");
  if (right) {
    right.hidden = true;
    right.classList.remove("ready");
  }
  const chip = document.getElementById("drag-chip");
  if (chip) chip.hidden = true;
  document.querySelectorAll(".is-pulling").forEach((el) => el.classList.remove("is-pulling"));
}

function dropHow(ev) {
  const pane1 = document.getElementById("pane-1");
  if (pane1 && !pane1.hidden) {
    const r1 = pane1.getBoundingClientRect();
    if (ev.clientX >= r1.left - 8) return "right";
  }
  const host = document.getElementById("panes");
  if (!host) return "replace";
  const rect = host.getBoundingClientRect();
  const x = (ev.clientX - rect.left) / Math.max(1, rect.width);
  const y = (ev.clientY - rect.top) / Math.max(1, rect.height);
  if (x > 0.45) return "right";
  if (y > 0.55) return "below";
  return "replace";
}

function pullLabel(payload) {
  if (!payload) return "Chat";
  if (payload.kind === "dm") {
    const row = (state.bootstrap?.dms ?? []).find((d) => d.id === payload.id);
    return row?.title || dmHeadline(payload.id);
  }
  if (payload.kind === "channel") {
    const ch = (state.bootstrap?.channels ?? []).find((c) => c.id === payload.id);
    return `#${ch?.title || payload.id}`;
  }
  if (payload.kind === "person") return displayName(payload.id);
  return payload.id;
}

function moveDragChip(label, x, y) {
  const chip = document.getElementById("drag-chip");
  if (!chip) return;
  chip.hidden = false;
  chip.textContent = label;
  chip.style.left = `${x + 14}px`;
  chip.style.top = `${y + 12}px`;
}

function dropTargetReady(ev) {
  const zone = document.getElementById("drop-right");
  if (zone && !zone.hidden) {
    const r = zone.getBoundingClientRect();
    if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
      return true;
    }
  }
  const host = document.getElementById("panes");
  const rect = host?.getBoundingClientRect();
  if (!rect) return false;
  return ev.clientX >= rect.left + rect.width * 0.42 && ev.clientX <= rect.right;
}

function showDropGhosts(how) {
  const right = document.getElementById("drop-right");
  if (right) right.hidden = how !== "right";
}

function parseThreadPayload(raw) {
  const text = String(raw || "");
  const cut = text.indexOf(":");
  if (cut < 0) return null;
  const kind = text.slice(0, cut);
  const id = text.slice(cut + 1);
  if (!kind || !id) return null;
  return { kind, id };
}

let railDrag = null;

let railPull = null;

export let railPullMoved = false;

function pullFromTarget(el) {
  const chat = el.closest?.(".dm-row");
  if (chat?.dataset.id) return { kind: "dm", id: chat.dataset.id };
  if (el.closest?.(".add, .edit, .del, input, textarea, button.add, button.edit")) return null;
  const person = el.closest?.(".person");
  if (person?.dataset.id) return { kind: "person", id: person.dataset.id };
  const ch = el.closest?.("#channel-list [data-id]");
  if (ch?.dataset.id) return { kind: "channel", id: ch.dataset.id };
  return null;
}

export function wireRailPull() {
  const onDown = (ev) => {
    if (ev.button !== 0) return;
    const payload = pullFromTarget(ev.target);
    if (!payload) return;
    railPullMoved = false;
    railPull = { ...payload, x: ev.clientX, y: ev.clientY, el: ev.target };
  };
  const cancelNativeDrag = (ev) => {
    if (pullFromTarget(ev.target)) ev.preventDefault();
  };
  els.channels?.addEventListener("dragstart", cancelNativeDrag, true);
  els.people?.addEventListener("dragstart", cancelNativeDrag, true);
  els.direct?.addEventListener("dragstart", cancelNativeDrag, true);
  window.addEventListener("pointermove", (ev) => {
    if (!railPull) return;
    const dx = ev.clientX - railPull.x;
    const dy = ev.clientY - railPull.y;
    if (!railPullMoved && Math.hypot(dx, dy) < 10) return;
    railPullMoved = true;
    ev.preventDefault();
    document.body.classList.add("rail-pulling");
    const src = pullFromTarget(railPull.el) ? railPull.el.closest(".dm-row, .person, #channel-list [data-id]") : null;
    src?.classList.add("is-pulling");
    showDropGhosts("right");
    const zone = document.getElementById("drop-right");
    zone?.classList.toggle("ready", dropTargetReady(ev));
    moveDragChip(pullLabel(railPull), ev.clientX, ev.clientY);
  });
  window.addEventListener("pointerup", (ev) => {
    if (!railPull) return;
    const pull = railPull;
    railPull = null;
    document.body.classList.remove("rail-pulling");
    hideDropGhosts();
    if (!railPullMoved) return;
    if (!dropTargetReady(ev)) return;
    splitOpen(pull.kind, pull.id, "right");
    setTimeout(() => {
      railPullMoved = false;
    }, 0);
  });
  els.channels?.addEventListener("pointerdown", onDown);
  els.people?.addEventListener("pointerdown", onDown);
  els.direct?.addEventListener("pointerdown", onDown);
}

function onRailDragStart(ev, kind, id) {
  const next = resolvePaneTarget(kind, id);
  railDrag = `${next.kind}:${next.id}`;
  try {
    ev.dataTransfer.setData("text/plain", railDrag);
    ev.dataTransfer.setData(THREAD_MIME, railDrag);
    ev.dataTransfer.effectAllowed = "copy";
  } catch {
    /* WebView2 */
  }
}

export function wireDrag() {
  els.channels?.addEventListener("dragstart", (ev) => {
    const btn = ev.target.closest("#channel-list [data-id]");
    if (!btn?.dataset.id) return;
    onRailDragStart(ev, "channel", btn.dataset.id);
  });
  els.people?.addEventListener("dragstart", (ev) => {
    const chat = ev.target.closest(".dm-row");
    if (chat?.dataset.id) {
      onRailDragStart(ev, "dm", chat.dataset.id);
      return;
    }
    const row = ev.target.closest(".person");
    if (!row?.dataset.id) return;
    onRailDragStart(ev, "person", row.dataset.id);
  });
  els.direct?.addEventListener("dragstart", (ev) => {
    const row = ev.target.closest(".dm-row");
    if (!row?.dataset.id) return;
    onRailDragStart(ev, "dm", row.dataset.id);
  });
  const host = document.getElementById("panes");
  if (!host) return;
  const allow = (ev) => {
    if (!railDrag && !railPullMoved) return false;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
    showDropGhosts(dropHow(ev));
    return true;
  };
  host.addEventListener("dragover", allow);
  host.addEventListener("dragleave", (ev) => {
    if (!host.contains(ev.relatedTarget)) hideDropGhosts();
  });
  host.addEventListener("drop", (ev) => {
    ev.preventDefault();
    hideDropGhosts();
    const raw =
      railDrag ||
      ev.dataTransfer.getData(THREAD_MIME) ||
      ev.dataTransfer.getData("text/plain");
    railDrag = null;
    const parsed = parseThreadPayload(raw);
    if (!parsed?.id) return;
    splitOpen(parsed.kind, parsed.id, dropHow(ev));
  });
  document.addEventListener("dragend", () => {
    railDrag = null;
    hideDropGhosts();
  });
}

export function wireSplitHandle() {
  const handle = document.getElementById("split-handle");
  const host = document.getElementById("panes");
  if (!handle || !host) return;
  let dragging = false;
  const min = 220;
  const applyX = (clientX) => {
    const rect = host.getBoundingClientRect();
    let left = clientX - rect.left;
    const max = rect.width - min - 8;
    if (state.split === "none") {
      if (left > rect.width - 40) return;
      state.split = "right";
      state.deskOpen = false;
      applySplitClass("right");
      setPaneVacant(true);
      saveSplit();
    }
    if (state.split !== "right") return;
    if (left > max + min / 2) {
      dragging = false;
      handle.classList.remove("dragging");
      closeSplit();
      return;
    }
    left = Math.max(min, Math.min(max, left));
    host.style.gridTemplateColumns = `${left}px 8px minmax(${min}px, 1fr)`;
  };
  handle.addEventListener("pointerdown", (ev) => {
    dragging = true;
    handle.classList.add("dragging");
    try {
      handle.setPointerCapture(ev.pointerId);
    } catch {
      /* visual tests */
    }
    ev.preventDefault();
  });
  const onMove = (ev) => {
    if (!dragging) return;
    applyX(ev.clientX);
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove("dragging");
  };
  handle.addEventListener("pointermove", onMove);
  window.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  window.addEventListener("pointerup", onUp);
}
