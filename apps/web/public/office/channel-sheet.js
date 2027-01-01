// The channel sheet: members, lead, files, rules.

import { resolveWorkspaceHint, workspaceRelPath } from "../workspace-path.js";
import { api } from "./api.js";
import { ico, randomId } from "./dom.js";
import { iconPickers, paintFace } from "./icon-picker.js";
import { fillImplPicker, fillModelSelect, syncBotFallback } from "./model-picker.js";
import { fillAccountSelect } from "./settings-accounts.js";
import { paneOpen } from "./panes.js";
import { displayName, faceFor } from "./people.js";
import { fillBotRooms } from "./person-sheet.js";
import { renderRail } from "./rail.js";
import { clearSkillForm, renderSkills, setSkillOpenEnabled } from "./skills.js";
import { els, state } from "./state.js";
import { paintEmptyWorkspace } from "./thread.js";
import { addMessage } from "./turns.js";

function setRosterLead(id) {
  const roster = document.getElementById("ch-roster");
  for (const row of roster.children) {
    const isLead = row.dataset.id === id;
    row.querySelector(".roster-lead").classList.toggle("on", isLead);
    if (isLead) row.classList.add("on");
  }
}

function fillRoster(memberBotIds, leadBotId) {
  const roster = document.getElementById("ch-roster");
  roster.replaceChildren();
  for (const bot of state.bootstrap.bots) {
    const id = bot.id;
    const face = faceFor(id);
    const row = document.createElement("div");
    row.className = "roster-row";
    row.dataset.id = id;
    if (memberBotIds.includes(id)) row.classList.add("on");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "roster-toggle";
    const av = document.createElement("span");
    av.className = "avatar";
    av.textContent = face.glyph;
    av.style.background = face.bg;
    av.style.color = face.fg;
    const nameWrap = document.createElement("span");
    nameWrap.className = "roster-name";
    nameWrap.append(document.createTextNode(displayName(id)));
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = `@${id}`;
    nameWrap.append(tag);
    toggle.append(av, nameWrap);
    toggle.onclick = () => {
      const next = !row.classList.contains("on");
      if (!next && row.querySelector(".roster-lead.on")) return;
      row.classList.toggle("on", next);
    };
    const leadBtn = document.createElement("button");
    leadBtn.type = "button";
    leadBtn.className = "roster-lead";
    leadBtn.textContent = "lead";
    if (id === leadBotId) leadBtn.classList.add("on");
    leadBtn.onclick = () => setRosterLead(id);
    row.append(toggle, leadBtn);
    roster.append(row);
  }
}

function readRoster() {
  const rows = [...document.querySelectorAll("#ch-roster .roster-row")];
  const memberBotIds = rows.filter((r) => r.classList.contains("on")).map((r) => r.dataset.id);
  const lead = rows.find((r) => r.querySelector(".roster-lead.on"));
  return { memberBotIds, leadBotId: lead?.dataset.id ?? memberBotIds[0] ?? "" };
}

let chPaths = [];

function renderChPaths() {
  const list = document.getElementById("ch-paths");
  if (!list) return;
  list.replaceChildren();
  for (const p of chPaths) {
    const li = document.createElement("li");
    const t = document.createElement("span");
    t.textContent = p;
    const x = document.createElement("button");
    x.type = "button";
    x.append(ico("x"));
    x.setAttribute("aria-label", "Remove path");
    x.onclick = () => {
      chPaths = chPaths.filter((q) => q !== p);
      renderChPaths();
    };
    li.append(t, x);
    list.append(li);
  }
}

function addChPath(raw) {
  const n = workspaceRelPath(raw, state.bootstrap?.cwd);
  if (!n || chPaths.includes(n)) return;
  chPaths.push(n);
  renderChPaths();
}

async function addResolvedChPath(raw) {
  const cwd = state.bootstrap?.cwd ?? "";
  const picked = workspaceRelPath(raw, cwd);
  if (!picked) return;
  const leaf = picked.split("/").pop();
  let listed = [];
  try {
    const data = await (await api(`/api/paths?q=${encodeURIComponent(leaf)}`)).json();
    listed = data.paths ?? [];
  } catch {
    listed = [];
  }
  addChPath(resolveWorkspaceHint(picked, listed));
}

