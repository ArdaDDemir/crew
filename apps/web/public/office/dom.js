// Small helpers for the page: icons, labels, times, toasts.

import { renderMarkdown } from "../markdown.js";
import { mentionHtml } from "./people.js";
import { state } from "./state.js";

export function ico(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

export function decorateEl(el, icon) {
  if (!el || el.dataset.iconed) return;
  el.dataset.iconed = "1";
  const label = [...el.childNodes]
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent)
    .join("")
    .trim();
  el.textContent = "";
  el.append(ico(icon));
  if (label && label !== "+" && label !== "×") {
    const s = document.createElement("span");
    s.textContent = label;
    el.append(s);
  }
}

function decorate(id, icon) {
  decorateEl(document.getElementById(id), icon);
}

export function setBtnText(id, text) {
  const el = document.getElementById(id);
  if (!el) return;
  let s = el.querySelector("span");
  if (!s) {
    s = document.createElement("span");
    el.append(s);
  }
  s.textContent = text;
}

export function decorateChrome() {
  const map = {
    "add-channel": "plus",
    "add-person": "plus",
    "app-settings": "gear",
    "desk-grow": "grow",
    "menu-btn": "menu",
    "files-btn": "file",
    "export-btn": "download",
    "title-regen": "pencil",
    "settings-btn": "hash",
    "attach-file": "file",
    "attach-folder": "folder",
    "jump-latest": "chevron",
    stop: "stop",
    send: "send",
    "ch-cancel": "x",
    "ch-delete": "trash",
    "ch-save": "check",
    "bot-cancel": "x",
    "bot-delete": "trash",
    "bot-save": "check",
    "skill-cancel": "x",
    "skill-delete": "trash",
    "skill-save": "check",
    "skill-open": "plus",
    "ch-add-file": "file",
    "ch-add-folder": "folder",
    "ch-path-plus": "plus",
    "mode-close": "x",
    "app-close": "x",
    "files-close": "x",
    "slash-help-close": "x",
    "app-key-save": "check",
    "always-clear": "trash",
  };
  for (const [id, icon] of Object.entries(map)) decorate(id, icon);
}

export function slugify(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
}

export function uniqueId(base, taken) {
  const reserved = new Set(["human", "you", "everyone", "engine", "user"]);
  const stem = base || "bot";
  let id = stem;
  let n = 2;
  while (taken.has(id) || reserved.has(id)) id = `${stem}-${n++}`;
  return id;
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function shortPath(p) {
  const cut = String(p).replace(/\\/g, "/").split("/").pop() || String(p);
  return cut.length > 22 ? `${cut.slice(0, 20)}…` : cut;
}

export function setCopy(el, text) {
  el.dataset.raw = text;
  el.innerHTML = renderMarkdown(text, mentionHtml);
}

export function timeEl(ts) {
  const at = ts ? new Date(ts) : new Date();
  const el = document.createElement("time");
  if (Number.isNaN(at.getTime())) return el;
  el.dateTime = at.toISOString();
  el.title = at.toLocaleString();
  el.textContent = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return el;
}

export function foldEl(kind, label, body) {
  const fold = document.createElement("details");
  fold.className = `fold ${kind}`;
  fold.hidden = true;
  const summary = document.createElement("summary");
  summary.textContent = label;
  fold.append(summary, body);
  return { fold, summary };
}

export function randomId(prefix) {
  const used = new Set([
    ...(state.bootstrap?.bots ?? []).map((b) => b.id),
    ...(state.bootstrap?.channels ?? []).map((c) => c.id),
    "human",
    "you",
    "everyone",
    "engine",
  ]);
  for (let i = 0; i < 24; i++) {
    const id = `${prefix}${Math.random().toString(36).slice(2, 7)}`;
    if (!used.has(id) && /^[a-z][a-z0-9-]*$/.test(id)) return id;
  }
  return `${prefix}${Date.now().toString(36).slice(-5)}`;
}

export function copyText(text) {
  const value = String(text ?? "");
  if (!value) return;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value).catch(() => {});
  }
}

let toastTimer = 0;

export function toast(text) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}
