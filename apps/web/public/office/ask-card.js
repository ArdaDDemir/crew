// The cards that ask for permission. The office keeps the list, so a card comes
// back after a reload or a visit to another room.

import { api } from "./api.js";
import { ico } from "./dom.js";
import { tellWaiting } from "./notify.js";
import { displayName, isGuest } from "./people.js";
import { renderRail } from "./rail.js";
import { setActivity, toolLabel } from "./run.js";
import { pinBottom } from "./scroll.js";
import { paneRoot, state } from "./state.js";
import { addMessage } from "./turns.js";

/** Answered here. The office may still list them for a moment. */
const answered = new Set();

export function askLabel(tool, args) {
  if (tool === "apply_patch") return `edit ${args?.path ?? "a file"}`;
  if (tool === "shell") return `run ${args?.command ?? "a command"}`;
  return `use ${toolLabel(tool, args)}`;
}

function askCard(ask) {
  const li = document.createElement("li");
  li.className = "ask-card";
  li.dataset.ask = ask.id;
  const label = document.createElement("span");
  label.textContent = `${displayName(ask.botId)} wants to ${askLabel(ask.tool, ask.args)}`;
  const button = (decision, cls, ...content) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.append(...content);
    btn.onclick = () => answer(ask, decision, li);
    return btn;
  };
  li.append(label);
  // what runs on this computer is the owner's decision
  if (isGuest()) label.textContent += ". The owner has to allow it.";
  else li.append(button("allow", "primary", ico("check"), "Allow"), button("always", "ghost", "Always"));
  li.append(button("deny", "danger", ico("x"), "Deny"));
  return li;
}

async function answer(ask, decision, card) {
  for (const btn of card.querySelectorAll("button")) btn.disabled = true;
  // before the request: the stream may settle this person before the reply lands
  setActivity(ask.botId, "Working");
  try {
    await api("/api/permission", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, id: ask.id }),
    });
    answered.add(ask.id);
    syncAsks();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
    for (const btn of card.querySelectorAll("button")) btn.disabled = false;
  }
}

/** Makes the cards on the page match the questions that are open. */
export function syncAsks() {
  const asks = (state.bootstrap?.asks ?? []).filter((ask) => !answered.has(ask.id));
  for (const card of document.querySelectorAll(".ask-card")) {
    if (!asks.some((ask) => ask.id === card.dataset.ask)) card.remove();
  }
  state.panes.forEach((pane, i) => {
    const log = paneRoot(i)?.querySelector(".log");
    for (const ask of asks) {
      if (pane?.kind !== ask.kind || pane.id !== ask.threadId) continue;
      if (log.querySelector(`[data-ask="${ask.id}"]`)) continue;
      log.append(askCard(ask));
      setActivity(ask.botId, "Waiting for you");
      pinBottom();
    }
  });
  tellWaiting(
    asks.map(({ id, botId, tool, args }) => ({
      id,
      title: `${displayName(botId)} is waiting for you`,
      body: `Wants to ${askLabel(tool, args)}`,
    })),
  );
}

/** A question that just came in on the stream of a run in this room. */
export function showAsk(row, kind, threadId) {
  const asks = (state.bootstrap.asks ?? []).filter((ask) => ask.id !== row.id);
  state.bootstrap.asks = [...asks, { ...row, kind, threadId }];
  syncAsks();
  renderRail();
}

/** A run that ended has nobody left to answer. */
export function dropAsks(kind, threadId) {
  const left = (ask) => ask.kind !== kind || ask.threadId !== threadId;
  if (state.bootstrap) state.bootstrap.asks = (state.bootstrap.asks ?? []).filter(left);
  syncAsks();
}