export async function openChannelSettings() {
  try {
    const id = state.kind === "channel" ? state.id : state.bootstrap.channels[0]?.id;
    if (!id) throw new Error("no channel to edit");
    const data = await (await api(`/api/channel/${id}`)).json();
    state.editChannelId = id;
    const icon = data.icon === "#" ? "" : (data.icon ?? "");
    document.getElementById("ch-id").value = `#${id}`;
    document.getElementById("ch-icon").value = icon;
    iconPickers.ch?.set(icon);
    document.getElementById("ch-title").value = data.title ?? "";
    document.getElementById("ch-context").value = data.context ?? "";
    document.getElementById("ch-rules").value = data.rules ?? "";
    chPaths = [...(data.folders ?? [])];
    renderChPaths();
    document.getElementById("ch-mode").value = data.permissionMode || "auto-accept";
    paintFace(document.getElementById("ch-face"), icon || "#", id);
    fillRoster(data.memberBotIds ?? [], data.leadBotId);
    document.getElementById("ch-delete").hidden = false;
    state.creating = "";
    els.channelModal.showModal();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

async function deleteChannel(id) {
  if (!id) return;
  if (!confirm(`Delete #${id}? Logs stay.`)) return;
  try {
    await api(`/api/channel/${id}`, { method: "DELETE" });
    els.channelModal.close();
    const was = state.kind === "channel" && state.id === id;
    state.bootstrap = await (await api("/api/bootstrap")).json();
    if (was) {
      const first = state.bootstrap.channels[0];
      if (first) await paneOpen(state.activePane, "channel", first.id);
      else {
        state.id = "";
        els.log?.replaceChildren();
        renderRail();
        paintEmptyWorkspace();
      }
    } else renderRail();
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
}

document.getElementById("ch-cancel").onclick = () => els.channelModal.close();
document.getElementById("ch-delete").onclick = () =>
  deleteChannel(state.editChannelId || state.id);

document.getElementById("channel-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const id = state.editChannelId || state.id;
  const { memberBotIds, leadBotId } = readRoster();
  const payload = {
    icon: document.getElementById("ch-icon").value.trim(),
    title: document.getElementById("ch-title").value.trim() || id,
    leadBotId,
    memberBotIds,
    context: document.getElementById("ch-context").value,
    rules: document.getElementById("ch-rules").value,
    folders: chPaths,
    permissionMode: document.getElementById("ch-mode").value,
  };
  try {
    if (state.creating === "channel") {
      await api("/api/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
    } else {
      await api(`/api/channel/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (state.kind === "channel" && state.id === id) {
        await api("/api/mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channelId: id, mode: payload.permissionMode }),
        });
      }
    }
    els.channelModal.close();
    state.creating = "";
    state.bootstrap = await (await api("/api/bootstrap")).json();
    await paneOpen(state.activePane, "channel", id);
  } catch (err) {
    addMessage({ who: "error", text: String(err), kind: "error" });
  }
});

export function openCreate(kind) {
  state.creating = kind;
  if (kind === "person") {
    const id = randomId("p");
    state.editBotId = id;
    document.getElementById("bot-id").value = `@${id}`;
    document.getElementById("bot-name").value = "";
    document.getElementById("bot-soul").value = "";
    document.getElementById("bot-orders").value = "";
    iconPickers.bot?.set("");
    fillImplPicker(document.getElementById("bot-model"), "", null, "workspace default");
    fillAccountSelect("");
    fillModelSelect(document.getElementById("bot-fallback"), "", "workspace fallback");
    syncBotFallback();
    fillModelSelect(document.getElementById("bot-title-model"), "", "Jobs Title default");
    paintFace(document.getElementById("bot-face"), "", id);
    renderSkills([]);
    clearSkillForm();
    setSkillOpenEnabled(false);
    fillBotRooms("", true);
    const current = state.kind === "channel" ? state.id : "";
    if (current) {
      const row = document.querySelector(`#bot-rooms .roster-row[data-id="${current}"]`);
      if (row) row.classList.add("on");
    }
    document.getElementById("bot-delete").hidden = true;
    els.botModal.showModal();
    return;
  }
  const id = randomId("c");
  state.editChannelId = id;
  document.getElementById("ch-id").value = `#${id}`;
  document.getElementById("ch-title").value = "";
  document.getElementById("ch-context").value = "";
  document.getElementById("ch-rules").value = "";
  document.getElementById("ch-mode").value =
    state.bootstrap?.defaultPermissionMode || "auto-accept";
  iconPickers.ch?.set("");
  paintFace(document.getElementById("ch-face"), "#", id);
  fillRoster(
    (state.bootstrap?.bots ?? []).map((b) => b.id),
    state.bootstrap?.bots?.[0]?.id,
  );
  chPaths = [];
  renderChPaths();
  document.getElementById("ch-delete").hidden = true;
  els.channelModal.showModal();
}

document.getElementById("add-channel").onclick = () => openCreate("channel");
document.getElementById("add-person").onclick = () => openCreate("person");
document.getElementById("ch-add-file").onclick = () => document.getElementById("ch-file-pick").click();
document.getElementById("ch-add-folder").onclick = () => document.getElementById("ch-folder-pick").click();
document.getElementById("ch-path-plus").onclick = () => {
  addChPath(document.getElementById("ch-path-extra").value);
  document.getElementById("ch-path-extra").value = "";
};
document.getElementById("ch-path-extra").addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  addChPath(ev.target.value);
  ev.target.value = "";
});
document.getElementById("ch-file-pick").addEventListener("change", async (ev) => {
  const files = [...(ev.target.files ?? [])];
  for (const f of files) await addResolvedChPath(f.webkitRelativePath || f.name);
  ev.target.value = "";
});
document.getElementById("ch-folder-pick").addEventListener("change", async (ev) => {
  const files = [...(ev.target.files ?? [])];
  const roots = new Set();
  for (const f of files) {
    const rel = workspaceRelPath(f.webkitRelativePath || f.name, state.bootstrap?.cwd);
    const root = rel.split("/")[0];
    if (root) roots.add(root);
  }
  for (const r of roots) await addResolvedChPath(r);
  ev.target.value = "";
});
