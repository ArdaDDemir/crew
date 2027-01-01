// The left rail: channels, people, direct messages.

import { api } from "./api.js";
import { ico } from "./dom.js";
import { railPullMoved } from "./drag.js";
import { paneOpen } from "./panes.js";
import {
  displayName,
  dmHeadline,
  dmWhen,
  faceFor,
  humanChatsFor,
  latestHumanDm,
  parseDm,
} from "./people.js";
import { deleteBot, openBotSettings } from "./person-sheet.js";
import { renderPresence } from "./presence.js";
import { els, paneShows, state } from "./state.js";
import { addMessage } from "./turns.js";
import { badgeEl, unreadOf } from "./unread.js";

export function renderRail() {
  const b = state.bootstrap;
  els.channels.replaceChildren();
  for (const ch of b.channels) {
    const btn = document.createElement("div");
    btn.setAttribute("role", "button");
    btn.tabIndex = 0;
    const icon = ch.icon && ch.icon !== "#" ? ch.icon : "#";
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = `${icon}  ${ch.title || ch.id}`;
    btn.title = ch.brief || "No About — set CONTEXT.md";
    btn.append(label);
    const unread = unreadOf("channel", ch.id);
    const badge = badgeEl(unread);
    if (badge) btn.append(badge);
    btn.dataset.id = ch.id;
    btn.className = paneShows("channel", ch.id) ? "on" : "";
    btn.onclick = () => {
      if (railPullMoved) return;
      paneOpen(state.activePane, "channel", ch.id);
    };
    els.channels.append(btn);
  }
  renderPeople();
  renderDirect();
  renderPresence();
}

export async function openPersonDm(botId) {
  const latest = latestHumanDm(botId);
  await paneOpen(state.activePane, "dm", latest?.id || `human__${botId}`);
}

export async function newPersonChat(botId) {
  const data = await (
    await api("/api/dm/new", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: botId }),
    })
  ).json();
  if (data.error) throw new Error(data.error);
  state.bootstrap = await (await api("/api/bootstrap")).json();
  renderRail();
  await paneOpen(state.activePane, "dm", data.id);
}

