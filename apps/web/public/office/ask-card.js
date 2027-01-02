// The cards that ask for permission. The office keeps the list, so a card comes
// back after a reload or a visit to another room.

import { api } from "./api.js";
import { ico } from "./dom.js";
import { colorDiff } from "./files.js";
import { tellWaiting } from "./notify.js";
import { displayName, isGuest } from "./people.js";
import { renderRail } from "./rail.js";
import { setActivity, toolLabel } from "./run.js";
import { pinBottom } from "./scroll.js";
import { paneRoot, state } from "./state.js";
import { addMessage } from "./turns.js";

/** Answered here. The office may still list them for a moment. */
const answered = new Set();

const FILE_VERBS = { apply_patch: "edit", read: "read", list_dir: "look into" };

/** What a command gets that it does not have by itself. */
function withMore(args) {
  if (args?.outside) return ", outside the sandbox";
  return args?.network ? ", with the network" : "";
}

export function askLabel(tool, args) {
  if (tool === "shell") return `run ${args?.command ?? "a command"}${withMore(args)}`;
  const verb = FILE_VERBS[tool];
  if (!verb) return `use ${toolLabel(tool, args)}`;
  const path = args?.path ?? "a file";
  // the office sends a path in the project without its start
  return `${verb} ${path}${/^([a-z]:|[\\/])/i.test(path) ? ", outside this project" : ""}`;
}

/** Whose job it is, if it is not yours. */
const fromWhom = ({ by }) => (by ? `. The job is from ${by}.` : "");

/** What the sentence on the card leaves out. Nobody should have to allow words they cannot read. */
function askText(tool, { path, command, outside, network, ...rest }) {
  const marked = (sign, text) => (text ? String(text).split("\n").map((line) => sign + line) : []);
  if (tool === "apply_patch") return [...marked("-", rest.old_text), ...marked("+", rest.new_text)].join("\n");
  return Object.entries(rest)
    .map(([name, value]) => `${name}: ${typeof value === "string" ? value : JSON.stringify(value, null, 2)}`)
    .join("\n");
}

function askMore(tool, args) {
  const text = askText(tool, args ?? {});
  if (!text) return [];
  const more = document.createElement("details");
  more.className = "more";
  const summary = document.createElement("summary");
  summary.textContent = tool === "apply_patch" ? "Show what changes" : "Show all of it";
  const pre = document.createElement("pre");
  pre.className = "diff";
  if (tool === "apply_patch") pre.innerHTML = colorDiff(text);
  else pre.textContent = text;
  more.append(summary, pre);
  return [more];
}

function askCard(ask) {
  const li = document.createElement("li");
  li.className = "ask-card";
  li.dataset.ask = ask.id;
  const label = document.createElement("span");
  label.textContent = `${displayName(ask.botId)} wants to ${askLabel(ask.tool, ask.args)}`;
  const actions = document.createElement("div");
  actions.className = "ask-actions";
  const button = (decision, cls, ...content) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.append(...content);
    btn.onclick = () => answer(ask, decision, li);
    actions.append(btn);
  };
  // what runs on this computer is the owner's decision
  if (isGuest()) label.textContent += ". The owner has to allow it.";
  else {
    label.textContent += fromWhom(ask);
    button("allow", "primary", ico("check"), "Allow");
    button("always", "ghost", "Always");
  }
  button("deny", "danger", ico("x"), "Deny");
  li.append(label, actions, ...askMore(ask.tool, ask.args));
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
    asks.map((ask) => ({
      id: ask.id,
      title: `${displayName(ask.botId)} is waiting for you`,
      body: `Wants to ${askLabel(ask.tool, ask.args)}${fromWhom(ask)}`,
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
