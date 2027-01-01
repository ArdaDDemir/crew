// Ctrl+K: jump to a room or a person.

import { closeMenu } from "./menu.js";
import { hidePalette } from "./palette.js";
import { closeSplit, paneOpen, splitCurrent } from "./panes.js";
import { dmHeadline } from "./people.js";
import { openPersonDm } from "./rail.js";
import { state } from "./state.js";

function jumpItems() {
  const items = [];
  for (const ch of state.bootstrap?.channels ?? []) {
    const icon = ch.icon && ch.icon !== "#" ? ch.icon : "#";
    const titled = String(ch.title || "").trim();
    items.push({
      kind: "channel",
      id: ch.id,
      label: titled ? `${icon}  ${titled}` : `#${ch.id}`,
      hint: "channel",
    });
  }
  for (const bot of state.bootstrap?.bots ?? []) {
    const named = String(bot.name || "").trim();
    items.push({
      kind: "person",
      id: bot.id,
      label: named || `@${bot.id}`,
      hint: "person",
    });
  }
  for (const dm of state.bootstrap?.dms ?? []) {
    const headline = dmHeadline(dm.id);
    items.push({
      kind: "dm",
      id: dm.id,
      label: headline || "@peer · chat",
      hint: "direct",
    });
  }
  return items;
}

function closeJump() {
  const el = document.getElementById("jump");
  if (el) el.hidden = true;
}

function renderJumpList() {
  const list = document.getElementById("jump-list");
  const qEl = document.getElementById("jump-q");
  if (!list || !qEl) return;
  const q = qEl.value.trim().toLowerCase();
  const items = jumpItems().filter((it) => {
    if (!q) return true;
    return (
      it.label.toLowerCase().includes(q) ||
      String(it.id).toLowerCase().includes(q) ||
      it.hint.toLowerCase().includes(q)
    );
  });
  list.replaceChildren();
  for (const [i, it] of items.entries()) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    if (i === 0) btn.className = "on";
    btn.dataset.kind = it.kind;
    btn.dataset.id = it.id;
    btn.append(document.createTextNode(it.label));
    const hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = it.hint;
    btn.append(hint);
    btn.onclick = () => activateJumpItem(it.kind, it.id);
    li.append(btn);
    list.append(li);
  }
}

function openJump() {
  const el = document.getElementById("jump");
  const q = document.getElementById("jump-q");
  if (!el || !q) return;
  closeMenu();
  hidePalette();
  el.hidden = false;
  q.value = "";
  renderJumpList();
  q.focus();
}

function moveJump(delta) {
  const btns = [...document.querySelectorAll("#jump-list button")];
  if (!btns.length) return;
  let i = btns.findIndex((b) => b.classList.contains("on"));
  if (i < 0) i = 0;
  i = (i + delta + btns.length) % btns.length;
  for (const b of btns) b.classList.remove("on");
  btns[i].classList.add("on");
  btns[i].scrollIntoView({ block: "nearest" });
}

function activateJumpItem(kind, id) {
  closeJump();
  if (kind === "channel") paneOpen(state.activePane, "channel", id);
  else if (kind === "dm") paneOpen(state.activePane, "dm", id);
  else if (kind === "person") openPersonDm(id);
}

function activateJump() {
  const btn = document.querySelector("#jump-list button.on");
  if (!btn) return;
  activateJumpItem(btn.dataset.kind, btn.dataset.id);
}

document.getElementById("jump-q")?.addEventListener("input", renderJumpList);
document.getElementById("jump")?.addEventListener("mousedown", (ev) => {
  if (ev.target.id === "jump") closeJump();
});
document.addEventListener("keydown", (ev) => {
  const jump = document.getElementById("jump");
  const q = document.getElementById("jump-q");
  const open = Boolean(jump && !jump.hidden);
  const menu = document.getElementById("ctx-menu");
  const menuOpen = Boolean(menu && !menu.hidden);
  if ((ev.ctrlKey || ev.metaKey) && ev.key === "k") {
    if (document.querySelector("dialog[open]")) return;
    ev.preventDefault();
    if (open) {
      q?.focus();
      return;
    }
    openJump();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.code === "Backslash") {
    if (document.querySelector("dialog[open]")) return;
    ev.preventDefault();
    splitCurrent(ev.shiftKey ? "below" : "right");
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.key === "W" || ev.key === "w")) {
    if (state.split === "none") return;
    ev.preventDefault();
    closeSplit();
    return;
  }
  if (ev.key === "Escape" && menuOpen) {
    ev.preventDefault();
    closeMenu();
    return;
  }
  if (!open) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    closeJump();
    return;
  }
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    moveJump(ev.key === "ArrowDown" ? 1 : -1);
    return;
  }
  if (ev.key === "Enter") {
    ev.preventDefault();
    activateJump();
  }
});
