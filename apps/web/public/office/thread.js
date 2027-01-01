// Opening a room or a DM.

import { api } from "./api.js";
import { lookFor, paintFigure } from "./faces.js";
import { syncAsks } from "./ask-card.js";
import { renderContextChip } from "./context.js";
import { toast } from "./dom.js";
import { syncModeChip } from "./mode.js";
import { displayName, dmHeadline, dmSubline, isWatchingDm, parseDm } from "./people.js";
import { renderPinStrip } from "./pins.js";
import { renderPresence } from "./presence.js";
import { renderRail, setRailOpen } from "./rail.js";
import { endReplay } from "./replay.js";
import { renderWorkChip } from "./run.js";
import { applySearch, pinBottom } from "./scroll.js";
import { bindPane, currentChannel, els, paneRoot, state } from "./state.js";
import {
  addMessage,
  appendReceipt,
  appendStatus,
  appendThinking,
  appendTool,
  openTurns,
  resetTurns,
  sealAllTurns,
} from "./turns.js";
import { clearedAt, markRead } from "./unread.js";

export function setDraftPlaceholder() {
  if (!els.draft) return;
  if (state.kind === "dm" && isWatchingDm(state.id)) {
    els.draft.placeholder = `Watching ${dmHeadline(state.id)}`;
    els.draft.disabled = true;
    if (els.send) els.send.disabled = true;
    return;
  }
  els.draft.disabled = false;
  if (els.send) els.send.disabled = false;
  els.draft.placeholder =
    state.kind === "dm" ? `Message ${dmHeadline(state.id)}` : `Message #${state.id || "channel"}`;
}

export function paintEmptyWorkspace() {
  for (const el of document.querySelectorAll(".room-title")) el.textContent = "No rooms yet";
  for (const el of document.querySelectorAll(".draft")) {
    el.placeholder = "Create a channel first: press + next to Channels.";
  }
  const plaque = document.getElementById("floor-plaque");
  if (plaque) plaque.textContent = "No rooms yet";
}

/** The people who are here, standing. In a room a click mentions them. */
function teamLine(ids, canMention = true) {
  const row = document.createElement("div");
  row.className = "team-line";
  row.style.setProperty("--people", ids.length);
  for (const id of ids) {
    const el = document.createElement(canMention ? "button" : "span");
    el.className = "team-member";
    const figure = document.createElement("canvas");
    figure.setAttribute("aria-hidden", "true");
    figure.dataset.figure = id;
    paintFigure(figure, lookFor(id));
    el.append(figure);
    if (canMention) {
      const name = document.createElement("span");
      name.textContent = `@${id}`;
      el.append(name);
      el.type = "button";
      el.title = state.bootstrap?.bots?.find((b) => b.id === id)?.role || displayName(id);
      el.onclick = () => {
        els.draft.value = `@${id} ${els.draft.value.replace(/^@[\w-]+ /, "")}`;
        els.draft.focus();
      };
    }
    row.append(el);
  }
  return row;
}

export function paintEmptyThread() {
  if (!els.log || els.log.children.length) return;
  const li = document.createElement("li");
  li.className = "thread-empty";
  const title = document.createElement("h2");
  const body = document.createElement("p");
  li.append(title, body);
  const channel = currentChannel();
  if (channel) {
    const lead = channel.leadBotId ? displayName(channel.leadBotId) : "";
    title.textContent = `Give #${channel.id} a job`;
    body.textContent = lead
      ? `Write it below. ${lead} picks it up and hands out the work. To pick someone yourself, mention them.`
      : "Write it below and mention who should do it. This room has no lead.";
    li.prepend(teamLine(channel.memberBotIds ?? []));
  } else if (isWatchingDm(state.id)) {
    title.textContent = "No messages yet";
    body.textContent = "You can read what these two send each other. You cannot post here.";
  } else {
    const name = displayName(parseDm(state.id).b);
    li.prepend(teamLine([parseDm(state.id).b], false));
    title.textContent = `Talk to ${name}`;
    body.textContent = `Only ${name} answers here. Mentions do not wake anyone else.`;
  }
  els.log.append(li);
}

function paintRoomBrief(ch) {
  if (!els.brief) return;
  els.brief.hidden = false;
  const brief = String(ch?.brief ?? "").trim();
  if (brief) {
    els.brief.textContent = brief;
    els.brief.classList.remove("empty");
    els.brief.title = "Room About — CONTEXT.md, loaded every turn";
  } else {
    els.brief.textContent = "No About — bots will ask, not invent.";
    els.brief.classList.add("empty");
    els.brief.title = "Set About on this room";
  }
}