function peopleOpenSet() {
  try {
    const raw = JSON.parse(sessionStorage.getItem("crew.peopleOpen") || "[]");
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function savePeopleOpen(open) {
  try {
    sessionStorage.setItem("crew.peopleOpen", JSON.stringify([...open]));
  } catch {
    /* ignore */
  }
}

function dmChatButton(row) {
  const btn = document.createElement("div");
  btn.setAttribute("role", "button");
  btn.tabIndex = 0;
  btn.className = "dm-row";
  btn.dataset.id = row.id;
  if (paneShows("dm", row.id)) btn.classList.add("on");
  const title = document.createElement("span");
  title.className = "dm-title";
  title.textContent = row.title || dmHeadline(row.id);
  title.title = title.textContent;
  const sub = document.createElement("span");
  sub.className = "dm-sub";
  const when = dmWhen(row.lastTs);
  const gist = row.lastText ? String(row.lastText).replace(/\s+/g, " ").slice(0, 40) : "New chat";
  sub.textContent = when ? `${when} · ${gist}` : gist;
  const col = document.createElement("span");
  col.className = "dm-col";
  col.append(title, sub);
  btn.append(col);
  const unread = unreadOf("dm", row.id);
  const badge = badgeEl(unread);
  if (badge) btn.append(badge);
  btn.onclick = () => {
    if (railPullMoved) return;
    paneOpen(state.activePane, "dm", row.id);
  };
  return btn;
}

export async function persistDmPrefs(mutator) {
  const cur = await (await api("/api/dm-prefs")).json();
  const next = mutator(cur);
  await api("/api/dm-prefs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(next),
  });
  state.bootstrap = await (await api("/api/bootstrap")).json();
  renderRail();
}

function renderDirect() {
  els.direct.replaceChildren();
  const label = document.getElementById("direct-label");
  const rows = (state.bootstrap?.dms ?? []).filter((d) => !d.withHuman && !d.archived);
  if (label) label.hidden = !rows.length;
  els.direct.hidden = !rows.length;
  for (const row of rows) els.direct.append(dmChatButton(row));
}

function renderPeople() {
  els.people.replaceChildren();
  const open = peopleOpenSet();
  const show = (state.bootstrap?.bots ?? []).map((b) => b.id);
  for (const id of show) {
    const face = faceFor(id);
    const block = document.createElement("div");
    block.className = "person-block";
    if (open.has(id)) block.classList.add("open");
    const wrap = document.createElement("div");
    wrap.className = "person-row";
    const row = document.createElement("button");
    row.type = "button";
    row.className = "person";
    row.dataset.id = id;
    row.draggable = true;
    if (
      (state.panes ?? []).some((p) => {
        if (!p || p.kind !== "dm") return false;
        const parsed = parseDm(p.id);
        return parsed.withHuman && parsed.b === id;
      })
    ) {
      row.classList.add("on");
    }
    const av = document.createElement("span");
    av.className = "avatar";
    av.textContent = face.glyph;
    av.style.background = face.bg;
    av.style.color = face.fg;
    const label = document.createElement("span");
    label.className = "person-name";
    label.textContent = displayName(id);
    const role = (state.bootstrap?.bots ?? []).find((b) => b.id === id)?.role;
    label.title = `@${id}: ${role || "no soul yet, works as a generalist"}`;
    row.append(av, label);
    const live = humanChatsFor(id).filter((d) => !d.archived);
    const unread = live.reduce((n, d) => n + unreadOf("dm", d.id), 0);
    const badge = badgeEl(unread);
    if (badge) row.append(badge);
    row.onclick = () => {
      if (railPullMoved) return;
      if (open.has(id)) open.delete(id);
      else open.add(id);
      savePeopleOpen(open);
      renderPeople();
    };
    const add = document.createElement("button");
    add.type = "button";
    add.className = "add";
    add.title = `New chat with ${displayName(id)}`;
    add.append(ico("plus"));
    add.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      open.add(id);
      savePeopleOpen(open);
      newPersonChat(id).catch((err) => addMessage({ who: "error", text: String(err), kind: "error" }));
    };
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "edit";
    edit.title = `Edit @${id}`;
    edit.setAttribute("aria-label", `Edit @${id}`);
    edit.append(ico("pencil"));
    edit.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openBotSettings(id);
    };
    const del = document.createElement("button");
    del.type = "button";
    del.className = "edit del";
    del.title = `Delete @${id}`;
    del.setAttribute("aria-label", `Delete @${id}`);
    del.append(ico("trash"));
    del.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      deleteBot(id);
    };
    wrap.append(row, add, edit, del);
    block.append(wrap);
    const chats = document.createElement("div");
    chats.className = "person-chats";
    for (const rowChat of live) chats.append(dmChatButton(rowChat));
    const archived = humanChatsFor(id).filter((d) => d.archived);
    if (archived.length) {
      const arch = document.createElement("details");
      arch.className = "person-archived";
      const sum = document.createElement("summary");
      sum.textContent = `Archived (${archived.length})`;
      arch.append(sum);
      for (const rowChat of archived) arch.append(dmChatButton(rowChat));
      chats.append(arch);
    }
    if (!live.length && !archived.length) {
      const empty = document.createElement("p");
      empty.className = "desk-empty";
      empty.textContent = "No chats yet. + starts one.";
      chats.append(empty);
    }
    block.append(chats);
    els.people.append(block);
  }
}

export function setRailOpen(on) {
  document.querySelector(".rail")?.classList.toggle("open", on);
  const scrim = document.getElementById("nav-scrim");
  if (scrim) scrim.hidden = !on;
}

document.getElementById("nav-scrim")?.addEventListener("click", () => setRailOpen(false));
