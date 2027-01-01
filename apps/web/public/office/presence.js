// Who is in the room and what they are doing.

import { renderFloor } from "./floor.js";
import { paneOpen } from "./panes.js";
import { displayName, faceFor, parseDm } from "./people.js";
import { currentChannel, els, state } from "./state.js";

function presenceRow(id, leadId) {
  const face = faceFor(id);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "here-row";
  const doing = state.activity[id];
  if (doing) btn.classList.add("busy");
  if (state.kind === "dm" && state.id === `human__${id}`) btn.classList.add("on");
  const avWrap = document.createElement("span");
  avWrap.className = "here-av";
  const av = document.createElement("span");
  av.className = "avatar";
  av.textContent = face.glyph;
  av.style.background = face.bg;
  av.style.color = face.fg;
  const dot = document.createElement("span");
  dot.className = "here-dot";
  avWrap.append(av, dot);
  const meta = document.createElement("span");
  meta.className = "here-meta";
  const name = document.createElement("span");
  name.className = "name";
  name.append(document.createTextNode(displayName(id)));
  if (leadId && id === leadId) {
    const role = document.createElement("span");
    role.className = "lead-mark";
    role.textContent = "Lead";
    role.title = "Picks up posts that mention nobody";
    if (displayName(id).toLowerCase() !== "lead") name.append(role);
  }
  meta.append(name);
  const line = document.createElement("span");
  line.className = "here-activity";
  const bot = state.bootstrap?.bots?.find((b) => b.id === id);
  line.textContent = doing || bot?.role || "No role written yet";
  if (!doing && bot?.role) btn.title = bot.role;
  meta.append(line);
  btn.append(avWrap, meta);
  btn.onclick = () => paneOpen(state.activePane, "dm", `human__${id}`);
  return btn;
}

export function renderPresence() {
  els.hereList.replaceChildren();
  const bots = state.bootstrap?.bots ?? [];
  let hereIds = [];
  let leadId = null;
  if (state.kind === "channel") {
    const ch = currentChannel();
    hereIds = ch?.memberBotIds ?? [];
    leadId = ch?.leadBotId ?? null;
    if (els.deskLabel) els.deskLabel.textContent = `${hereIds.length} in this room`;
  } else {
    const dm = parseDm(state.id);
    hereIds = dm.withHuman ? [dm.b] : [dm.a, dm.b].filter(Boolean);
    if (els.deskLabel) els.deskLabel.textContent = "In this chat";
  }
  const byId = new Map(bots.map((b) => [b.id, b]));
  const present = hereIds.filter((id) => byId.has(id));
  renderFloor(present, leadId);
  for (const id of present) {
    els.hereList.append(presenceRow(id, leadId));
  }
  if (!els.hereList.children.length) {
    const empty = document.createElement("p");
    empty.className = "desk-empty";
    empty.textContent = "No members.";
    els.hereList.append(empty);
  }
}