/** In a DM the same line says what the person is for. */
function paintPersonBrief(dm) {
  if (!els.brief) return;
  els.brief.hidden = !dm.withHuman;
  const role = state.bootstrap?.bots?.find((b) => b.id === dm.b)?.role ?? "";
  els.brief.textContent = role || "No soul yet. Works as a generalist.";
  els.brief.classList.toggle("empty", !role);
  els.brief.title = role ? "First line of their soul. Click to edit." : "Click to write what they are for";
}

/** After a sheet was saved: every open room says the new thing at once. */
export function repaintBriefs() {
  for (const [i, pane] of state.panes.entries()) {
    if (!pane) continue;
    bindPane(i);
    if (pane.kind === "dm") paintPersonBrief(parseDm(pane.id));
    else paintRoomBrief(state.bootstrap?.channels?.find((c) => c.id === pane.id));
  }
  bindPane(state.activePane);
}

/** Per pane: the room being loaded. A later open replaces it, and a send waits for it. */
export const paneLoads = [null, null];

export function openThread(kind, id) {
  const pane = state.activePane;
  const load = loadThread(pane, kind, id, () => paneLoads[pane] === load);
  paneLoads[pane] = load;
  return load;
}

async function loadThread(pane, kind, id, isLatest) {
  endReplay(pane);
  setRailOpen(false);
  state.kind = kind;
  state.id = id;
  if (kind === "channel") {
    if (els.kicker) els.kicker.hidden = true;
    const ch = state.bootstrap.channels.find((c) => c.id === id);
    const icon = ch?.icon && ch.icon !== "#" ? ch.icon : "#";
    if (els.title) els.title.textContent = `${icon} ${ch?.title || id}`;
    paintRoomBrief(ch);
  } else {
    const dm = parseDm(id);
    if (els.kicker) {
      els.kicker.hidden = false;
      els.kicker.textContent = dm.withHuman ? "with you" : dmSubline({ withHuman: false, a: dm.a, b: dm.b });
    }
    if (els.title) els.title.textContent = dmHeadline(id);
    paintPersonBrief(dm);
  }
  syncTitleRegen();
  syncModeChip();
  setDraftPlaceholder();
  markRead(kind, id);
  renderRail();
  renderPinStrip();
  const q = new URLSearchParams({
    kind,
    id,
    thinking: "1",
    verbose: "1",
  });
  const rows = await (await api(`/api/thread?${q}`)).json();
  if (!isLatest()) return; // another room was opened in this pane meanwhile
  bindPane(pane); // the other pane may have been activated meanwhile
  // Loading the other pane must not abort the in-flight NDJSON turn.
  const keepRun = Boolean(state.running && pane !== state.runPane);
  const savedTurns = keepRun ? openTurns : null;
  const savedBusy = keepRun ? new Set(state.busy) : null;
  const savedActivity = keepRun ? { ...state.activity } : null;
  els.log?.replaceChildren();
  resetTurns();
  const cut = clearedAt(kind, id);
  for (const row of rows) {
    if (cut && row.ts && row.ts < cut) continue;
    if (row.type === "message") {
      addMessage({ who: row.who, botId: row.botId, text: row.text, ts: row.ts });
    } else if (row.type === "receipt") {
      appendReceipt(row);
    } else if (row.type === "thinking") {
      appendThinking(row.botId, row.text, row.ts);
    } else if (row.type === "tool") {
      appendTool(row.botId, row.name, row.args, row.output, row.shot);
    } else if (row.type === "error") {
      addMessage({
        who: `@${row.botId}`,
        botId: row.botId,
        text: row.text,
        kind: "error",
        ts: row.ts,
      });
    } else if (row.type === "held" || row.type === "ignored") {
      appendStatus(row.text);
    }
  }
  sealAllTurns();
  paintEmptyThread();
  if (keepRun) {
    resetTurns(savedTurns);
    state.busy = savedBusy;
    state.activity = savedActivity;
  } else {
    state.busy.clear();
    state.activity = {};
  }
  syncAsks();
  renderPresence();
  renderWorkChip();
  renderContextChip();
  applySearch();
  pinBottom();
  setTimeout(pinBottom, 50);
  if (pane !== state.activePane) bindPane(state.activePane);
}

function syncTitleRegen() {
  for (const i of [0, 1]) {
    const btn = paneRoot(i)?.querySelector(".title-regen");
    if (!btn) continue;
    const pane = state.panes?.[i];
    const show = pane?.kind === "dm" && pane.id && parseDm(pane.id).withHuman;
    btn.hidden = !show;
  }
}

export async function regenerateTitle() {
  if (state.kind !== "dm" || !state.id) return;
  try {
    const res = await (
      await api("/api/thread-title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "dm", id: state.id }),
      })
    ).json();
    if (res.error) throw new Error(res.error);
    state.bootstrap = await (await api("/api/bootstrap")).json();
    renderRail();
    toast("Title updated.");
  } catch (err) {
    toast(String(err));
  }
}
