// The current run: who is working, on what, and what waits in the queue.

import { shortPath } from "./dom.js";
import { displayName } from "./people.js";
import { renderPresence } from "./presence.js";
import { pinBottom } from "./scroll.js";
import { els, paneRoot, state } from "./state.js";
import { openTurns } from "./turns.js";

export function toolLabel(name, args) {
  const a = args && typeof args === "object" ? args : {};
  if (a.path) return `${name} ${a.path}`;
  if (a.command) return `${name} ${a.command}`;
  if (a.to) return `${name} @${a.to}`;
  if (a.id && String(name).includes("create")) return `${name} ${a.id}`;
  if (a.name && name === "skill_acquire") return `${name} ${a.name}`;
  return name;
}

const paneQueue = {};

let sendFaceHtml = "";

export function setRunning(on) {
  state.running = on;
  const r = paneRoot(state.runPane);
  const send = r?.querySelector(".send");
  if (send) {
    if (on) {
      if (!sendFaceHtml) sendFaceHtml = send.innerHTML;
      send.classList.remove("primary");
      send.classList.add("danger");
      send.innerHTML = "Stop";
      send.disabled = false;
      syncRunButton();
    } else {
      send.classList.remove("danger");
      send.classList.add("primary");
      send.innerHTML = sendFaceHtml || "Send";
      sendFaceHtml = "";
      send.disabled = false;
      flushQueue();
    }
  }
  if (!on) {
    state.busy.clear();
    state.activity = {};
    renderPresence();
    renderWorkChip();
  }
}

export function syncRunButton() {
  if (!state.running) return;
  const r = paneRoot(state.runPane);
  const send = r?.querySelector(".send");
  const draft = r?.querySelector(".draft");
  if (!send) return;
  send.innerHTML = draft?.value.trim() ? "Queue" : "Stop";
}

export function queueDraft(idx, text) {
  paneQueue[idx] = [...(paneQueue[idx] ?? []), text];
  renderQueue(idx);
  const r = paneRoot(idx);
  const draft = r?.querySelector(".draft");
  if (draft) {
    draft.value = "";
    draft.style.height = "auto";
  }
  syncRunButton();
}

function renderQueue(idx) {
  const r = paneRoot(idx);
  const box = r?.querySelector(".queue-chips");
  if (!box) return;
  box.replaceChildren();
  for (const [i, q] of (paneQueue[idx] ?? []).entries()) {
    const li = document.createElement("li");
    li.className = "queue-chip";
    const span = document.createElement("span");
    span.textContent = `Queued: ${q.length > 60 ? `${q.slice(0, 58)}…` : q}`;
    const x = document.createElement("button");
    x.type = "button";
    x.textContent = "×";
    x.title = "Remove from queue";
    x.onclick = () => {
      paneQueue[idx]?.splice(i, 1);
      renderQueue(idx);
      syncRunButton();
    };
    li.append(span, x);
    box.append(li);
  }
  box.hidden = !(paneQueue[idx] ?? []).length;
}

function flushQueue() {
  const idx = state.runPane;
  const next = paneQueue[idx]?.shift();
  renderQueue(idx);
  if (!next) return;
  const r = paneRoot(idx);
  const form = r?.querySelector(".composer");
  const draft = r?.querySelector(".draft");
  if (!form || !draft) return;
  draft.value = next;
  form.requestSubmit();
}

export function addWorkingChip(label) {
  const li = document.createElement("li");
  li.className = "msg working";
  const dot = document.createElement("span");
  dot.className = "working-dot";
  const text = document.createElement("span");
  text.className = "working-label";
  text.textContent = label || "Working…";
  li.append(dot, text);
  els.log?.append(li);
  pinBottom();
  return li;
}

function markBusy(botId, on) {
  if (!botId) return;
  if (on) state.busy.add(botId);
  else {
    state.busy.delete(botId);
    delete state.activity[botId];
  }
  renderPresence();
  renderWorkChip();
}

export function setActivity(botId, text) {
  if (!botId || botId === "you") return;
  if (text) {
    state.activity[botId] = text;
    state.busy.add(botId);
  } else {
    delete state.activity[botId];
    state.busy.delete(botId);
  }
  paintLive(openTurns.get(botId), text);
  renderPresence();
  renderWorkChip();
}

export function paintLive(turn, text) {
  if (!turn?.live) return;
  turn.live.hidden = !text || Boolean(turn.copy.dataset.raw);
  turn.live.textContent = text || "";
}

export function renderWorkChip() {
  const parts = [];
  for (const [id, text] of Object.entries(state.activity ?? {})) {
    if (text) parts.push(`${displayName(id)}: ${text}`);
  }
  const text = parts.length > 1 ? `${parts.length} people working` : (parts[0] ?? "");
  for (const i of [0, 1]) {
    const el = paneRoot(i)?.querySelector(".work-chip");
    if (!el) continue;
    if (!parts.length) {
      el.hidden = true;
      el.textContent = "";
    } else {
      el.hidden = false;
      el.textContent = text;
    }
  }
}

export function activityLabel(name, args) {
  const a = args && typeof args === "object" ? args : {};
  if (name === "read" && a.path) return `Reading ${shortPath(a.path)}`;
  if (name === "apply_patch" && a.path) return `Editing ${shortPath(a.path)}`;
  if (name === "read") return "Reading a file";
  if (name === "apply_patch") return "Editing a file";
  if (name === "list_dir") return "Listing files";
  if (name === "shell" && a.command) {
    const cmd = String(a.command).trim().split(/\s+/)[0];
    return `Running ${cmd}`;
  }
  if (name === "dm_send" && a.to) return `DMing @${a.to}`;
  if (name === "skill_acquire" && a.name) return `Skill ${a.name}`;
  if (String(name).includes("create") && a.id) return `Creating ${a.id}`;
  return name;
}
