// Unread marks and cleared threads, kept in this browser.

import { renderRail } from "./rail.js";
import { paneShows, state } from "./state.js";

function seenMap() {
  try {
    return JSON.parse(localStorage.getItem("crew.seen") || "{}");
  } catch {
    return {};
  }
}

function saveSeen(map) {
  localStorage.setItem("crew.seen", JSON.stringify(map));
}

export function threadKey(kind, id) {
  return `${kind}:${id}`;
}

function clearedMap() {
  try {
    return JSON.parse(sessionStorage.getItem("crew.clearedAt") || "{}");
  } catch {
    return {};
  }
}

export function clearedAt(kind, id) {
  return clearedMap()[threadKey(kind, id)] || "";
}

export function setClearedNow() {
  const map = clearedMap();
  map[threadKey(state.kind, state.id)] = new Date().toISOString();
  sessionStorage.setItem("crew.clearedAt", JSON.stringify(map));
}

export function postedOf(kind, id) {
  return state.bootstrap?.posted?.[threadKey(kind, id)] ?? 0;
}

export function unreadOf(kind, id) {
  if (paneShows(kind, id)) return 0;
  const seen = seenMap()[threadKey(kind, id)] ?? 0;
  return Math.max(0, postedOf(kind, id) - seen);
}

export function markRead(kind, id) {
  const map = seenMap();
  map[threadKey(kind, id)] = postedOf(kind, id);
  saveSeen(map);
}

export function badgeEl(n) {
  if (!n) return null;
  const b = document.createElement("span");
  b.className = "badge";
  b.textContent = n > 99 ? "99+" : String(n);
  return b;
}

/** What the rail shows beside a room: a question comes before unread messages. */
export function roomBadge(rooms) {
  const asks = state.bootstrap?.asks ?? [];
  const waits = ({ kind, id }) =>
    !paneShows(kind, id) && asks.some((ask) => ask.kind === kind && ask.threadId === id);
  if (!rooms.some(waits)) return badgeEl(rooms.reduce((n, { kind, id }) => n + unreadOf(kind, id), 0));
  const el = badgeEl(1);
  el.textContent = "?";
  el.title = "Waiting for your answer";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", el.title);
  return el;
}

export function markUnread(kind, id) {
  const posted = postedOf(kind, id);
  if (!posted) return;
  const map = seenMap();
  map[threadKey(kind, id)] = Math.max(0, posted - 1);
  saveSeen(map);
  renderRail();
}
